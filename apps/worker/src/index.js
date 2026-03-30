import 'dotenv/config';
import { RuntimeStore, IntentProcessor } from '@runtime-grid/core';

const runtime = new RuntimeStore();
const processor = new IntentProcessor(runtime);
const observerId = 'demo-worker';
const pollMs = Number(process.env.WORKER_POLL_MS || 1000);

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

setInterval(() => {
  tick().catch((error) => console.error('worker tick failed', error));
}, pollMs);

console.log('worker started');
tick().catch(console.error);
