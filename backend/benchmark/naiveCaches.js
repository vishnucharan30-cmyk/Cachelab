/**
 * Naive O(N) cache implementations used strictly as baselines to benchmark
 * the data-structure speedup of the O(1) linked-list/bucket caches.
 */

/**
 * Naive LRU cache backed by a plain array using linear search (findIndex) and splice.
 * Time complexity: O(capacity) per get and put.
 */
export class NaiveLRUCache {
  /**
   * @param {number} capacity
   */
  constructor(capacity) {
    this.capacity = capacity;
    this.entries = [];
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  get stats() {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      hitRate: total === 0 ? 0 : this.hits / total,
    };
  }

  /**
   * @param {string} key
   * @returns {*}
   */
  get(key) {
    const idx = this.entries.findIndex((entry) => entry.key === key);
    if (idx === -1) {
      this.misses += 1;
      return undefined;
    }
    const [entry] = this.entries.splice(idx, 1);
    this.entries.push(entry);
    this.hits += 1;
    return entry.value;
  }

  /**
   * @param {string} key
   * @param {*} value
   * @returns {string|null}
   */
  put(key, value) {
    if (this.capacity === 0) {
      return null;
    }

    const idx = this.entries.findIndex((entry) => entry.key === key);
    if (idx !== -1) {
      const [entry] = this.entries.splice(idx, 1);
      entry.value = value;
      this.entries.push(entry);
      return null;
    }

    let evictedKey = null;
    if (this.entries.length >= this.capacity) {
      const [oldest] = this.entries.splice(0, 1);
      evictedKey = oldest.key;
      this.evictions += 1;
    }

    this.entries.push({ key, value });
    return evictedKey;
  }
}

/**
 * Naive LFU cache that scans all stored keys on every eviction to find the
 * entry with the lowest frequency (breaking ties by oldest lastUsed tick).
 * Time complexity: O(capacity) per eviction.
 */
export class NaiveLFUCache {
  /**
   * @param {number} capacity
   */
  constructor(capacity) {
    this.capacity = capacity;
    this.store = new Map();
    this.tick = 0;
    this.hits = 0;
    this.misses = 0;
    this.evictions = 0;
  }

  get stats() {
    const total = this.hits + this.misses;
    return {
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
      hitRate: total === 0 ? 0 : this.hits / total,
    };
  }

  /**
   * @param {string} key
   * @returns {*}
   */
  get(key) {
    const entry = this.store.get(key);
    if (entry === undefined) {
      this.misses += 1;
      return undefined;
    }
    this.tick += 1;
    entry.freq += 1;
    entry.lastUsed = this.tick;
    this.hits += 1;
    return entry.value;
  }

  /**
   * @param {string} key
   * @param {*} value
   * @returns {string|null}
   */
  put(key, value) {
    if (this.capacity === 0) {
      return null;
    }

    const existing = this.store.get(key);
    if (existing !== undefined) {
      this.tick += 1;
      existing.value = value;
      existing.freq += 1;
      existing.lastUsed = this.tick;
      return null;
    }

    let evictedKey = null;
    if (this.store.size >= this.capacity) {
      let minKey = null;
      let minFreq = Infinity;
      let minLastUsed = Infinity;

      for (const [k, entry] of this.store.entries()) {
        if (
          entry.freq < minFreq ||
          (entry.freq === minFreq && entry.lastUsed < minLastUsed)
        ) {
          minFreq = entry.freq;
          minLastUsed = entry.lastUsed;
          minKey = k;
        }
      }

      if (minKey !== null) {
        this.store.delete(minKey);
        evictedKey = minKey;
        this.evictions += 1;
      }
    }

    this.tick += 1;
    this.store.set(key, { value, freq: 1, lastUsed: this.tick });
    return evictedKey;
  }
}
