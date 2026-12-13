const API_BASE = import.meta.env.VITE_API_BASE || '';

async function request(path, options = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  let payload = null;
  try {
    payload = await res.json();
  } catch {
    payload = null;
  }

  if (!res.ok) {
    const message =
      payload?.error?.message || `Request failed with status ${res.status}`;
    throw new Error(message);
  }

  return payload;
}

export function parseKeysInput(raw) {
  return raw
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

export function simulatePolicyApi({ policy, capacity, keys }) {
  return request('/api/simulate', {
    method: 'POST',
    body: JSON.stringify({ policy, capacity, keys }),
  });
}

export function comparePoliciesApi({ capacity, keys }) {
  return request('/api/compare', {
    method: 'POST',
    body: JSON.stringify({ capacity, keys }),
  });
}

export function generateWorkloadApi({ type, n, uniqueKeys, seed }) {
  return request('/api/workload', {
    method: 'POST',
    body: JSON.stringify({ type, n, uniqueKeys, seed }),
  });
}

export function fetchBenchmarkReportApi() {
  return request('/api/benchmark/report');
}
