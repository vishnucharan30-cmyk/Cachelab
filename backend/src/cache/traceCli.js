import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';
import { runTrace } from './index.js';

/**
 * Parses a comma- or whitespace-separated key sequence string into an array of keys.
 * @param {string} raw
 * @returns {string[]}
 */
export function parseKeySequence(raw) {
  return raw
    .split(/[\s,]+/)
    .map((token) => token.trim())
    .filter(Boolean);
}

/**
 * Formats a policy trace result into a human-readable table.
 * @param {ReturnType<typeof runTrace>} result
 * @returns {string}
 */
export function formatTrace(result) {
  const { policy, capacity, trace, stats } = result;
  const lines = [];
  lines.push(`=== ${policy} (capacity=${capacity}) ===`);
  lines.push('Step | Key   | Result | Evicted | Cache State');
  lines.push('-----+-------+--------+---------+------------------------');

  for (const row of trace) {
    const stepStr = String(row.step).padEnd(4);
    const keyStr = String(row.key).padEnd(5);
    const resStr = (row.hit ? 'HIT' : 'MISS').padEnd(6);
    const evStr = (row.evicted ?? '-').padEnd(7);
    const stateStr = `[${row.cacheState.join(', ')}]`;
    lines.push(`${stepStr} | ${keyStr} | ${resStr} | ${evStr} | ${stateStr}`);
  }

  const hitPct = (stats.hitRate * 100).toFixed(1);
  lines.push(
    `Summary: hits=${stats.hits}, misses=${stats.misses}, evictions=${stats.evictions}, hitRate=${hitPct}%`
  );
  return lines.join('\n');
}

/**
 * Reads prompts from stdin reliably in both interactive TTY and piped modes.
 * @param {string[]} prompts
 * @returns {Promise<string[]>}
 */
async function readAnswers(prompts) {
  const rl = readline.createInterface({ input, output });
  const pendingLines = [];
  let waitingResolve = null;
  let closed = false;

  rl.on('line', (line) => {
    if (waitingResolve) {
      const resolve = waitingResolve;
      waitingResolve = null;
      resolve(line);
    } else {
      pendingLines.push(line);
    }
  });

  rl.on('close', () => {
    closed = true;
    if (waitingResolve) {
      const resolve = waitingResolve;
      waitingResolve = null;
      resolve('');
    }
  });

  const nextLine = (promptText) => {
    output.write(promptText);
    if (pendingLines.length > 0) {
      return Promise.resolve(pendingLines.shift());
    }
    if (closed) {
      return Promise.resolve('');
    }
    return new Promise((resolve) => {
      waitingResolve = resolve;
    });
  };

  try {
    const answers = [];
    for (const promptText of prompts) {
      answers.push(await nextLine(promptText));
    }
    return answers;
  } finally {
    rl.close();
  }
}

async function main() {
  let capacityArg = process.argv[2];
  let sequenceArg = process.argv.slice(3).join(' ');

  const prompts = [];
  if (capacityArg === undefined) {
    prompts.push('Enter cache capacity (non-negative integer): ');
  }
  if (!sequenceArg) {
    prompts.push('Enter key sequence (e.g. A,B,A,C or X Y X Z X W): ');
  }

  if (prompts.length > 0) {
    const answers = await readAnswers(prompts);
    let idx = 0;
    if (capacityArg === undefined) {
      capacityArg = answers[idx++];
    }
    if (!sequenceArg) {
      sequenceArg = answers[idx++];
    }
  }

  const capacity = Number(capacityArg.trim());
  if (!Number.isInteger(capacity) || capacity < 0) {
    console.error(`Invalid capacity "${capacityArg}". Expected a non-negative integer.`);
    process.exitCode = 1;
    return;
  }

  const keys = parseKeySequence(sequenceArg);
  if (keys.length === 0) {
    console.error('Key sequence cannot be empty.');
    process.exitCode = 1;
    return;
  }

  console.log(`\nTracing sequence [${keys.join(', ')}] with capacity ${capacity}:\n`);
  for (const policy of ['fifo', 'lru', 'lfu']) {
    const result = runTrace(policy, capacity, keys);
    console.log(formatTrace(result));
    console.log('');
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main();
}
