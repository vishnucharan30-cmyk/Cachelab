export const WORKLOAD_TYPES = ['zipfian', 'recency', 'shift'];

/**
 * Normalizes a numeric or string seed into an unsigned 32-bit integer.
 * @param {number|string} [seed=42]
 * @returns {number}
 */
export function normalizeSeed(seed = 42) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed) >>> 0;
  }
  const str = String(seed);
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * Mulberry32 deterministic PRNG returning floats in [0, 1).
 * @param {number} seedInt
 * @returns {() => number}
 */
function createRng(seedInt) {
  let state = seedInt >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Formats a zero-based item index into a product key like "prod_001".
 * @param {number} index
 * @param {number} uniqueKeys
 * @returns {string}
 */
function formatProductKey(index, uniqueKeys) {
  const width = Math.max(3, String(uniqueKeys).length);
  return `prod_${String(index + 1).padStart(width, '0')}`;
}

/**
 * Generates a Zipfian-skewed key sequence (popular bestseller items dominate).
 */
function generateZipfian(n, uniqueKeys, rng, exponent = 1.1) {
  const cdf = new Float64Array(uniqueKeys);
  let sum = 0;
  for (let i = 0; i < uniqueKeys; i += 1) {
    sum += 1 / Math.pow(i + 1, exponent);
    cdf[i] = sum;
  }
  for (let i = 0; i < uniqueKeys; i += 1) {
    cdf[i] /= sum;
  }

  const keys = new Array(n);
  for (let i = 0; i < n; i += 1) {
    const r = rng();
    let lo = 0;
    let hi = uniqueKeys - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (cdf[mid] >= r) {
        hi = mid;
      } else {
        lo = mid + 1;
      }
    }
    keys[i] = formatProductKey(lo, uniqueKeys);
  }
  return keys;
}

/**
 * Generates a recency-heavy sequence with a sliding active working set.
 */
function generateRecency(n, uniqueKeys, rng) {
  const windowSize = Math.min(uniqueKeys, Math.max(2, Math.ceil(uniqueKeys * 0.12)));
  const recent = [];
  for (let i = 0; i < windowSize; i += 1) {
    recent.push(i);
  }

  let cursor = windowSize % uniqueKeys;
  const keys = new Array(n);

  for (let i = 0; i < n; i += 1) {
    let chosenIdx;
    if (rng() < 0.85 || uniqueKeys === 1) {
      // Bias toward the tail (most recently used items in the window)
      const bias = Math.pow(rng(), 0.55);
      const pos = Math.min(recent.length - 1, Math.floor(bias * recent.length));
      chosenIdx = recent[pos];
      // Promote to most recent position in the active window
      recent.splice(pos, 1);
      recent.push(chosenIdx);
    } else {
      chosenIdx = cursor;
      cursor = (cursor + 1) % uniqueKeys;
      if (!recent.includes(chosenIdx)) {
        recent.shift();
        recent.push(chosenIdx);
      }
    }
    keys[i] = formatProductKey(chosenIdx, uniqueKeys);
  }

  return keys;
}

/**
 * Generates a phase-shift sequence where hot products change abruptly halfway through.
 */
function generateShift(n, uniqueKeys, rng) {
  if (uniqueKeys === 1) {
    return Array.from({ length: n }, () => formatProductKey(0, uniqueKeys));
  }

  const hotSize = Math.max(1, Math.min(Math.floor(uniqueKeys / 2), Math.ceil(uniqueKeys * 0.15)));
  const midpoint = Math.floor(n / 2);
  const keys = new Array(n);

  for (let i = 0; i < n; i += 1) {
    const inFirstPhase = i < midpoint;
    let idx;
    if (rng() < 0.9) {
      const base = inFirstPhase ? 0 : hotSize;
      idx = (base + Math.floor(rng() * hotSize)) % uniqueKeys;
    } else {
      idx = Math.floor(rng() * uniqueKeys);
    }
    keys[i] = formatProductKey(idx, uniqueKeys);
  }

  return keys;
}

/**
 * Generates a deterministic synthetic e-commerce workload key sequence.
 * @param {{ type: 'zipfian'|'recency'|'shift', n: number, uniqueKeys: number, seed?: number|string, exponent?: number }} options
 * @returns {{ type: string, n: number, uniqueKeys: number, seed: number|string, keys: string[] }}
 */
export function generateWorkload({ type, n, uniqueKeys, seed = 42, exponent = 1.1 }) {
  const normalizedType = String(type).toLowerCase();
  if (!WORKLOAD_TYPES.includes(normalizedType)) {
    throw new RangeError(`Unsupported workload type: ${type}`);
  }

  const rng = createRng(normalizeSeed(seed));
  let keys;

  if (normalizedType === 'zipfian') {
    keys = generateZipfian(n, uniqueKeys, rng, exponent);
  } else if (normalizedType === 'recency') {
    keys = generateRecency(n, uniqueKeys, rng);
  } else {
    keys = generateShift(n, uniqueKeys, rng);
  }

  return {
    type: normalizedType,
    n,
    uniqueKeys,
    seed,
    keys,
  };
}
