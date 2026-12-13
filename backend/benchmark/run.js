import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FIFOCache, LRUCache, LFUCache } from '../src/cache/index.js';
import { getProduct } from '../src/catalog/catalog.js';
import { generateWorkload } from '../src/workload/generator.js';
import { NaiveLRUCache, NaiveLFUCache } from './naiveCaches.js';

export const DEFAULT_N = 100_000;
export const DEFAULT_UNIQUE_KEYS = 5_000;
export const DEFAULT_SEED = 20261213;
export const DEFAULT_CAPACITIES = [50, 100, 250, 500, 1000];

const HIT_LATENCY_MS = 2;
const MISS_LATENCY_MS = 80;

const WORKLOAD_SPECS = [
  {
    id: 'recency',
    label: 'Recency-Biased ("Flash Sale")',
    type: 'recency',
  },
  {
    id: 'zipfian',
    label: 'Zipfian ("Bestsellers", s=1.1)',
    type: 'zipfian',
    exponent: 1.1,
  },
  {
    id: 'shift',
    label: 'LFU Pollution Shift ("Set A -> Set B")',
    type: 'shift',
  },
];

const POLICY_CLASSES = {
  fifo: FIFOCache,
  lru: LRUCache,
  lfu: LFUCache,
};

/**
 * Pre-resolves product values for each request key so timing measures pure cache operations.
 * @param {string[]} keys
 * @returns {object[]}
 */
function buildProductTrace(keys) {
  const catalog = new Map();
  const products = new Array(keys.length);
  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    let product = catalog.get(key);
    if (product === undefined) {
      product = getProduct(key);
      catalog.set(key, product);
    }
    products[i] = product;
  }
  return products;
}

/**
 * Executes a single cache benchmark run and returns stats + timing metrics.
 */
function executeCacheRun(CacheClass, capacity, keys, products, options = {}) {
  const cache = new CacheClass(capacity, options);
  const startNs = process.hrtime.bigint();

  for (let i = 0; i < keys.length; i += 1) {
    const key = keys[i];
    if (cache.get(key) === undefined) {
      cache.put(key, products[i]);
    }
  }

  const elapsedNs = Number(process.hrtime.bigint() - startNs);
  const runtimeMs = elapsedNs / 1e6;
  const runtimeSec = elapsedNs / 1e9;
  const stats = cache.stats;
  const simulatedLatencyMs = stats.hits * HIT_LATENCY_MS + stats.misses * MISS_LATENCY_MS;

  return {
    hits: stats.hits,
    misses: stats.misses,
    evictions: stats.evictions,
    hitRate: Number((stats.hitRate * 100).toFixed(2)),
    runtimeMs: Number(runtimeMs.toFixed(3)),
    throughputOpsPerSec: Math.round(keys.length / runtimeSec),
    simulatedLatencyMs,
    avgSimulatedLatencyMs: Number((simulatedLatencyMs / keys.length).toFixed(2)),
  };
}

/**
 * Runs a quick untimed JIT warmup for all cache implementations.
 */
function warmup(keys, products) {
  const warmKeys = keys.slice(0, Math.min(2000, keys.length));
  const warmProducts = products.slice(0, warmKeys.length);
  for (const CacheClass of [FIFOCache, LRUCache, LFUCache]) {
    executeCacheRun(CacheClass, 100, warmKeys, warmProducts, { recordLog: false });
  }
  for (const NaiveClass of [NaiveLRUCache, NaiveLFUCache]) {
    executeCacheRun(NaiveClass, 100, warmKeys, warmProducts);
  }
}

/**
 * Summarizes which policy wins each workload (by average hit rate across capacities and at each capacity).
 */
function summarizeWorkloads(policyMatrix) {
  const summaries = [];

  for (const spec of WORKLOAD_SPECS) {
    const rows = policyMatrix.filter((row) => row.workload === spec.id);
    const byPolicy = { fifo: [], lru: [], lfu: [] };
    for (const row of rows) {
      byPolicy[row.policy].push(row.hitRate);
    }

    const avgHitRate = {};
    for (const policy of ['fifo', 'lru', 'lfu']) {
      const vals = byPolicy[policy];
      avgHitRate[policy] = Number(
        (vals.reduce((sum, v) => sum + v, 0) / vals.length).toFixed(2)
      );
    }

    const ranked = Object.entries(avgHitRate).sort((a, b) => b[1] - a[1]);
    const [winnerPolicy, winnerRate] = ranked[0];
    const [runnerUpPolicy, runnerUpRate] = ranked[1];
    const marginPctPoints = Number((winnerRate - runnerUpRate).toFixed(2));

    summaries.push({
      workload: spec.id,
      label: spec.label,
      winner: winnerPolicy,
      winnerAvgHitRate: winnerRate,
      runnerUp: runnerUpPolicy,
      runnerUpAvgHitRate: runnerUpRate,
      marginPctPoints,
      avgHitRates: avgHitRate,
    });
  }

  return summaries;
}

/**
 * Benchmarks O(1) LRU and LFU against naive O(N) implementations on the same dataset.
 */
function benchmarkDataStructures(keys, products, capacities) {
  const comparisons = [];

  for (const capacity of capacities) {
    const o1Lru = executeCacheRun(LRUCache, capacity, keys, products, { recordLog: false });
    const naiveLru = executeCacheRun(NaiveLRUCache, capacity, keys, products);

    if (
      o1Lru.hits !== naiveLru.hits ||
      o1Lru.misses !== naiveLru.misses ||
      o1Lru.evictions !== naiveLru.evictions
    ) {
      throw new Error(
        `LRU mismatch at capacity=${capacity}: O(1)=${JSON.stringify(o1Lru)} vs Naive=${JSON.stringify(naiveLru)}`
      );
    }

    const o1Lfu = executeCacheRun(LFUCache, capacity, keys, products, { recordLog: false });
    const naiveLfu = executeCacheRun(NaiveLFUCache, capacity, keys, products);

    if (
      o1Lfu.hits !== naiveLfu.hits ||
      o1Lfu.misses !== naiveLfu.misses ||
      o1Lfu.evictions !== naiveLfu.evictions
    ) {
      throw new Error(
        `LFU mismatch at capacity=${capacity}: O(1)=${JSON.stringify(o1Lfu)} vs Naive=${JSON.stringify(naiveLfu)}`
      );
    }

    comparisons.push({
      capacity,
      lru: {
        o1RuntimeMs: o1Lru.runtimeMs,
        naiveRuntimeMs: naiveLru.runtimeMs,
        o1OpsPerSec: o1Lru.throughputOpsPerSec,
        naiveOpsPerSec: naiveLru.throughputOpsPerSec,
        speedupFactor: Number((naiveLru.runtimeMs / o1Lru.runtimeMs).toFixed(2)),
      },
      lfu: {
        o1RuntimeMs: o1Lfu.runtimeMs,
        naiveRuntimeMs: naiveLfu.runtimeMs,
        o1OpsPerSec: o1Lfu.throughputOpsPerSec,
        naiveOpsPerSec: naiveLfu.throughputOpsPerSec,
        speedupFactor: Number((naiveLfu.runtimeMs / o1Lfu.runtimeMs).toFixed(2)),
      },
    });
  }

  return comparisons;
}

/**
 * Formats benchmark results as a Markdown report.
 */
export function formatResultsMarkdown(results) {
  const lines = [];
  lines.push('# CacheLab Benchmark Results');
  lines.push('');
  lines.push(
    `- **Requests per workload (N):** ${results.config.n.toLocaleString('en-US')}`
  );
  lines.push(
    `- **Unique products:** ${results.config.uniqueKeys.toLocaleString('en-US')}`
  );
  lines.push(`- **Seed:** \`${results.config.seed}\``);
  lines.push(
    `- **Capacities:** ${results.config.capacities.join(', ')}`
  );
  lines.push(
    `- **Latency model:** ${HIT_LATENCY_MS}ms cache hit / ${MISS_LATENCY_MS}ms DB miss`
  );
  lines.push('');
  lines.push('## Workload Winners Summary');
  lines.push('');
  lines.push(
    '| Workload | Winner | Avg Hit Rate | Runner-Up | Margin (pp) | FIFO Avg | LRU Avg | LFU Avg |'
  );
  lines.push(
    '| --- | --- | ---: | --- | ---: | ---: | ---: | ---: |'
  );

  for (const s of results.workloadSummaries) {
    lines.push(
      `| ${s.label} | **${s.winner.toUpperCase()}** | ${s.winnerAvgHitRate.toFixed(2)}% | ${s.runnerUp.toUpperCase()} (${s.runnerUpAvgHitRate.toFixed(2)}%) | +${s.marginPctPoints.toFixed(2)} pp | ${s.avgHitRates.fifo.toFixed(2)}% | ${s.avgHitRates.lru.toFixed(2)}% | ${s.avgHitRates.lfu.toFixed(2)}% |`
    );
  }

  lines.push('');
  lines.push('## Full Policy Comparison Matrix');
  lines.push('');
  lines.push(
    '| Workload | Capacity | Policy | Hit Rate | Evictions | Runtime (ms) | Throughput (ops/s) | Simulated Latency (ms) |'
  );
  lines.push(
    '| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: |'
  );

  for (const row of results.matrix) {
    lines.push(
      `| ${row.workload} | ${row.capacity} | ${row.policy.toUpperCase()} | ${row.hitRate.toFixed(2)}% | ${row.evictions.toLocaleString('en-US')} | ${row.runtimeMs.toFixed(2)} | ${row.throughputOpsPerSec.toLocaleString('en-US')} | ${row.simulatedLatencyMs.toLocaleString('en-US')} |`
    );
  }

  lines.push('');
  lines.push('## Data-Structure Efficiency: O(1) vs Naive (Zipfian s=1.1, N=100,000)');
  lines.push('');
  lines.push(
    '| Capacity | O(1) LRU (ms) | Naive LRU (ms) | LRU Speedup | O(1) LFU (ms) | Naive LFU (ms) | LFU Speedup |'
  );
  lines.push(
    '| ---: | ---: | ---: | ---: | ---: | ---: | ---: |'
  );

  for (const ds of results.dataStructureBenchmark.comparisons) {
    lines.push(
      `| ${ds.capacity} | ${ds.lru.o1RuntimeMs.toFixed(2)} | ${ds.lru.naiveRuntimeMs.toFixed(2)} | **${ds.lru.speedupFactor}x** | ${ds.lfu.o1RuntimeMs.toFixed(2)} | ${ds.lfu.naiveRuntimeMs.toFixed(2)} | **${ds.lfu.speedupFactor}x** |`
    );
  }

  lines.push('');
  return lines.join('\n');
}

/**
 * Runs the full Milestone 3 benchmark suite and optionally writes output files.
 */
export function runBenchmarkSuite({
  n = DEFAULT_N,
  uniqueKeys = DEFAULT_UNIQUE_KEYS,
  seed = DEFAULT_SEED,
  capacities = DEFAULT_CAPACITIES,
  writeFiles = true,
  outputDir,
} = {}) {
  const workloads = {};
  for (const spec of WORKLOAD_SPECS) {
    const generated = generateWorkload({
      type: spec.type,
      n,
      uniqueKeys,
      seed,
      ...(spec.exponent ? { exponent: spec.exponent } : {}),
    });
    workloads[spec.id] = {
      spec,
      keys: generated.keys,
      products: buildProductTrace(generated.keys),
    };
  }

  warmup(workloads.zipfian.keys, workloads.zipfian.products);

  const matrix = [];
  for (const spec of WORKLOAD_SPECS) {
    const { keys, products } = workloads[spec.id];
    for (const capacity of capacities) {
      for (const policy of ['fifo', 'lru', 'lfu']) {
        const metrics = executeCacheRun(
          POLICY_CLASSES[policy],
          capacity,
          keys,
          products,
          { recordLog: false }
        );
        matrix.push({
          workload: spec.id,
          workloadLabel: spec.label,
          capacity,
          policy,
          ...metrics,
        });
      }
    }
  }

  const workloadSummaries = summarizeWorkloads(matrix);
  const dsComparisons = benchmarkDataStructures(
    workloads.zipfian.keys,
    workloads.zipfian.products,
    capacities
  );
  const largestCap = dsComparisons[dsComparisons.length - 1];

  const results = {
    generatedAt: new Date().toISOString(),
    config: {
      n,
      uniqueKeys,
      seed,
      capacities,
      hitLatencyMs: HIT_LATENCY_MS,
      missLatencyMs: MISS_LATENCY_MS,
    },
    workloadSummaries,
    matrix,
    dataStructureBenchmark: {
      dataset: 'zipfian (s=1.1)',
      n,
      comparisons: dsComparisons,
      headline: {
        capacity: largestCap.capacity,
        lruMessage: `O(1) LRU was ${largestCap.lru.speedupFactor}x faster than naive LRU at capacity ${largestCap.capacity}`,
        lfuMessage: `O(1) LFU was ${largestCap.lfu.speedupFactor}x faster than naive LFU at capacity ${largestCap.capacity}`,
      },
    },
  };

  if (writeFiles) {
    const currentDir = path.dirname(fileURLToPath(import.meta.url));
    const targetDir = outputDir || path.resolve(currentDir, '../../benchmark');
    fs.mkdirSync(targetDir, { recursive: true });
    fs.writeFileSync(
      path.join(targetDir, 'results.json'),
      JSON.stringify(results, null, 2),
      'utf8'
    );
    fs.writeFileSync(
      path.join(targetDir, 'results.md'),
      formatResultsMarkdown(results),
      'utf8'
    );
  }

  return results;
}

function main() {
  console.log(
    `Running CacheLab benchmark (N=${DEFAULT_N.toLocaleString('en-US')}, uniqueKeys=${DEFAULT_UNIQUE_KEYS.toLocaleString('en-US')}, seed=${DEFAULT_SEED})...\n`
  );

  const results = runBenchmarkSuite();

  console.log('=== Workload Winners Summary ===');
  for (const s of results.workloadSummaries) {
    console.log(
      `- ${s.label}: ${s.winner.toUpperCase()} wins with ${s.winnerAvgHitRate.toFixed(2)}% avg hit rate (+${s.marginPctPoints.toFixed(2)} pp ahead of ${s.runnerUp.toUpperCase()} at ${s.runnerUpAvgHitRate.toFixed(2)}%)`
    );
  }

  console.log('\n=== Data-Structure Efficiency (O(1) vs Naive) ===');
  for (const ds of results.dataStructureBenchmark.comparisons) {
    console.log(
      `- cap=${String(ds.capacity).padStart(4)}: O(1) LRU ${ds.lru.o1RuntimeMs.toFixed(2)}ms vs Naive ${ds.lru.naiveRuntimeMs.toFixed(2)}ms (${ds.lru.speedupFactor}x faster) | O(1) LFU ${ds.lfu.o1RuntimeMs.toFixed(2)}ms vs Naive ${ds.lfu.naiveRuntimeMs.toFixed(2)}ms (${ds.lfu.speedupFactor}x faster)`
    );
  }

  console.log(`\n${results.dataStructureBenchmark.headline.lruMessage}`);
  console.log(`${results.dataStructureBenchmark.headline.lfuMessage}`);
  console.log('\nResults saved to /benchmark/results.json and /benchmark/results.md.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
