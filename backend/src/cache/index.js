import { FIFOCache } from './FIFOCache.js';
import { LRUCache } from './LRUCache.js';
import { LFUCache } from './LFUCache.js';

export { BaseCache } from './BaseCache.js';
export { DoublyLinkedList, ListNode } from './DoublyLinkedList.js';
export { FIFOCache, LRUCache, LFUCache };

/**
 * Factory helper to instantiate a cache policy by name.
 * @param {'fifo'|'lru'|'lfu'} policy
 * @param {number} capacity
 * @returns {FIFOCache|LRUCache|LFUCache}
 */
export function createCache(policy, capacity) {
  switch (String(policy).toLowerCase()) {
    case 'fifo':
      return new FIFOCache(capacity);
    case 'lru':
      return new LRUCache(capacity);
    case 'lfu':
      return new LFUCache(capacity);
    default:
      throw new Error(`Unknown cache policy: ${policy}`);
  }
}

/**
 * Runs a key request sequence against a cache instance and returns step-by-step trace + stats.
 * @param {'fifo'|'lru'|'lfu'} policy
 * @param {number} capacity
 * @param {string[]} keys
 * @returns {{ policy: string, capacity: number, trace: Array<{ step: number, key: string, hit: boolean, evicted: string|null, cacheState: string[] }>, stats: { hits: number, misses: number, evictions: number, hitRate: number }, accessLog: Array }}
 */
export function runTrace(policy, capacity, keys) {
  const cache = createCache(policy, capacity);
  const trace = [];

  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const result = cache.request(key, (k) => ({ id: k }));
    trace.push({
      step: i + 1,
      key,
      hit: result.hit,
      evicted: result.evicted,
      cacheState: cache.snapshot().map((entry) =>
        entry.freq !== undefined ? `${entry.key}(${entry.freq})` : entry.key
      ),
    });
  }

  return {
    policy: String(policy).toUpperCase(),
    capacity,
    trace,
    stats: cache.stats,
    accessLog: cache.accessLog,
  };
}
