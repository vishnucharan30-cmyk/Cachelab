import { BaseCache } from './BaseCache.js';
import { DoublyLinkedList, ListNode } from './DoublyLinkedList.js';

/**
 * First-In, First-Out (FIFO) cache with O(1) get and put.
 * Uses a hashmap for O(1) lookups and a hand-written linked-list queue for insertion order.
 */
export class FIFOCache extends BaseCache {
  /**
   * @param {number} capacity
   */
  constructor(capacity, options) {
    super(capacity, options);
    this._map = new Map();
    this._queue = new DoublyLinkedList();
  }

  /**
   * @returns {number}
   */
  get size() {
    return this._map.size;
  }

  /**
   * Retrieves a value by key without altering FIFO queue order.
   * @param {string} key
   * @returns {*}
   */
  get(key) {
    const node = this._map.get(key);
    if (node === undefined) {
      this._recordGet(key, false);
      return undefined;
    }
    this._recordGet(key, true);
    return node.value;
  }

  /**
   * Inserts or updates a key-value pair. Updating an existing key preserves its queue position.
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
      this._recordPut(key, null);
      return null;
    }

    let evictedKey = null;
    if (this._map.size >= this.capacity) {
      const oldest = this._queue.removeFirst();
      this._map.delete(oldest.key);
      evictedKey = oldest.key;
    }

    const node = new ListNode(key, value);
    this._queue.appendLast(node);
    this._map.set(key, node);
    this._recordPut(key, evictedKey);
    return evictedKey;
  }

  /**
   * Returns current entries ordered from oldest (next to evict) to newest.
   * @returns {Array<{ key: string, value: * }>}
   */
  snapshot() {
    return this._queue.toArray().map((node) => ({ key: node.key, value: node.value }));
  }

  /**
   * Clears all cached entries and resets stats/logs.
   */
  reset() {
    this._map.clear();
    this._queue = new DoublyLinkedList();
    this._resetTelemetry();
  }
}
