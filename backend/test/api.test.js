import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { resetBenchmarkStore } from '../src/benchmark/simulator.js';

let server;
let baseUrl;

async function requestJson(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json();
  return { status: res.status, headers: res.headers, data };
}

describe('CacheLab Express API - Milestone 2', () => {
  before(async () => {
    const app = createApp();
    server = http.createServer(app);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  beforeEach(() => {
    resetBenchmarkStore();
  });

  it('enables CORS headers on responses and preflight requests', async () => {
    const res = await fetch(`${baseUrl}/api/health`, {
      headers: { Origin: 'http://localhost:5173' },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('access-control-allow-origin'), '*');

    const preflight = await fetch(`${baseUrl}/api/simulate`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://localhost:5173',
        'Access-Control-Request-Method': 'POST',
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
  });

  it('POST /api/simulate returns stats, simulated latency, and per-request trace', async () => {
    const { status, data } = await requestJson('/api/simulate', {
      method: 'POST',
      body: JSON.stringify({
        policy: 'lru',
        capacity: 2,
        keys: ['prod_001', 'prod_002', 'prod_001', 'prod_003'],
      }),
    });

    assert.equal(status, 200);
    assert.equal(data.policy, 'lru');
    assert.equal(data.capacity, 2);
    assert.equal(data.stats.hits, 1);
    assert.equal(data.stats.misses, 3);
    assert.equal(data.stats.evictions, 1);
    assert.equal(data.stats.hitRate, 0.25);
    assert.equal(data.stats.totalRequests, 4);
    assert.equal(data.stats.totalLatencyMs, 3 * 80 + 1 * 2);
    assert.equal(data.stats.avgLatencyMs, Number(((3 * 80 + 2) / 4).toFixed(2)));
    assert.equal(data.stats.timeSavedMs, 4 * 80 - (3 * 80 + 2));

    assert.equal(data.trace.length, 4);
    assert.equal(data.trace[2].hit, true);
    assert.equal(data.trace[2].latencyMs, 2);
    assert.equal(data.trace[3].hit, false);
    assert.equal(data.trace[3].evicted, 'prod_002');
    assert.equal(data.trace[3].latencyMs, 80);
    assert.equal(data.trace[3].product.id, 'prod_003');
    assert.equal(typeof data.trace[3].product.name, 'string');
    assert.equal(typeof data.trace[3].product.price, 'number');
    assert.equal(typeof data.trace[3].product.stock, 'number');
  });

  it('POST /api/compare returns stats for FIFO, LRU, and LFU on the same sequence', async () => {
    const { status, data } = await requestJson('/api/compare', {
      method: 'POST',
      body: JSON.stringify({
        capacity: 2,
        keys: ['A', 'A', 'A', 'B', 'C', 'D', 'A'],
      }),
    });

    assert.equal(status, 200);
    assert.equal(data.capacity, 2);
    assert.equal(data.totalRequests, 7);
    assert.equal(data.uniqueKeysInTrace, 4);
    assert.equal(data.winner, 'lfu');

    assert.equal(data.results.fifo.hits, 2);
    assert.equal(data.results.lru.hits, 2);
    assert.equal(data.results.lfu.hits, 3);
    assert.ok(data.results.lfu.hitRate > data.results.lru.hitRate);
  });

  it('POST /api/workload generates deterministic sequences for zipfian, recency, and shift', async () => {
    for (const type of ['zipfian', 'recency', 'shift']) {
      const res1 = await requestJson('/api/workload', {
        method: 'POST',
        body: JSON.stringify({ type, n: 200, uniqueKeys: 30, seed: 12345 }),
      });
      const res2 = await requestJson('/api/workload', {
        method: 'POST',
        body: JSON.stringify({ type, n: 200, uniqueKeys: 30, seed: 12345 }),
      });
      const res3 = await requestJson('/api/workload', {
        method: 'POST',
        body: JSON.stringify({ type, n: 200, uniqueKeys: 30, seed: 99999 }),
      });

      assert.equal(res1.status, 200);
      assert.equal(res1.data.type, type);
      assert.equal(res1.data.n, 200);
      assert.equal(res1.data.uniqueKeys, 30);
      assert.equal(res1.data.seed, 12345);
      assert.equal(res1.data.keys.length, 200);
      assert.ok(new Set(res1.data.keys).size <= 30);
      assert.deepEqual(res1.data.keys, res2.data.keys);
      assert.notDeepEqual(res1.data.keys, res3.data.keys);
    }
  });

  it('GET /api/benchmark returns default benchmarks and updates after POST /api/compare', async () => {
    const initial = await requestJson('/api/benchmark');
    assert.equal(initial.status, 200);
    assert.equal(initial.data.source, 'default');
    assert.ok(initial.data.results.fifo);
    assert.ok(initial.data.results.lru);
    assert.ok(initial.data.results.lfu);
    assert.equal(initial.data.scenarios.length, 3);

    const compareRes = await requestJson('/api/compare', {
      method: 'POST',
      body: JSON.stringify({
        capacity: 3,
        keys: ['prod_1', 'prod_2', 'prod_1', 'prod_3', 'prod_4', 'prod_1'],
      }),
    });
    assert.equal(compareRes.status, 200);

    const updated = await requestJson('/api/benchmark');
    assert.equal(updated.status, 200);
    assert.equal(updated.data.source, 'compare');
    assert.equal(updated.data.capacity, 3);
    assert.equal(updated.data.totalRequests, 6);
    assert.deepEqual(updated.data.results, compareRes.data.results);
    assert.equal(updated.data.winner, compareRes.data.winner);
  });

  it('GET /api/benchmark/report returns persisted Milestone 3 results.json', async () => {
    const { status, data } = await requestJson('/api/benchmark/report');
    assert.equal(status, 200);
    assert.equal(data.config.n, 100000);
    assert.equal(data.config.uniqueKeys, 5000);
    assert.equal(data.workloadSummaries.length, 3);
    assert.equal(data.matrix.length, 45);
  });

  it('returns clean 400/404 JSON errors for invalid inputs, malformed JSON, and unknown routes', async () => {
    // Invalid policy
    const badPolicy = await requestJson('/api/simulate', {
      method: 'POST',
      body: JSON.stringify({ policy: 'random', capacity: 2, keys: ['A'] }),
    });
    assert.equal(badPolicy.status, 400);
    assert.equal(badPolicy.data.error.code, 'INVALID_POLICY');

    // Invalid capacity
    const badCapacity = await requestJson('/api/compare', {
      method: 'POST',
      body: JSON.stringify({ capacity: -1, keys: ['A'] }),
    });
    assert.equal(badCapacity.status, 400);
    assert.equal(badCapacity.data.error.code, 'INVALID_CAPACITY');

    // Empty keys
    const emptyKeys = await requestJson('/api/compare', {
      method: 'POST',
      body: JSON.stringify({ capacity: 2, keys: [] }),
    });
    assert.equal(emptyKeys.status, 400);
    assert.equal(emptyKeys.data.error.code, 'INVALID_KEYS');

    // Non-string key element
    const badKeyElement = await requestJson('/api/simulate', {
      method: 'POST',
      body: JSON.stringify({ policy: 'lru', capacity: 2, keys: ['A', 123] }),
    });
    assert.equal(badKeyElement.status, 400);
    assert.equal(badKeyElement.data.error.code, 'INVALID_KEYS');

    // Invalid workload type and n
    const badWorkloadType = await requestJson('/api/workload', {
      method: 'POST',
      body: JSON.stringify({ type: 'uniform', n: 10, uniqueKeys: 5 }),
    });
    assert.equal(badWorkloadType.status, 400);
    assert.equal(badWorkloadType.data.error.code, 'INVALID_WORKLOAD_TYPE');

    const badWorkloadN = await requestJson('/api/workload', {
      method: 'POST',
      body: JSON.stringify({ type: 'zipfian', n: 0, uniqueKeys: 5 }),
    });
    assert.equal(badWorkloadN.status, 400);
    assert.equal(badWorkloadN.data.error.code, 'INVALID_N');

    // Malformed JSON
    const malformedJson = await fetch(`${baseUrl}/api/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{ invalid json',
    });
    const malformedBody = await malformedJson.json();
    assert.equal(malformedJson.status, 400);
    assert.equal(malformedBody.error.code, 'INVALID_JSON');

    // Unknown route
    const notFound = await requestJson('/api/does-not-exist');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.data.error.code, 'NOT_FOUND');
  });
});
