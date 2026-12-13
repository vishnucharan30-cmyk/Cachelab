import React, { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import {
  comparePoliciesApi,
  generateWorkloadApi,
  parseKeysInput,
} from '../api.js';

const POLICY_COLORS = {
  fifo: '#64748b',
  lru: '#2563eb',
  lfu: '#16a34a',
};

function explainComparison(comparison, workloadMeta) {
  if (!comparison) return '';
  const { winner, results } = comparison;
  const sorted = ['fifo', 'lru', 'lfu']
    .map((p) => ({ policy: p, hitRate: results[p].hitRate * 100 }))
    .sort((a, b) => b.hitRate - a.hitRate);
  const margin = (sorted[0].hitRate - sorted[1].hitRate).toFixed(2);
  const runnerUp = sorted[1].policy.toUpperCase();

  if (sorted[0].hitRate === sorted[1].hitRate) {
    return `${sorted[0].policy.toUpperCase()} and ${runnerUp} tied at ${sorted[0].hitRate.toFixed(
      1
    )}% hit rate on this ${comparison.totalRequests}-request trace. Try increasing N or adjusting capacity relative to unique keys (${comparison.uniqueKeysInTrace}) to expose eviction differences.`;
  }

  if (winner === 'lfu') {
    return `LFU won by +${margin} percentage points over ${runnerUp}. Because ${
      workloadMeta === 'zipfian' ? 'Zipfian ("Bestsellers")' : 'this'
    } traffic repeatedly accesses a stable set of popular items, frequency counting protects high-demand products from being evicted by occasional one-off catalog scans.`;
  }
  if (winner === 'lru') {
    return `LRU won by +${margin} percentage points over ${runnerUp}. ${
      workloadMeta === 'shift'
        ? 'When popularity shifts abruptly from one product set to another, LRU immediately discards cold items from the previous phase, whereas LFU clings to stale high-frequency keys.'
        : 'With strong temporal locality, recently accessed items stay hot while FIFO evicts old popular keys blindly and LFU adapts slowly to changing active windows.'
    }`;
  }
  return `FIFO edged out ${runnerUp} by +${margin} percentage points on this specific trace, showing that when access frequencies and recency do not strongly diverge, simple insertion-order queuing can perform comparably with lower metadata overhead.`;
}

export default function ComparePage() {
  const [capacity, setCapacity] = useState(20);
  const [mode, setMode] = useState('workload');
  const [workloadType, setWorkloadType] = useState('zipfian');
  const [n, setN] = useState(500);
  const [uniqueKeys, setUniqueKeys] = useState(100);
  const [seed, setSeed] = useState(42);
  const [customKeys, setCustomKeys] = useState('A, A, A, B, C, D, A, B, A, E');

  const [comparison, setComparison] = useState(null);
  const [lastWorkloadLabel, setLastWorkloadLabel] = useState('zipfian');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function runCompare(overrideMode = mode) {
    setError('');
    setLoading(true);
    try {
      let keys;
      let activeType = 'custom';

      if (overrideMode === 'workload') {
        const wl = await generateWorkloadApi({
          type: workloadType,
          n: Number(n),
          uniqueKeys: Number(uniqueKeys),
          seed: Number(seed),
        });
        keys = wl.keys;
        activeType = wl.type;
      } else {
        keys = parseKeysInput(customKeys);
        if (keys.length === 0) {
          throw new Error('Enter at least one key in the custom sequence.');
        }
      }

      const data = await comparePoliciesApi({
        capacity: Number(capacity),
        keys,
      });
      setComparison(data);
      setLastWorkloadLabel(activeType);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    runCompare('workload');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chartData = comparison
    ? ['fifo', 'lru', 'lfu'].map((policy) => {
        const s = comparison.results[policy];
        return {
          policy: policy.toUpperCase(),
          key: policy,
          hitRate: Number((s.hitRate * 100).toFixed(2)),
          timeSavedSec: Number((s.timeSavedMs / 1000).toFixed(2)),
          timeSavedMs: s.timeSavedMs,
          avgLatencyMs: s.avgLatencyMs,
        };
      })
    : [];

  return (
    <>
      <section className="card">
        <h2>Side-by-Side Policy Comparison</h2>
        <p className="subtitle">
          Execute FIFO, LRU, and LFU against the exact same request sequence and compare hit rate and simulated latency saved.
        </p>

        <div className="form-grid" style={{ marginBottom: '0.85rem' }}>
          <div className="field">
            <label htmlFor="cmp-capacity">Cache Capacity</label>
            <input
              id="cmp-capacity"
              type="number"
              min="0"
              max="100000"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="cmp-mode">Input Source</label>
            <select
              id="cmp-mode"
              value={mode}
              onChange={(e) => setMode(e.target.value)}
            >
              <option value="workload">Generated Workload</option>
              <option value="custom">Custom Key Sequence</option>
            </select>
          </div>
        </div>

        {mode === 'workload' ? (
          <div className="form-grid">
            <div className="field">
              <label htmlFor="cmp-type">Workload Type</label>
              <select
                id="cmp-type"
                value={workloadType}
                onChange={(e) => setWorkloadType(e.target.value)}
              >
                <option value="zipfian">Zipfian (Bestsellers)</option>
                <option value="recency">Recency-Biased (Flash Sale)</option>
                <option value="shift">Phase Shift (Set A → Set B)</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="cmp-n">Requests (N)</label>
              <input
                id="cmp-n"
                type="number"
                min="1"
                max="100000"
                value={n}
                onChange={(e) => setN(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="cmp-unique">Unique Products</label>
              <input
                id="cmp-unique"
                type="number"
                min="1"
                max="50000"
                value={uniqueKeys}
                onChange={(e) => setUniqueKeys(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="cmp-seed">Seed</label>
              <input
                id="cmp-seed"
                type="number"
                value={seed}
                onChange={(e) => setSeed(e.target.value)}
              />
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => runCompare('workload')}
                disabled={loading}
              >
                {loading ? 'Comparing...' : 'Run Comparison'}
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="field" style={{ marginBottom: '0.75rem' }}>
              <label htmlFor="cmp-custom">Key Sequence (comma or space separated)</label>
              <textarea
                id="cmp-custom"
                rows={2}
                value={customKeys}
                onChange={(e) => setCustomKeys(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => runCompare('custom')}
              disabled={loading}
            >
              {loading ? 'Comparing...' : 'Run Comparison'}
            </button>
          </div>
        )}
      </section>

      {error && <div className="error-banner">{error}</div>}

      {comparison && (
        <>
          <section className="card">
            <h3>
              Results ({comparison.totalRequests.toLocaleString('en-US')} requests ·{' '}
              {comparison.uniqueKeysInTrace.toLocaleString('en-US')} unique keys · capacity{' '}
              {comparison.capacity})
            </h3>

            <div className="compare-cards" style={{ marginBottom: '1rem' }}>
              {['fifo', 'lru', 'lfu'].map((policy) => {
                const s = comparison.results[policy];
                const isWinner = comparison.winner === policy;
                const reductionPct = s.uncachedLatencyMs
                  ? ((s.timeSavedMs / s.uncachedLatencyMs) * 100).toFixed(1)
                  : '0.0';
                return (
                  <div
                    key={policy}
                    className={`policy-card ${isWinner ? 'is-winner' : ''}`}
                  >
                    <div className="policy-card-header">
                      <strong style={{ fontSize: '1.05rem' }}>{policy.toUpperCase()}</strong>
                      {isWinner && <span className="badge badge-winner">WINNER</span>}
                    </div>
                    <div className="stat-value" style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>
                      {(s.hitRate * 100).toFixed(2)}%
                    </div>
                    <div style={{ fontSize: '0.84rem', color: 'var(--muted)', display: 'grid', gap: '0.2rem' }}>
                      <div>
                        Hits / Misses:{' '}
                        <strong className="mono">
                          {s.hits.toLocaleString('en-US')} / {s.misses.toLocaleString('en-US')}
                        </strong>
                      </div>
                      <div>
                        Evictions:{' '}
                        <strong className="mono">{s.evictions.toLocaleString('en-US')}</strong>
                      </div>
                      <div>
                        Avg Latency: <strong className="mono">{s.avgLatencyMs}ms</strong> (vs 80ms uncached)
                      </div>
                      <div>
                        Latency Saved:{' '}
                        <strong className="mono">
                          {s.timeSavedMs.toLocaleString('en-US')}ms
                        </strong>{' '}
                        ({reductionPct}%)
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="charts-grid">
              <div>
                <h3 style={{ fontSize: '0.95rem' }}>Hit Rate (%)</h3>
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 16, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="policy" />
                      <YAxis domain={[0, 100]} unit="%" />
                      <Tooltip formatter={(val) => `${val}%`} />
                      <Bar dataKey="hitRate" name="Hit Rate" radius={[4, 4, 0, 0]}>
                        {chartData.map((entry) => (
                          <Cell key={entry.policy} fill={POLICY_COLORS[entry.key]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div>
                <h3 style={{ fontSize: '0.95rem' }}>Simulated Latency Saved (ms)</h3>
                <div className="chart-box">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={chartData} margin={{ top: 10, right: 16, left: 10, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="policy" />
                      <YAxis />
                      <Tooltip
                        formatter={(val) => `${Number(val).toLocaleString('en-US')} ms`}
                      />
                      <Bar dataKey="timeSavedMs" name="Latency Saved (ms)" radius={[4, 4, 0, 0]}>
                        {chartData.map((entry) => (
                          <Cell key={entry.policy} fill={POLICY_COLORS[entry.key]} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>

            <div className="why-box" style={{ marginTop: '1rem' }}>
              <strong>Why did this policy win?</strong>{' '}
              {explainComparison(comparison, lastWorkloadLabel)}
            </div>
          </section>
        </>
      )}
    </>
  );
}
