import { EVENT_TYPES, WORKFLOW_STATUS } from '@runtime-grid/contracts';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runTransactionBenchmark(runtime, options = {}) {
  const count = Number(options.count || 10);
  const senderId = options.senderId || 'benchmark-kit';
  const merchants = ['Atlas Fuel', 'Northwind Supply', 'River Cart', 'Blue Terminal'];
  const accounts = await runtime.listAccounts();
  if (!accounts.length) throw new Error('No accounts available for benchmark');

  const scenarios = options.scenarios || ['normal', 'delayed_credit', 'low_credit', 'insufficient_funds'];
  const workflowIds = [];
  const startedAt = Date.now();
  const createTimings = [];

  for (let i = 0; i < count; i++) {
    const account = accounts[i % accounts.length];
    const scenario = scenarios[i % scenarios.length];
    const amountCents = scenario === 'insufficient_funds' ? account.balance_cents + 25000 : 1500 + (i * 275);
    const t0 = Date.now();
    const { workflowId } = await runtime.createTransactionWorkflow({
      accountId: account.id,
      amountCents,
      merchant: merchants[i % merchants.length],
      scenario,
      senderId
    });
    createTimings.push(Date.now() - t0);
    workflowIds.push(workflowId);
  }

  const timeoutMs = Number(options.timeoutMs || 30000);
  const pollMs = Number(options.pollMs || 500);
  let complete = false;
  while (!complete && (Date.now() - startedAt) < timeoutMs) {
    const workflows = await Promise.all(workflowIds.map((id) => runtime.getWorkflow(id)));
    complete = workflows.every((w) => w && [WORKFLOW_STATUS.APPROVED, WORKFLOW_STATUS.REJECTED, WORKFLOW_STATUS.NEEDS_REVIEW].includes(w.status));
    if (!complete) await sleep(pollMs);
  }

  const finished = await Promise.all(workflowIds.map((id) => runtime.getWorkflow(id)));
  const statusCounts = finished.reduce((acc, workflow) => {
    const key = workflow?.status || 'missing';
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  const completedAt = Date.now();
  const result = {
    type: 'transaction-benchmark',
    count,
    scenarios,
    workflowIds,
    durationMs: completedAt - startedAt,
    averageCreateMs: createTimings.length ? Math.round(createTimings.reduce((a, b) => a + b, 0) / createTimings.length) : 0,
    minCreateMs: createTimings.length ? Math.min(...createTimings) : 0,
    maxCreateMs: createTimings.length ? Math.max(...createTimings) : 0,
    statusCounts,
    timedOut: !complete
  };

  if (runtime.publishSystemEvent) {
    await runtime.publishSystemEvent(EVENT_TYPES.BENCHMARK_COMPLETED, result);
  }

  return result;
}
