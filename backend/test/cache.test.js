import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { FIFOCache, LRUCache, LFUCache, runTrace } from '../src/cache/index.js';
import { formatTrace } from '../src/cache/traceCli.js';

describe('Cache eviction policies - Milestone 1', () => {
  it('Capacity 2, sequence A,B,A,C: LRU evicts B, FIFO evicts A', () => {
    const keys = ['A', 'B', 'A', 'C'];

    const lruResult = runTrace('lru', 2, keys);
    const fifoResult = runTrace('fifo', 2, keys);

    assert.deepEqual(
      lruResult.trace.map((step) => step.evicted),
      [null, null, null, 'B']
    );
    assert.deepEqual(lruResult.stats, {
      hits: 1,
      misses: 3,
      evictions: 1,
      hitRate: 0.25,
    });

    assert.deepEqual(
      fifoResult.trace.map((step) => step.evicted),
      [null, null, null, 'A']
    );
    assert.deepEqual(fifoResult.stats, {
      hits: 1,
      misses: 3,
      evictions: 1,
      hitRate: 0.25,
    });
  });

  it('Capacity 2, sequence A,A,A,B,C,D: LRU evicts A then B; LFU evicts B then C', () => {
    const keys = ['A', 'A', 'A', 'B', 'C', 'D'];

    const lruResult = runTrace('lru', 2, keys);
    const lfuResult = runTrace('lfu', 2, keys);

    const lruEvictions = lruResult.trace.map((step) => step.evicted).filter(Boolean);
    const lfuEvictions = lfuResult.trace.map((step) => step.evicted).filter(Boolean);

    assert.deepEqual(lruEvictions, ['A', 'B']);
    assert.deepEqual(lfuEvictions, ['B', 'C']);

    assert.equal(lruResult.stats.hits, 2);
    assert.equal(lruResult.stats.misses, 4);
    assert.equal(lfuResult.stats.hits, 2);
    assert.equal(lfuResult.stats.misses, 4);
  });

  it('Capacity 2, sequence X,Y,X,Z,X,W: prints full hit/miss and eviction trace for LRU and LFU', () => {
    const keys = ['X', 'Y', 'X', 'Z', 'X', 'W'];

    const lruResult = runTrace('lru', 2, keys);
    const lfuResult = runTrace('lfu', 2, keys);

    console.log('\n' + formatTrace(lruResult));
    console.log('\n' + formatTrace(lfuResult) + '\n');

    assert.deepEqual(
      lruResult.trace.map((s) => ({ key: s.key, hit: s.hit, evicted: s.evicted })),
      [
        { key: 'X', hit: false, evicted: null },
        { key: 'Y', hit: false, evicted: null },
        { key: 'X', hit: true, evicted: null },
        { key: 'Z', hit: false, evicted: 'Y' },
        { key: 'X', hit: true, evicted: null },
        { key: 'W', hit: false, evicted: 'Z' },
      ]
    );

    assert.deepEqual(
      lfuResult.trace.map((s) => ({ key: s.key, hit: s.hit, evicted: s.evicted })),
      [
        { key: 'X', hit: false, evicted: null },
        { key: 'Y', hit: false, evicted: null },
        { key: 'X', hit: true, evicted: null },
        { key: 'Z', hit: false, evicted: 'Y' },
        { key: 'X', hit: true, evicted: null },
        { key: 'W', hit: false, evicted: 'Z' },
      ]
    );

    // Verify accessLog structure matches the trace
    assert.equal(lruResult.accessLog.length, 6);
    assert.equal(lfuResult.accessLog.length, 6);
    assert.deepEqual(
      lruResult.accessLog.map(({ key, hit, evicted }) => ({ key, hit, evicted })),
      lruResult.trace.map(({ key, hit, evicted }) => ({ key, hit, evicted }))
    );
  });

  it('LFU breaks minimum-frequency ties by evicting least recently used key in that bucket', () => {
    const cache = new LFUCache(2);
    cache.put('A', 1); // freq(A)=1
    cache.put('B', 2); // freq(B)=1, bucket 1 order: [A, B]
    cache.get('A');    // freq(A)=2
    cache.get('B');    // freq(B)=2, bucket 2 order: [A, B] (A is LRU in bucket 2)
    const evicted = cache.put('C', 3); // minFreq=2, evicts A
    assert.equal(evicted, 'A');
    assert.equal(cache.get('A'), undefined);
    assert.equal(cache.get('B'), 2);
    assert.equal(cache.get('C'), 3);
  });

  it('Edge case: capacity 1 across FIFO, LRU, and LFU', () => {
    for (const CacheClass of [FIFOCache, LRUCache, LFUCache]) {
      const cache = new CacheClass(1);
      assert.equal(cache.put('A', { name: 'Item A' }), null);
      assert.equal(cache.size, 1);
      assert.deepEqual(cache.get('A'), { name: 'Item A' });

      const evicted = cache.put('B', { name: 'Item B' });
      assert.equal(evicted, 'A');
      assert.equal(cache.size, 1);
      assert.equal(cache.get('A'), undefined);
      assert.deepEqual(cache.get('B'), { name: 'Item B' });
      assert.equal(cache.stats.evictions, 1);
      assert.equal(cache.stats.hits, 2);
      assert.equal(cache.stats.misses, 1);
    }
  });

  it('Edge case: capacity 0 never stores items or evicts', () => {
    for (const CacheClass of [FIFOCache, LRUCache, LFUCache]) {
      const cache = new CacheClass(0);
      assert.equal(cache.put('A', 1), null);
      assert.equal(cache.size, 0);
      assert.equal(cache.get('A'), undefined);
      assert.equal(cache.stats.evictions, 0);
      assert.equal(cache.stats.misses, 1);
      assert.equal(cache.stats.hits, 0);
      assert.equal(cache.stats.hitRate, 0);
    }
  });

  it('Edge case: repeated put of the same key updates value without evicting', () => {
    // FIFO keeps original insertion position on update
    const fifo = new FIFOCache(2);
    fifo.put('A', 1);
    fifo.put('B', 2);
    assert.equal(fifo.put('A', 10), null);
    assert.equal(fifo.get('A'), 10);
    assert.equal(fifo.put('C', 3), 'A'); // A is still oldest in FIFO
    assert.equal(fifo.stats.evictions, 1);

    // LRU promotes key to MRU on repeated put
    const lru = new LRUCache(2);
    lru.put('A', 1);
    lru.put('B', 2);
    assert.equal(lru.put('A', 10), null);
    assert.equal(lru.get('A'), 10);
    assert.equal(lru.put('C', 3), 'B'); // B was LRU, so B is evicted
    assert.equal(lru.stats.evictions, 1);

    // LFU increments frequency on repeated put
    const lfu = new LFUCache(2);
    lfu.put('A', 1); // freq(A)=1
    lfu.put('B', 2); // freq(B)=1
    assert.equal(lfu.put('A', 10), null); // freq(A)=2
    assert.equal(lfu.get('A'), 10); // freq(A)=3
    assert.equal(lfu.put('C', 3), 'B'); // minFreq=1 -> B evicted
    assert.equal(lfu.stats.evictions, 1);
  });

  it('Edge case: get on a missing key records miss and leaves cache untouched', () => {
    for (const CacheClass of [FIFOCache, LRUCache, LFUCache]) {
      const cache = new CacheClass(2);
      cache.put('A', 1);
      assert.equal(cache.get('MISSING'), undefined);
      assert.equal(cache.size, 1);
      assert.equal(cache.stats.misses, 1);
      assert.equal(cache.stats.hits, 0);
      assert.equal(cache.stats.hitRate, 0);
      assert.deepEqual(cache.accessLog.at(-1), {
        step: 2,
        key: 'MISSING',
        hit: false,
        status: 'miss',
        evicted: null,
      });
    }
  });

  it('Edge case: falsy values (0, false, empty string, null) are cached properly', () => {
    for (const CacheClass of [FIFOCache, LRUCache, LFUCache]) {
      const cache = new CacheClass(4);
      cache.put('zero', 0);
      cache.put('bool', false);
      cache.put('empty', '');
      cache.put('nil', null);

      assert.equal(cache.get('zero'), 0);
      assert.equal(cache.get('bool'), false);
      assert.equal(cache.get('empty'), '');
      assert.equal(cache.get('nil'), null);
      assert.equal(cache.stats.hits, 4);
      assert.equal(cache.stats.misses, 0);
      assert.equal(cache.stats.hitRate, 1);
    }
  });

  it('Rejects invalid capacities', () => {
    for (const CacheClass of [FIFOCache, LRUCache, LFUCache]) {
      assert.throws(() => new CacheClass(-1), RangeError);
      assert.throws(() => new CacheClass(1.5), RangeError);
    }
  });
});
