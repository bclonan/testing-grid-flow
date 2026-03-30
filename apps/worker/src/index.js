import 'dotenv/config';
import { RuntimeStore, IntentProcessor, SessionKernelRuntime, getPool } from '@runtime-grid/core';

const runtime = new RuntimeStore();
const processor = new IntentProcessor(runtime);
const sessionKernel = new SessionKernelRuntime(runtime);
const observerId = 'demo-worker';
const pollMs = Number(process.env.WORKER_POLL_MS || 1000);
const startupRetryMs = Number(process.env.WORKER_STARTUP_RETRY_MS || 2000);
const startupTimeoutMs = Number(process.env.WORKER_STARTUP_TIMEOUT_MS || 60000);
let tickInFlight = false;

async function waitForDatabase() {
  const startedAt = Date.now();
  while (Date.now() - startedAt < startupTimeoutMs) {
    try {
      await getPool().query('SELECT 1');
      return;
    } catch (error) {
      console.log(`worker waiting for database: ${error.code || error.message}`);
      await new Promise((resolve) => setTimeout(resolve, startupRetryMs));
    }
  }
  throw new Error(`database not ready after ${startupTimeoutMs}ms`);
}

async function tick() {
  const dueSchedules = await runtime.findDueSchedules();
  for (const schedule of dueSchedules) {
    try {
      await runtime.materializeSchedule(schedule);
      console.log('materialized schedule', schedule.id);
    } catch (error) {
      console.error('schedule error', schedule.id, error.message);
    }
  }

  const intents = await runtime.listClaimableIntents();
  for (const intent of intents) {
    const claim = await runtime.claimIntent(intent.id, observerId);
    if (!claim) continue;
    try {
      await processor.processIntent(claim.intent);
      await runtime.markIntent(intent.id, 'done');
      await runtime.releaseClaim(claim.claimId, 'released');
      console.log('processed', intent.type, intent.workflow_id);
    } catch (error) {
      console.error('intent error', intent.id, error.message);
      await runtime.markIntent(intent.id, 'failed');
      await runtime.releaseClaim(claim.claimId, 'expired');
    }
  }
}

async function start() {
  console.log('worker starting');
  await waitForDatabase();
  await sessionKernel.ensureSchema();
  console.log('worker connected to database');
  setInterval(() => {
    if (tickInFlight) return;
    tickInFlight = true;
    tick()
      .catch((error) => console.error('worker tick failed', error))
      .finally(() => {
        tickInFlight = false;
      });
  }, pollMs);
  tickInFlight = true;
  await tick().finally(() => {
    tickInFlight = false;
  });
}

start().catch((error) => {
  console.error('worker failed to start', error);
  process.exitCode = 1;
});
