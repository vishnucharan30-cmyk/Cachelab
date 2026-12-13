import { BaseCache } from './BaseCache.js';
import { DoublyLinkedList, ListNode } from './DoublyLinkedList.js';

/**
 * Least Recently Used (LRU) cache with O(1) get and put.
 * Uses a hashmap paired with a hand-written doubly linked list with head/tail sentinels.
 * Head side holds least recently used entries; tail side holds most recently used entries.
 */
export class LRUCache extends BaseCache {
  /**
   * @param {number} capacity
   */
  constructor(capacity, options) {
    super(capacity, options);
    this._map = new Map();
    this._list = new DoublyLinkedList();
  }

  /**
   * @returns {number}
   */
  get size() {
    return this._map.size;
  }

  /**
   * Retrieves a value by key and promotes the entry to most recently used (O(1)).
   * @param {string} key
   * @returns {*}
   */
  get(key) {
    const node = this._map.get(key);
    if (node === undefined) {
      this._recordGet(key, false);
      return undefined;
    }
    this._list.moveToLast(node);
    this._recordGet(key, true);
    return node.value;
  }

  /**
   * Inserts or updates a key-value pair and marks it most recently used (O(1)).
   * @param {string} key
   * @param {*} value
   * @returns {string|null} Evicted key, or null if no eviction occurred.
   */
  put(key, value) {
    if (this.capacity === 0) {
      this._recordPut(key, null);
      return null;
    }

    const existing = this._map.get(key);
    if (existing !== undefined) {
      existing.value = value;
      this._list.moveToLast(existing);
      this._recordPut(key, null);
      return null;
    }

    let evictedKey = null;
    if (this._map.size >= this.capacity) {
      // head.next is always the least recently used entry; removeFirst() unlinks it in O(1).
      const lruNode = this._list.removeFirst();
      this._map.delete(lruNode.key);
      evictedKey = lruNode.key;
    }

    // New entries enter at the tail (MRU) so recency order flows strictly head -> tail.
    const node = new ListNode(key, value);
    this._list.appendLast(node);
    this._map.set(key, node);
    this._recordPut(key, evictedKey);
    return evictedKey;
  }

  /**
   * Returns current entries ordered from least recently used to most recently used.
   * @returns {Array<{ key: string, value: * }>}
   */
  snapshot() {
    return this._list.toArray().map((node) => ({ key: node.key, value: node.value }));
  }

  /**
   * Clears all cached entries and resets stats/logs.
   */
  reset() {
    this._map.clear();
    this._list = new DoublyLinkedList();
    this._resetTelemetry();
  }
}
