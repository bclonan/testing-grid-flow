const DEFAULT_API = process.env.RUNTIME_GRID_API || 'http://localhost:3000';

function parseArgs(argv) {
  const result = {
    api: DEFAULT_API,
    count: 50,
    timeoutMs: 120000,
    pollMs: 1000,
    scenarios: ['normal', 'delayed_credit', 'low_credit', 'insufficient_funds']
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const next = argv[i + 1];
    if (token === '--api' && next) result.api = next;
    if (token === '--count' && next) result.count = Number(next);
    if (token === '--timeout-ms' && next) result.timeoutMs = Number(next);
    if (token === '--poll-ms' && next) result.pollMs = Number(next);
    if (token === '--scenarios' && next) result.scenarios = next.split(',').map((value) => value.trim()).filter(Boolean);
  }

  return result;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, options);
  const text = await response.text();
  let data = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(text || `Request failed with ${response.status}`);
  }
  if (!response.ok) {
    throw new Error(data.error || `Request failed with ${response.status}`);
  }
  return data;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function summarizeMetrics(metrics) {
  return {
    databaseSizeBytes: metrics?.database?.sizeBytes ?? null,
    workflowCount: metrics?.database?.tableCounts?.workflows ?? null,
    eventCount: metrics?.database?.tableCounts?.events ?? null,
    intentCount: metrics?.database?.tableCounts?.intents ?? null,
    artifactCount: metrics?.database?.tableCounts?.artifacts ?? null,
    sessionSubscriptionCount: metrics?.database?.tableCounts?.session_subscriptions ?? null,
    activeStreams: metrics?.streams?.totalConnections ?? 0
  };
}

function diffMetrics(before, after) {
  const diff = {};
  for (const key of Object.keys(after)) {
    const beforeValue = Number(before[key] ?? 0);
    const afterValue = Number(after[key] ?? 0);
    diff[key] = Number.isFinite(beforeValue) && Number.isFinite(afterValue) ? afterValue - beforeValue : null;
  }
  return diff;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));

  console.log(`load-test starting against ${options.api}`);
  console.log(`count=${options.count} timeoutMs=${options.timeoutMs} pollMs=${options.pollMs}`);
  console.log(`scenarios=${options.scenarios.join(',')}`);

  const beforeMetricsRaw = await fetchJson(`${options.api}/api/runtime/metrics`);
  const beforeMetrics = summarizeMetrics(beforeMetricsRaw);

  const started = await fetchJson(`${options.api}/api/benchmarks/transaction`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      count: options.count,
      timeoutMs: options.timeoutMs,
      pollMs: options.pollMs,
      scenarios: options.scenarios,
      senderId: 'load-test-script'
    })
  });

  const benchmarkId = started.benchmarkId;
  const startedAt = Date.now();
  let benchmark = null;

  while ((Date.now() - startedAt) < options.timeoutMs) {
    benchmark = await fetchJson(`${options.api}/api/benchmarks/${benchmarkId}`);
    process.stdout.write(`\rstatus=${benchmark.status} durationMs=${Date.now() - startedAt}`);
    if (benchmark.status === 'completed' || benchmark.status === 'failed') break;
    await sleep(options.pollMs);
  }
  process.stdout.write('\n');

  if (!benchmark) {
    throw new Error('Benchmark did not return any status payload');
  }

  const afterMetricsRaw = await fetchJson(`${options.api}/api/runtime/metrics`);
  const afterMetrics = summarizeMetrics(afterMetricsRaw);
  const deltas = diffMetrics(beforeMetrics, afterMetrics);
  const durationMs = benchmark.result?.durationMs || (Date.now() - startedAt);
  const throughputPerSecond = durationMs > 0 ? Number((options.count / (durationMs / 1000)).toFixed(2)) : null;

  const report = {
    type: 'runtime-grid-load-test',
    api: options.api,
    startedBenchmark: started,
    benchmark,
    throughputPerSecond,
    metricsBefore: beforeMetrics,
    metricsAfter: afterMetrics,
    metricDeltas: deltas,
    corePath: [
      'client -> POST /api/benchmarks/transaction',
      'API -> create benchmark_run workflow',
      'worker -> claim benchmark.transaction_run intent',
      'runtime -> create transaction workflows',
      'runtime -> write heads/intents/events/artifacts',
      'metrics -> expose DB growth and stream pressure via /api/runtime/metrics'
    ]
  };

  console.log(JSON.stringify(report, null, 2));

  if (benchmark.status !== 'completed') {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
