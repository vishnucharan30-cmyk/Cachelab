import { performance } from 'node:perf_hooks';
import { createCache } from '../cache/index.js';
import { getProduct } from '../catalog/catalog.js';
import { generateWorkload, WORKLOAD_TYPES } from '../workload/generator.js';

export const POLICIES = ['fifo', 'lru', 'lfu'];
export const HIT_LATENCY_MS = 2;
export const MISS_LATENCY_MS = 80;

let latestBenchmark = null;

/**
 * Simulates a single eviction policy against a key sequence and returns enriched stats + trace.
 * @param {{ policy: 'fifo'|'lru'|'lfu', capacity: number, keys: string[] }} params
 */
export function simulatePolicy({ policy, capacity, keys }) {
  const normalizedPolicy = String(policy).toLowerCase();
  const cache = createCache(normalizedPolicy, capacity);
  const trace = new Array(keys.length);

  const startedAt = performance.now();
  let totalLatencyMs = 0;

  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    const result = cache.request(key, getProduct);
    const latencyMs = result.hit ? HIT_LATENCY_MS : MISS_LATENCY_MS;
    totalLatencyMs += latencyMs;

    trace[i] = {
      step: i + 1,
      key,
      hit: result.hit,
      evicted: result.evicted,
      latencyMs,
      product: result.value,
      cacheState: cache.snapshot().map((entry) =>
        entry.freq !== undefined ? `${entry.key}(${entry.freq})` : entry.key
      ),
    };
  }

  const computeTimeMs = Number((performance.now() - startedAt).toFixed(3));
  const baseStats = cache.stats;
  const totalRequests = keys.length;
  const uncachedLatencyMs = totalRequests * MISS_LATENCY_MS;

  return {
    policy: normalizedPolicy,
    capacity,
    stats: {
      ...baseStats,
      totalRequests,
      avgLatencyMs: totalRequests === 0 ? 0 : Number((totalLatencyMs / totalRequests).toFixed(2)),
      totalLatencyMs,
      uncachedLatencyMs,
      timeSavedMs: uncachedLatencyMs - totalLatencyMs,
      computeTimeMs,
    },
    trace,
  };
}

/**
 * Runs all three eviction policies on the same capacity and key sequence.
 * Also updates the latest benchmark store.
 * @param {{ capacity: number, keys: string[], recordBenchmark?: boolean }} params
 */
export function comparePolicies({ capacity, keys, recordBenchmark = true }) {
  const results = {};

  for (const policy of POLICIES) {
    const sim = simulatePolicy({ policy, capacity, keys });
    results[policy] = sim.stats;
  }

  const winner = POLICIES.reduce((best, current) =>
    results[current].hitRate > results[best].hitRate ? current : best
  , POLICIES[0]);

  const summary = {
    capacity,
    totalRequests: keys.length,
    uniqueKeysInTrace: new Set(keys).size,
    winner,
    results,
  };

  if (recordBenchmark) {
    latestBenchmark = {
      updatedAt: new Date().toISOString(),
      source: 'compare',
      ...summary,
    };
  }

  return summary;
}

/**
 * Computes default baseline benchmarks across all three workload types.
 * @returns {object}
 */
export function runDefaultBenchmark() {
  const capacity = 20;
  const n = 500;
  const uniqueKeys = 100;
  const seed = 42;

  const scenarios = WORKLOAD_TYPES.map((type) => {
    const { keys } = generateWorkload({ type, n, uniqueKeys, seed });
    const comparison = comparePolicies({ capacity, keys, recordBenchmark: false });
    return {
      workload: type,
      n,
      uniqueKeys,
      seed,
      ...comparison,
    };
  });

  const primary = scenarios[0];
  latestBenchmark = {
    updatedAt: new Date().toISOString(),
    source: 'default',
    capacity: primary.capacity,
    totalRequests: primary.totalRequests,
    uniqueKeysInTrace: primary.uniqueKeysInTrace,
    winner: primary.winner,
    results: primary.results,
    scenarios,
  };

  return latestBenchmark;
}

/**
 * Returns the most recent benchmark result, running the default suite if none exists yet.
 * @returns {object}
 */
export function getLatestBenchmark() {
  if (!latestBenchmark) {
    return runDefaultBenchmark();
  }
  return latestBenchmark;
}

/**
 * Resets in-memory benchmark state (used by unit tests).
 */
export function resetBenchmarkStore() {
  latestBenchmark = null;
}
