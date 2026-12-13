import React, { useEffect, useMemo, useState } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { fetchBenchmarkReportApi } from '../api.js';

const WORKLOAD_EXPLANATIONS = {
  recency:
    'LRU wins because flash-sale demand shifts across a sliding window of recently viewed products. LRU keeps active products in cache and promptly evicts items from older windows, whereas LFU leaves high-frequency items from earlier windows pinned in cache.',
  zipfian:
    'LFU wins because Zipfian (s = 1.1) bestseller traffic is stationary: a small head of top products accounts for most views. Frequency tracking keeps those viral products cached even when bursts of long-tail product lookups pass through.',
  shift:
    'LRU wins because the abrupt shift from Set A to Set B exposes LFU cache pollution. Set A accumulated high access counts during the first 50,000 requests, so LFU refuses to evict stale Set A keys while Set B keys start at freq = 1 and thrash.',
};

export default function BenchmarkPage() {
  const [report, setReport] = useState(null);
  const [filterWorkload, setFilterWorkload] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function loadReport() {
    setLoading(true);
    setError('');
    try {
      const data = await fetchBenchmarkReportApi();
      setReport(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReport();
  }, []);

  const lineSeriesByWorkload = useMemo(() => {
    if (!report) return {};
    const grouped = {};

    for (const summary of report.workloadSummaries) {
      const points = report.config.capacities.map((cap) => {
        const point = { capacity: cap };
        for (const policy of ['fifo', 'lru', 'lfu']) {
          const match = report.matrix.find(
            (r) =>
              r.workload === summary.workload &&
              r.capacity === cap &&
              r.policy === policy
          );
          point[policy] = match ? match.hitRate : 0;
        }
        return point;
      });
      grouped[summary.workload] = points;
    }

    return grouped;
  }, [report]);

  const filteredMatrix = useMemo(() => {
    if (!report) return [];
    if (filterWorkload === 'all') return report.matrix;
    return report.matrix.filter((row) => row.workload === filterWorkload);
  }, [report, filterWorkload]);

  if (loading) {
    return (
      <section className="card">
        <p>Loading benchmark results from /benchmark/results.json...</p>
      </section>
    );
  }

  if (error) {
    return (
      <section className="card">
        <div className="error-banner" style={{ marginBottom: '0.75rem' }}>
          {error}
        </div>
        <button type="button" className="btn" onClick={loadReport}>
          Retry
        </button>
      </section>
    );
  }

  return (
    <>
      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h2>Benchmark Report (results.json)</h2>
            <p className="subtitle" style={{ marginBottom: 0 }}>
              N = {report.config.n.toLocaleString('en-US')} requests ·{' '}
              {report.config.uniqueKeys.toLocaleString('en-US')} unique products · seed{' '}
              <span className="mono">{report.config.seed}</span> · 2ms hit / 80ms miss
            </p>
          </div>
          <button type="button" className="btn btn-small" onClick={loadReport}>
            Refresh Data
          </button>
        </div>

        <hr className="divider" />

        <div className="compare-cards">
          {report.workloadSummaries.map((s) => (
            <div key={s.workload} className="policy-card is-winner">
              <div className="policy-card-header">
                <strong>{s.label}</strong>
                <span className="badge badge-winner">{s.winner.toUpperCase()} WINS</span>
              </div>
              <div className="stat-value" style={{ fontSize: '1.35rem', marginBottom: '0.35rem' }}>
                {s.winnerAvgHitRate.toFixed(2)}% avg hit rate
              </div>
              <div style={{ fontSize: '0.84rem', color: 'var(--muted)' }}>
                +{s.marginPctPoints.toFixed(2)} pp ahead of {s.runnerUp.toUpperCase()} (
                {s.runnerUpAvgHitRate.toFixed(2)}%)
              </div>
              <div className="mono" style={{ fontSize: '0.8rem', marginTop: '0.4rem' }}>
                FIFO {s.avgHitRates.fifo.toFixed(2)}% · LRU {s.avgHitRates.lru.toFixed(2)}% · LFU{' '}
                {s.avgHitRates.lfu.toFixed(2)}%
              </div>
            </div>
          ))}
        </div>
      </section>

      {report.workloadSummaries.map((summary) => (
        <section key={summary.workload} className="card">
          <h3>
            Hit Rate vs. Capacity — {summary.label}
          </h3>
          <div className="chart-box">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart
                data={lineSeriesByWorkload[summary.workload] || []}
                margin={{ top: 10, right: 24, left: 0, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis dataKey="capacity" />
                <YAxis domain={[0, 100]} unit="%" />
                <Tooltip formatter={(val) => `${val}%`} />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="fifo"
                  name="FIFO"
                  stroke="#64748b"
                  strokeWidth={2}
                  dot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="lru"
                  name="LRU"
                  stroke="#2563eb"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
                <Line
                  type="monotone"
                  dataKey="lfu"
                  name="LFU"
                  stroke="#16a34a"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="why-box" style={{ marginTop: '0.85rem' }}>
            <strong>Why did {summary.winner.toUpperCase()} win?</strong>{' '}
            {WORKLOAD_EXPLANATIONS[summary.workload]}
          </div>
        </section>
      ))}

      <section className="card">
        <h3>Data-Structure Efficiency: O(1) vs Naive</h3>
        <p className="subtitle">
          {report.dataStructureBenchmark.headline.lruMessage} ·{' '}
          {report.dataStructureBenchmark.headline.lfuMessage}
        </p>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Capacity</th>
                <th>O(1) LRU (ms)</th>
                <th>Naive LRU (ms)</th>
                <th>LRU Speedup</th>
                <th>O(1) LFU (ms)</th>
                <th>Naive LFU (ms)</th>
                <th>LFU Speedup</th>
              </tr>
            </thead>
            <tbody>
              {report.dataStructureBenchmark.comparisons.map((row) => (
                <tr key={row.capacity}>
                  <td className="mono">{row.capacity}</td>
                  <td className="mono">{row.lru.o1RuntimeMs.toFixed(2)}</td>
                  <td className="mono">{row.lru.naiveRuntimeMs.toFixed(2)}</td>
                  <td className="mono">
                    <span className="badge badge-hit">{row.lru.speedupFactor}x</span>
                  </td>
                  <td className="mono">{row.lfu.o1RuntimeMs.toFixed(2)}</td>
                  <td className="mono">{row.lfu.naiveRuntimeMs.toFixed(2)}</td>
                  <td className="mono">
                    <span className="badge badge-hit">{row.lfu.speedupFactor}x</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
          <h3 style={{ margin: 0 }}>Full Benchmark Table ({filteredMatrix.length} runs)</h3>
          <div className="btn-row">
            {['all', 'recency', 'zipfian', 'shift'].map((wl) => (
              <button
                key={wl}
                type="button"
                className={`btn btn-small ${filterWorkload === wl ? 'btn-primary' : ''}`}
                onClick={() => setFilterWorkload(wl)}
              >
                {wl === 'all' ? 'All Workloads' : wl}
              </button>
            ))}
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Workload</th>
                <th>Capacity</th>
                <th>Policy</th>
                <th>Hit Rate</th>
                <th>Evictions</th>
                <th>Runtime (ms)</th>
                <th>Throughput (ops/s)</th>
                <th>Simulated Latency (ms)</th>
              </tr>
            </thead>
            <tbody>
              {filteredMatrix.map((row) => (
                <tr key={`${row.workload}-${row.capacity}-${row.policy}`}>
                  <td>{row.workload}</td>
                  <td className="mono">{row.capacity}</td>
                  <td className="mono" style={{ fontWeight: 700 }}>
                    {row.policy.toUpperCase()}
                  </td>
                  <td className="mono">{row.hitRate.toFixed(2)}%</td>
                  <td className="mono">{row.evictions.toLocaleString('en-US')}</td>
                  <td className="mono">{row.runtimeMs.toFixed(2)}</td>
                  <td className="mono">{row.throughputOpsPerSec.toLocaleString('en-US')}</td>
                  <td className="mono">{row.simulatedLatencyMs.toLocaleString('en-US')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
