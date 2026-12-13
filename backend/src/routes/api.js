import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Router } from 'express';
import {
  POLICIES,
  simulatePolicy,
  comparePolicies,
  getLatestBenchmark,
} from '../benchmark/simulator.js';
import { generateWorkload, WORKLOAD_TYPES } from '../workload/generator.js';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const BENCHMARK_RESULTS_PATH = path.resolve(currentDir, '../../../benchmark/results.json');

export class ValidationError extends Error {
  /**
   * @param {string} message
   * @param {string} [code='VALIDATION_ERROR']
   * @param {object} [details]
   */
  constructor(message, code = 'VALIDATION_ERROR', details = undefined) {
    super(message);
    this.name = 'ValidationError';
    this.status = 400;
    this.code = code;
    this.details = details;
  }
}

const MAX_CAPACITY = 100_000;
const MAX_KEYS = 100_000;
const MAX_UNIQUE_KEYS = 50_000;

function ensureObjectBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new ValidationError('Request body must be a JSON object', 'INVALID_BODY');
  }
}

function validatePolicy(policy) {
  if (typeof policy !== 'string') {
    throw new ValidationError(
      `Invalid policy. Expected one of: ${POLICIES.join(', ')}`,
      'INVALID_POLICY'
    );
  }
  const normalized = policy.trim().toLowerCase();
  if (!POLICIES.includes(normalized)) {
    throw new ValidationError(
      `Unsupported policy "${policy}". Expected one of: ${POLICIES.join(', ')}`,
      'INVALID_POLICY'
    );
  }
  return normalized;
}

function validateCapacity(capacity) {
  if (!Number.isInteger(capacity) || capacity < 0 || capacity > MAX_CAPACITY) {
    throw new ValidationError(
      `Invalid capacity. Expected an integer between 0 and ${MAX_CAPACITY}`,
      'INVALID_CAPACITY'
    );
  }
  return capacity;
}

function validateKeys(keys) {
  if (!Array.isArray(keys) || keys.length === 0) {
    throw new ValidationError(
      'Invalid keys. Expected a non-empty array of string keys',
      'INVALID_KEYS'
    );
  }
  if (keys.length > MAX_KEYS) {
    throw new ValidationError(
      `Too many keys (${keys.length}). Maximum allowed is ${MAX_KEYS}`,
      'INVALID_KEYS'
    );
  }
  for (let i = 0; i < keys.length; i += 1) {
    if (typeof keys[i] !== 'string' || keys[i].trim().length === 0) {
      throw new ValidationError(
        `Invalid key at index ${i}. All keys must be non-empty strings`,
        'INVALID_KEYS'
      );
    }
  }
  return keys;
}

function validateWorkloadParams(body) {
  ensureObjectBody(body);
  const { type, n, uniqueKeys, seed } = body;

  if (typeof type !== 'string' || !WORKLOAD_TYPES.includes(type.trim().toLowerCase())) {
    throw new ValidationError(
      `Invalid workload type. Expected one of: ${WORKLOAD_TYPES.join(', ')}`,
      'INVALID_WORKLOAD_TYPE'
    );
  }
  if (!Number.isInteger(n) || n < 1 || n > MAX_KEYS) {
    throw new ValidationError(
      `Invalid n. Expected an integer between 1 and ${MAX_KEYS}`,
      'INVALID_N'
    );
  }
  if (!Number.isInteger(uniqueKeys) || uniqueKeys < 1 || uniqueKeys > MAX_UNIQUE_KEYS) {
    throw new ValidationError(
      `Invalid uniqueKeys. Expected an integer between 1 and ${MAX_UNIQUE_KEYS}`,
      'INVALID_UNIQUE_KEYS'
    );
  }

  let normalizedSeed = 42;
  if (seed !== undefined) {
    const validNumber = typeof seed === 'number' && Number.isFinite(seed);
    const validString = typeof seed === 'string' && seed.trim().length > 0;
    if (!validNumber && !validString) {
      throw new ValidationError(
        'Invalid seed. Expected a finite number or non-empty string',
        'INVALID_SEED'
      );
    }
    normalizedSeed = seed;
  }

  return {
    type: type.trim().toLowerCase(),
    n,
    uniqueKeys,
    seed: normalizedSeed,
  };
}

export function createApiRouter() {
  const router = Router();

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  router.post('/simulate', (req, res) => {
    ensureObjectBody(req.body);
    const policy = validatePolicy(req.body.policy);
    const capacity = validateCapacity(req.body.capacity);
    const keys = validateKeys(req.body.keys);

    const result = simulatePolicy({ policy, capacity, keys });
    res.json(result);
  });

  router.post('/compare', (req, res) => {
    ensureObjectBody(req.body);
    const capacity = validateCapacity(req.body.capacity);
    const keys = validateKeys(req.body.keys);

    const result = comparePolicies({ capacity, keys });
    res.json(result);
  });

  router.post('/workload', (req, res) => {
    const params = validateWorkloadParams(req.body);
    const workload = generateWorkload(params);
    res.json(workload);
  });

  router.get('/benchmark', (_req, res) => {
    const benchmark = getLatestBenchmark();
    res.json(benchmark);
  });

  router.get('/benchmark/report', (_req, res, next) => {
    try {
      if (!fs.existsSync(BENCHMARK_RESULTS_PATH)) {
        return res.status(404).json({
          error: {
            code: 'BENCHMARK_NOT_FOUND',
            message: 'Benchmark results.json has not been generated yet. Run npm run benchmark.',
          },
        });
      }
      const raw = fs.readFileSync(BENCHMARK_RESULTS_PATH, 'utf8');
      return res.json(JSON.parse(raw));
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
