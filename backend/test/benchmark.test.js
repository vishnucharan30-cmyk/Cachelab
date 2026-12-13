import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LRUCache, LFUCache } from '../src/cache/index.js';
import { generateWorkload } from '../src/workload/generator.js';
import { NaiveLRUCache, NaiveLFUCache } from '../benchmark/naiveCaches.js';
import {
  DEFAULT_CAPACITIES,
  DEFAULT_N,
  DEFAULT_UNIQUE_KEYS,
  runBenchmarkSuite,
} from '../benchmark/run.js';

describe('CacheLab Benchmark & Naive Comparison - Milestone 3', () => {
  it('NaiveLRUCache and NaiveLFUCache match O(1) LRUCache and LFUCache hits, misses, and evictions', () => {
    for (const type of ['zipfian', 'recency', 'shift']) {
      const { keys } = generateWorkload({ type, n: 2000, uniqueKeys: 200, seed: 777 });
      for (const capacity of [10, 50]) {
        const o1Lru = new LRUCache(capacity, { recordLog: false });
        const naiveLru = new NaiveLRUCache(capacity);
        const o1Lfu = new LFUCache(capacity, { recordLog: false });
        const naiveLfu = new NaiveLFUCache(capacity);

        for (const key of keys) {
          if (o1Lru.get(key) === undefined) o1Lru.put(key, key);
          if (naiveLru.get(key) === undefined) naiveLru.put(key, key);
          if (o1Lfu.get(key) === undefined) o1Lfu.put(key, key);
          if (naiveLfu.get(key) === undefined) naiveLfu.put(key, key);
        }

        assert.deepEqual(o1Lru.stats, naiveLru.stats, `LRU mismatch for ${type} cap=${capacity}`);
        assert.deepEqual(o1Lfu.stats, naiveLfu.stats, `LFU mismatch for ${type} cap=${capacity}`);
      }
    }
  });

  it('produces reproducible workload winners where no single policy wins every workload', () => {
    const runA = runBenchmarkSuite({
      n: 10_000,
      uniqueKeys: 500,
      seed: 1234,
      capacities: [25, 50, 100],
      writeFiles: false,
    });
    const runB = runBenchmarkSuite({
      n: 10_000,
      uniqueKeys: 500,
      seed: 1234,
      capacities: [25, 50, 100],
      writeFiles: false,
    });

    assert.deepEqual(
      runA.matrix.map((r) => ({ w: r.workload, c: r.capacity, p: r.policy, hr: r.hitRate, ev: r.evictions })),
      runB.matrix.map((r) => ({ w: r.workload, c: r.capacity, p: r.policy, hr: r.hitRate, ev: r.evictions }))
    );

    const winners = new Set(runA.workloadSummaries.map((s) => s.winner));
    assert.ok(winners.size >= 2, `Expected multiple winning policies, got: ${[...winners].join(', ')}`);
  });

  it('persists /benchmark/results.json and /benchmark/results.md with full N=100k dataset and speedups', () => {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const rootBenchmarkDir = path.resolve(currentDir, '../../benchmark');
    const jsonPath = path.join(rootBenchmarkDir, 'results.json');
    const mdPath = path.join(rootBenchmarkDir, 'results.md');

    assert.equal(fs.existsSync(jsonPath), true);
    assert.equal(fs.existsSync(mdPath), true);

    const results = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    assert.equal(results.config.n, DEFAULT_N);
    assert.equal(results.config.uniqueKeys, DEFAULT_UNIQUE_KEYS);
    assert.deepEqual(results.config.capacities, DEFAULT_CAPACITIES);
    assert.equal(results.matrix.length, 3 * DEFAULT_CAPACITIES.length * 3);

    const winners = new Set(results.workloadSummaries.map((s) => s.winner));
    assert.ok(winners.size >= 2, 'No single policy should win every workload');

    const cap1000 = results.dataStructureBenchmark.comparisons.find((c) => c.capacity === 1000);
    assert.ok(cap1000, 'Missing capacity=1000 data-structure comparison');
    assert.ok(cap1000.lru.speedupFactor > 1, `Expected O(1) LRU speedup > 1, got ${cap1000.lru.speedupFactor}`);
    assert.ok(cap1000.lfu.speedupFactor > 1, `Expected O(1) LFU speedup > 1, got ${cap1000.lfu.speedupFactor}`);
  });
});
