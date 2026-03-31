import { createRuntimeGridConnector } from '../../packages/connectors/src/index.js';

function jsonResponse(data, ok = true) {
  return {
    ok,
    headers: {
      get(name) {
        return name.toLowerCase() === 'content-type' ? 'application/json' : null;
      }
    },
    async json() {
      return data;
    },
    async text() {
      return JSON.stringify(data);
    }
  };
}

describe('RuntimeGridConnector machine helpers', () => {
  test('submits and observes machine runs through the clean machine-facing API surface', async () => {
    const calls = [];
    const fetchImpl = async (url, options = {}) => {
      calls.push({ url, options });
      if (url.endsWith('/api/machines/runs')) {
        return jsonResponse({ workflowId: 'wf-machine-1', machineRunKey: 'machine.run:test', reused: false });
      }
      if (url.includes('/api/machines/runs/wf-machine-1/observe')) {
        return jsonResponse({ resourceKind: 'machine_run', projection: { workflowId: 'wf-machine-1' } });
      }
      if (url.includes('/api/machines/runs/wf-machine-1/affordances')) {
        return jsonResponse({ workflowId: 'wf-machine-1', intentSurface: { intents: [] } });
      }
      if (url.includes('/api/machines/runs/wf-machine-1/intents/session.submit')) {
        return jsonResponse({ intentId: 'intent-123' });
      }
      throw new Error(`Unexpected URL ${url}`);
    };

    const client = createRuntimeGridConnector({ baseUrl: 'http://localhost:3000', fetchImpl });

    const started = await client.startMachineRun({
      machineId: 'test-machine',
      templateId: 'api-health-call-to-output',
      idempotencyKey: 'machine-demo:1'
    });
    const observed = await client.observeMachineRun('wf-machine-1', { observerId: 'ops-panel', observerRole: 'machine' });
    const affordances = await client.getMachineAffordances('wf-machine-1', { observerId: 'ops-panel' });
    const executed = await client.executeMachineIntent('wf-machine-1', 'session.submit', { machineId: 'test-machine', inputs: { note: 'go' } });

    expect(started.workflowId).toBe('wf-machine-1');
    expect(observed.resourceKind).toBe('machine_run');
    expect(affordances.intentSurface.intents).toEqual([]);
    expect(executed.intentId).toBe('intent-123');
    expect(calls[0].url).toBe('http://localhost:3000/api/machines/runs');
    expect(JSON.parse(calls[0].options.body)).toMatchObject({
      machineId: 'test-machine',
      templateId: 'api-health-call-to-output',
      idempotencyKey: 'machine-demo:1'
    });
    expect(calls[1].url).toContain('/api/machines/runs/wf-machine-1/observe?observerId=ops-panel&observerRole=machine');
    expect(calls[2].url).toContain('/api/machines/runs/wf-machine-1/affordances?observerId=ops-panel');
    expect(calls[3].url).toContain('/api/machines/runs/wf-machine-1/intents/session.submit');
  });
});
