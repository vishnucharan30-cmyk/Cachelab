import { BaseCache } from './BaseCache.js';
import { DoublyLinkedList, ListNode } from './DoublyLinkedList.js';

/**
 * Least Frequently Used (LFU) cache with O(1) amortized get and put.
 * Maintains a key->node map, frequency->doubly-linked-list buckets, and a minFreq pointer.
 * Ties among keys sharing minFreq are broken by evicting the least recently used key in that bucket.
 */
export class LFUCache extends BaseCache {
  /**
   * @param {number} capacity
   */
  constructor(capacity, options) {
    super(capacity, options);
    this._keyToNode = new Map();
    this._freqToList = new Map();
    this._minFreq = 0;
  }

  /**
   * @returns {number}
   */
  get size() {
    return this._keyToNode.size;
  }

  /**
   * Moves an existing node from its current frequency bucket to freq + 1 in O(1).
   * @param {ListNode} node
   */
  _incrementFreq(node) {
    const oldFreq = node.freq;
    const oldList = this._freqToList.get(oldFreq);
    oldList.remove(node);

    if (oldList.isEmpty()) {
      this._freqToList.delete(oldFreq);
      // Crucial invariant: if the bucket we just emptied was minFreq, no lower bucket exists
      // and `node` itself is moving to oldFreq + 1, so minFreq must advance by exactly 1.
      if (this._minFreq === oldFreq) {
        this._minFreq += 1;
      }
    }

    const newFreq = oldFreq + 1;
    node.freq = newFreq;
    let newList = this._freqToList.get(newFreq);
    if (newList === undefined) {
      newList = new DoublyLinkedList();
      this._freqToList.set(newFreq, newList);
    }
    // Appending at the tail preserves recency order inside the bucket (head.next = LRU).
    newList.appendLast(node);
  }

  /**
   * Retrieves a value by key and increments its access frequency (O(1)).
   * @param {string} key
   * @returns {*}
   */
  get(key) {
    const node = this._keyToNode.get(key);
    if (node === undefined) {
      this._recordGet(key, false);
      return undefined;
    }
    this._incrementFreq(node);
    this._recordGet(key, true);
    return node.value;
  }

  /**
   * Inserts or updates a key-value pair and updates its frequency (O(1)).
   * @param {string} key
   * @param {*} value
   * @returns {string|null} Evicted key, or null if no eviction occurred.
   */
  put(key, value) {
    if (this.capacity === 0) {
      this._recordPut(key, null);
      return null;
    }

    const existing = this._keyToNode.get(key);
    if (existing !== undefined) {
      existing.value = value;
      this._incrementFreq(existing);
      this._recordPut(key, null);
      return null;
    }

    let evictedKey = null;
    if (this._keyToNode.size >= this.capacity) {
      // Evict BEFORE inserting the new key (otherwise minFreq=1 would evict the incoming key).
      // removeFirst() picks the least recently used key among all keys tied at _minFreq.
      const minList = this._freqToList.get(this._minFreq);
      const evictedNode = minList.removeFirst();
      if (minList.isEmpty()) {
        this._freqToList.delete(this._minFreq);
      }
      this._keyToNode.delete(evictedNode.key);
      evictedKey = evictedNode.key;
    }

    const node = new ListNode(key, value, 1);
    let freqOneList = this._freqToList.get(1);
    if (freqOneList === undefined) {
      freqOneList = new DoublyLinkedList();
      this._freqToList.set(1, freqOneList);
    }
    freqOneList.appendLast(node);
    this._keyToNode.set(key, node);
    // Any newly inserted key starts at freq=1, which is guaranteed to be the new minimum.
    this._minFreq = 1;

    this._recordPut(key, evictedKey);
    return evictedKey;
  }

  /**
   * Returns current entries ordered by frequency ascending, then LRU to MRU within each bucket.
   * @returns {Array<{ key: string, value: *, freq: number }>}
   */
  snapshot() {
    const freqs = Array.from(this._freqToList.keys()).sort((a, b) => a - b);
    const items = [];
    for (const freq of freqs) {
      const list = this._freqToList.get(freq);
      for (const node of list.toArray()) {
        items.push({ key: node.key, value: node.value, freq: node.freq });
      }
    }
    return items;
  }

  /**
   * Clears all cached entries and resets stats/logs.
   */
  reset() {
    this._keyToNode.clear();
    this._freqToList.clear();
    this._minFreq = 0;
    this._resetTelemetry();
  }
}
