/**
 * Shared base class for cache eviction policies.
 * Tracks hits, misses, evictions, hitRate, and a per-request access log.
 */
export class BaseCache {
  /**
   * @param {number} capacity
   * @param {{ recordLog?: boolean }} [options]
   */
  constructor(capacity, options = {}) {
    if (!Number.isInteger(capacity) || capacity < 0) {
      throw new RangeError(`Capacity must be a non-negative integer, got: ${capacity}`);
    }
    this.capacity = capacity;
    this._recordLog = options.recordLog !== false;
    this._hits = 0;
    this._misses = 0;
    this._evictions = 0;
    this._accessLog = [];
    // Pairs a get() miss with its immediately following put() so each request produces one log entry.
    this._pendingMisses = new Map();
  }

  /**
   * Aggregate cache statistics.
   * @returns {{ hits: number, misses: number, evictions: number, hitRate: number }}
   */
  get stats() {
    const total = this._hits + this._misses;
    return {
      hits: this._hits,
      misses: this._misses,
      evictions: this._evictions,
      hitRate: total === 0 ? 0 : this._hits / total,
    };
  }

  /**
   * Copy of the request access log.
   * @returns {Array<{ step: number, key: string, hit: boolean, status: 'hit'|'miss'|'put', evicted: string|null }>}
   */
  get accessLog() {
    return this._accessLog.map((entry) => ({ ...entry }));
  }

  /**
   * Records a get() lookup in stats and accessLog.
   * @param {string} key
   * @param {boolean} hit
   */
  _recordGet(key, hit) {
    if (hit) {
      this._hits += 1;
      if (this._recordLog) {
        this._accessLog.push({
          step: this._accessLog.length + 1,
          key,
          hit: true,
          status: 'hit',
          evicted: null,
        });
      }
      return;
    }

    this._misses += 1;
    if (!this._recordLog) {
      return;
    }
    const entry = {
      step: this._accessLog.length + 1,
      key,
      hit: false,
      status: 'miss',
      evicted: null,
    };
    this._accessLog.push(entry);
    this._pendingMisses.set(key, entry);
  }

  /**
   * Records a put() write and any resulting eviction.
   * @param {string} key
   * @param {string|null} evictedKey
   */
  _recordPut(key, evictedKey) {
    if (evictedKey !== null) {
      this._evictions += 1;
    }

    if (!this._recordLog) {
      return;
    }

    const pending = this._pendingMisses.get(key);
    if (pending) {
      pending.evicted = evictedKey;
      this._pendingMisses.delete(key);
      return;
    }

    this._accessLog.push({
      step: this._accessLog.length + 1,
      key,
      hit: false,
      status: 'put',
      evicted: evictedKey,
    });
  }

  /**
   * Simulates a cache-aside request: checks cache via get(), and on miss stores value via put().
   * @param {string} key
   * @param {*|((key: string) => *)} [valueOrLoader]
   * @returns {{ key: string, value: *, hit: boolean, evicted: string|null }}
   */
  request(key, valueOrLoader) {
    const cached = this.get(key);
    if (cached !== undefined) {
      return { key, value: cached, hit: true, evicted: null };
    }
    const value =
      typeof valueOrLoader === 'function'
        ? valueOrLoader(key)
        : valueOrLoader !== undefined
          ? valueOrLoader
          : { id: key };
    const evicted = this.put(key, value);
    return { key, value, hit: false, evicted };
  }

  /**
   * Clears statistics and access log (subclasses also clear storage).
   */
  _resetTelemetry() {
    this._hits = 0;
    this._misses = 0;
    this._evictions = 0;
    this._accessLog = [];
    this._pendingMisses.clear();
  }
}
