import React, { useEffect, useMemo, useState } from 'react';
import {
  generateWorkloadApi,
  parseKeysInput,
  simulatePolicyApi,
} from '../api.js';

const PRESETS = [
  { label: 'Classic LRU vs LFU (X,Y,X,Z,X,W)', capacity: 2, keys: 'X, Y, X, Z, X, W' },
  { label: 'LFU Retention (A,A,A,B,C,D)', capacity: 2, keys: 'A, A, A, B, C, D' },
  {
    label: 'Product Catalog Sample',
    capacity: 3,
    keys: 'prod_001, prod_002, prod_003, prod_001, prod_004, prod_002, prod_005, prod_001',
  },
];

const ORDER_HINT = {
  fifo: 'Oldest (next to evict) → Newest',
  lru: 'Least Recently Used (next to evict) → Most Recently Used',
  lfu: 'Lowest Freq / LRU (next to evict) → Highest Freq',
};

export default function SimulatorPage() {
  const [policy, setPolicy] = useState('lru');
  const [capacity, setCapacity] = useState(2);
  const [keysText, setKeysText] = useState('X, Y, X, Z, X, W');

  const [workloadType, setWorkloadType] = useState('zipfian');
  const [workloadN, setWorkloadN] = useState(30);
  const [workloadUnique, setWorkloadUnique] = useState(12);
  const [workloadSeed, setWorkloadSeed] = useState(42);

  const [simulation, setSimulation] = useState(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function runSimulation(overridePolicy = policy, overrideCap = capacity, overrideText = keysText) {
    setError('');
    setIsPlaying(false);
    const keys = parseKeysInput(overrideText);
    if (keys.length === 0) {
      setError('Enter or generate at least one product key.');
      return;
    }

    setLoading(true);
    try {
      const data = await simulatePolicyApi({
        policy: overridePolicy,
        capacity: Number(overrideCap),
        keys,
      });
      setSimulation(data);
      setStepIndex(0);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    runSimulation('lru', 2, 'X, Y, X, Z, X, W');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isPlaying || !simulation) return undefined;
    if (stepIndex >= simulation.trace.length - 1) {
      setIsPlaying(false);
      return undefined;
    }
    const timer = setTimeout(() => {
      setStepIndex((prev) => Math.min(simulation.trace.length - 1, prev + 1));
    }, 550);
    return () => clearTimeout(timer);
  }, [isPlaying, stepIndex, simulation]);

  async function handleGenerateWorkload() {
    setError('');
    setLoading(true);
    try {
      const res = await generateWorkloadApi({
        type: workloadType,
        n: Number(workloadN),
        uniqueKeys: Number(workloadUnique),
        seed: Number(workloadSeed),
      });
      const text = res.keys.join(', ');
      setKeysText(text);
      await runSimulation(policy, capacity, text);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const currentStep = simulation?.trace?.[stepIndex] || null;

  const runningStats = useMemo(() => {
    if (!simulation) return null;
    let hits = 0;
    let misses = 0;
    let evictions = 0;
    let latency = 0;
    for (let i = 0; i <= stepIndex; i += 1) {
      const row = simulation.trace[i];
      if (!row) break;
      if (row.hit) hits += 1;
      else misses += 1;
      if (row.evicted) evictions += 1;
      latency += row.latencyMs;
    }
    const total = hits + misses;
    return {
      hits,
      misses,
      evictions,
      hitRate: total ? ((hits / total) * 100).toFixed(1) : '0.0',
      latency,
    };
  }, [simulation, stepIndex]);

  return (
    <>
      <section className="card">
        <h2>Step-by-Step Cache Simulator</h2>
        <p className="subtitle">
          Inspect how FIFO, LRU, and LFU handle every product-page lookup (2ms hit vs 80ms DB query).
        </p>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="sim-policy">Eviction Policy</label>
            <select
              id="sim-policy"
              value={policy}
              onChange={(e) => setPolicy(e.target.value)}
            >
              <option value="fifo">FIFO (Queue)</option>
              <option value="lru">LRU (Doubly Linked List)</option>
              <option value="lfu">LFU (Freq Buckets + LRU Tie-Break)</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="sim-capacity">Cache Capacity</label>
            <input
              id="sim-capacity"
              type="number"
              min="0"
              max="10000"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </div>

          <div className="btn-row">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => runSimulation()}
              disabled={loading}
            >
              {loading ? 'Running...' : 'Run Simulation'}
            </button>
          </div>
        </div>

        <hr className="divider" />

        <div className="field" style={{ marginBottom: '0.75rem' }}>
          <label htmlFor="sim-keys">Key Sequence (comma or space separated)</label>
          <textarea
            id="sim-keys"
            rows={2}
            value={keysText}
            onChange={(e) => setKeysText(e.target.value)}
          />
        </div>

        <div className="btn-row" style={{ marginBottom: '0.85rem' }}>
          <span style={{ fontSize: '0.8rem', color: 'var(--muted)', fontWeight: 600 }}>
            Presets:
          </span>
          {PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              className="btn btn-small"
              onClick={() => {
                setCapacity(preset.capacity);
                setKeysText(preset.keys);
                runSimulation(policy, preset.capacity, preset.keys);
              }}
            >
              {preset.label}
            </button>
          ))}
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="sim-wl-type">Generate Workload</label>
            <select
              id="sim-wl-type"
              value={workloadType}
              onChange={(e) => setWorkloadType(e.target.value)}
            >
              <option value="zipfian">Zipfian (Bestsellers)</option>
              <option value="recency">Recency-Biased (Flash Sale)</option>
              <option value="shift">Phase Shift (Set A → Set B)</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="sim-wl-n">Requests (N)</label>
            <input
              id="sim-wl-n"
              type="number"
              min="1"
              max="500"
              value={workloadN}
              onChange={(e) => setWorkloadN(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sim-wl-unique">Unique Products</label>
            <input
              id="sim-wl-unique"
              type="number"
              min="1"
              max="500"
              value={workloadUnique}
              onChange={(e) => setWorkloadUnique(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sim-wl-seed">Seed</label>
            <input
              id="sim-wl-seed"
              type="number"
              value={workloadSeed}
              onChange={(e) => setWorkloadSeed(e.target.value)}
            />
          </div>
          <div className="btn-row">
            <button
              type="button"
              className="btn"
              onClick={handleGenerateWorkload}
              disabled={loading}
            >
              Generate &amp; Run
            </button>
          </div>
        </div>
      </section>

      {error && <div className="error-banner">{error}</div>}

      {simulation && currentStep && (
        <section className="card">
          <h3>
            Execution Playback — {simulation.policy.toUpperCase()} (Capacity {simulation.capacity})
          </h3>

          <div className="stepper-controls">
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setIsPlaying(false);
                setStepIndex(0);
              }}
              disabled={stepIndex === 0}
            >
              First
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setIsPlaying(false);
                setStepIndex((i) => Math.max(0, i - 1));
              }}
              disabled={stepIndex === 0}
            >
              Prev
            </button>
            <input
              aria-label="Simulation step slider"
              className="stepper-slider"
              type="range"
              min={0}
              max={simulation.trace.length - 1}
              value={stepIndex}
              onChange={(e) => {
                setIsPlaying(false);
                setStepIndex(Number(e.target.value));
              }}
            />
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setIsPlaying(false);
                setStepIndex((i) => Math.min(simulation.trace.length - 1, i + 1));
              }}
              disabled={stepIndex >= simulation.trace.length - 1}
            >
              Next
            </button>
            <button
              type="button"
              className="btn btn-small"
              onClick={() => {
                setIsPlaying(false);
                setStepIndex(simulation.trace.length - 1);
              }}
              disabled={stepIndex >= simulation.trace.length - 1}
            >
              Last
            </button>
            <button
              type="button"
              className="btn btn-small btn-primary"
              onClick={() => {
                if (stepIndex >= simulation.trace.length - 1) {
                  setStepIndex(0);
                }
                setIsPlaying((p) => !p);
              }}
            >
              {isPlaying ? 'Pause' : 'Play'}
            </button>
            <span className="mono" style={{ fontSize: '0.85rem', fontWeight: 700 }}>
              Step {currentStep.step} / {simulation.trace.length}
            </span>
          </div>

          <div className={`step-highlight ${currentStep.hit ? 'is-hit' : 'is-miss'}`}>
            <div>
              <div className="stat-label">Requested Key</div>
              <div className="stat-value">{currentStep.key}</div>
              {currentStep.product && (
                <div style={{ fontSize: '0.8rem', color: 'var(--muted)', marginTop: '0.2rem' }}>
                  {currentStep.product.name} · ₹{currentStep.product.price} · Stock:{' '}
                  {currentStep.product.stock}
                </div>
              )}
            </div>

            <div>
              <div className="stat-label">Outcome &amp; Latency</div>
              <div style={{ marginTop: '0.25rem', display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                <span className={`badge ${currentStep.hit ? 'badge-hit' : 'badge-miss'}`}>
                  {currentStep.hit ? 'CACHE HIT' : 'CACHE MISS'}
                </span>
                <span className="mono" style={{ fontWeight: 700 }}>
                  {currentStep.latencyMs}ms
                </span>
              </div>
            </div>

            <div>
              <div className="stat-label">Evicted Key</div>
              <div style={{ marginTop: '0.25rem' }}>
                {currentStep.evicted ? (
                  <span className="badge badge-evict">EVICTED: {currentStep.evicted}</span>
                ) : (
                  <span className="mono" style={{ color: 'var(--muted)' }}>
                    None
                  </span>
                )}
              </div>
            </div>
          </div>

          <div style={{ marginBottom: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span className="stat-label">Cache State After Step {currentStep.step}</span>
              <span style={{ fontSize: '0.78rem', color: 'var(--muted)' }}>
                {ORDER_HINT[simulation.policy]}
              </span>
            </div>
            <div className="cache-slots">
              {currentStep.cacheState.length === 0 ? (
                <span className="mono" style={{ color: 'var(--muted)', fontSize: '0.85rem' }}>
                  [Empty cache]
                </span>
              ) : (
                currentStep.cacheState.map((slot, idx) => {
                  const rawKey = slot.replace(/\(\d+\)$/, '');
                  const isActive = rawKey === currentStep.key;
                  return (
                    <div
                      key={`${slot}-${idx}`}
                      className={`cache-slot ${isActive ? 'is-active' : ''}`}
                    >
                      <span style={{ color: 'var(--muted)', fontSize: '0.75rem' }}>
                        #{idx + 1}
                      </span>
                      <span>{slot}</span>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="stats-grid" style={{ marginBottom: '1rem' }}>
            <div className="stat-box">
              <div className="stat-label">Running Hits</div>
              <div className="stat-value">
                {runningStats.hits} / {stepIndex + 1}
              </div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Running Hit Rate</div>
              <div className="stat-value">{runningStats.hitRate}%</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Running Evictions</div>
              <div className="stat-value">{runningStats.evictions}</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Full-Run Hit Rate</div>
              <div className="stat-value">{(simulation.stats.hitRate * 100).toFixed(1)}%</div>
            </div>
            <div className="stat-box">
              <div className="stat-label">Full-Run Latency Saved</div>
              <div className="stat-value">
                {simulation.stats.timeSavedMs.toLocaleString('en-US')}ms
              </div>
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Step</th>
                  <th>Key</th>
                  <th>Result</th>
                  <th>Evicted</th>
                  <th>Latency</th>
                  <th>Cache State</th>
                </tr>
              </thead>
              <tbody>
                {simulation.trace.map((row, idx) => (
                  <tr
                    key={row.step}
                    className={`row-clickable ${idx === stepIndex ? 'row-current' : ''}`}
                    onClick={() => {
                      setIsPlaying(false);
                      setStepIndex(idx);
                    }}
                  >
                    <td className="mono">{row.step}</td>
                    <td className="mono">{row.key}</td>
                    <td>
                      <span className={`badge ${row.hit ? 'badge-hit' : 'badge-miss'}`}>
                        {row.hit ? 'HIT' : 'MISS'}
                      </span>
                    </td>
                    <td className="mono">
                      {row.evicted ? (
                        <span className="badge badge-evict">{row.evicted}</span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="mono">{row.latencyMs}ms</td>
                    <td className="mono">[{row.cacheState.join(', ')}]</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </>
  );
}
