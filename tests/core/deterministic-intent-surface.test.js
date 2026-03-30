import { DeterministicIntentSurfaceRuntime, IntentSurfaceProviderRegistry } from '../../packages/core/src/intent-surface.js';
import { INTENT_TYPES, WORKFLOW_STATUS, WORKFLOW_TYPES } from '../../packages/contracts/src/index.js';

function buildWorkflow(overrides = {}) {
  return {
    id: 'wf-123',
    type: WORKFLOW_TYPES.TRANSACTION_APPROVAL,
    status: WORKFLOW_STATUS.NEEDS_REVIEW,
    current_head_id: 'head-001',
    context_json: {
      merchant: 'Acme',
      amountCents: 12345,
      scenario: 'low_credit',
      customerMessage: 'Waiting on operations review.',
      balanceCheck: { status: 'passed' },
      creditCheck: { status: 'manual_review' },
      approval: { status: 'needs_review' }
    },
    notes: [],
    history: [],
    ...overrides
  };
}

describe('DeterministicIntentSurfaceRuntime', () => {
  test('returns observer-relative projections and intent surfaces for the same workflow', async () => {
    const workflow = buildWorkflow();
    const runtime = new DeterministicIntentSurfaceRuntime(
      {
        async getWorkflow() {
          return workflow;
        }
      },
      { sessionKernel: {} }
    );

    const ops = await runtime.getCombined({
      workflowId: workflow.id,
      observerId: 'ops-1',
      observerRole: 'ops'
    });
    const customer = await runtime.getCombined({
      workflowId: workflow.id,
      observerId: 'customer-1',
      observerRole: 'customer'
    });

    expect(ops.projection.screen.id).toBe('launch-ops-review');
    expect(customer.projection.screen.id).toBe('launch-customer-status');
    expect(ops.intentSurface.intents.map((intent) => intent.intentKey)).toEqual(
      expect.arrayContaining([
        INTENT_TYPES.REVIEW_ADD_NOTE,
        INTENT_TYPES.REVIEW_OVERRIDE_APPROVE,
        INTENT_TYPES.REVIEW_OVERRIDE_REJECT
      ])
    );
    expect(customer.intentSurface.intents).toEqual([]);
    expect(ops.intentSurface.surfaceHash).not.toBe(customer.intentSurface.surfaceHash);
  });

  test('executes visible intents through the canonical runtime transition path', async () => {
    const workflow = buildWorkflow();
    const calls = [];
    const runtime = new DeterministicIntentSurfaceRuntime(
      {
        async getWorkflow() {
          return workflow;
        },
        async createIntent(payload) {
          calls.push(payload);
          return 'intent-123';
        }
      },
      { sessionKernel: {} }
    );

    const result = await runtime.executeIntent({
      workflowId: workflow.id,
      observerId: 'ops-1',
      observerRole: 'ops',
      intentKey: INTENT_TYPES.REVIEW_OVERRIDE_APPROVE,
      inputs: { reason: 'Budget confirmed' },
      senderId: 'launch-dashboard'
    });

    expect(result.intentId).toBe('intent-123');
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({
      workflowId: workflow.id,
      senderId: 'launch-dashboard',
      type: INTENT_TYPES.REVIEW_OVERRIDE_APPROVE,
      payload: { reason: 'Budget confirmed' },
      parentHeadId: workflow.current_head_id
    });
    expect(typeof calls[0].idempotencyKey).toBe('string');
    expect(calls[0].idempotencyKey).toContain(`${INTENT_TYPES.REVIEW_OVERRIDE_APPROVE}:${workflow.id}:${workflow.current_head_id}:ops-1:`);
  });

  test('supports custom intent-surface providers without rewriting the core runtime', async () => {
    const registry = new IntentSurfaceProviderRegistry();
    registry.register({
      id: 'custom-pack',
      supports(workflow) {
        return workflow.type === 'custom_workflow';
      },
      async resolveObserver({ observerId, observerRole }) {
        return {
          observerId: observerId || 'custom-1',
          role: observerRole || 'builder',
          displayName: 'Custom Builder',
          policy: { editable: true }
        };
      },
      async buildCombined({ workflow, observer }) {
        return {
          workflowId: workflow.id,
          workflowType: workflow.type,
          observer,
          projectionVersion: workflow.current_head_id,
          stateHash: 'custom-state',
          generatedAt: '2026-03-30T00:00:00.000Z',
          projection: {
            workflowId: workflow.id,
            summary: { title: 'Custom flow', status: workflow.status },
            screen: { id: 'custom-screen', title: 'Custom', blocks: [] }
          },
          intentSurface: {
            workflowId: workflow.id,
            observer,
            projectionVersion: workflow.current_head_id,
            stateHash: 'custom-state',
            surfaceHash: 'custom-surface',
            generatedAt: '2026-03-30T00:00:00.000Z',
            intents: [
              {
                key: 'custom.do_thing',
                intentKey: 'custom.do_thing',
                label: 'Do thing',
                enabled: true
              }
            ]
          }
        };
      },
      async executeIntent() {
        return { intentId: 'custom-intent-1' };
      }
    });

    const runtime = new DeterministicIntentSurfaceRuntime(
      {
        async getWorkflow() {
          return {
            id: 'wf-custom',
            type: 'custom_workflow',
            status: 'pending',
            current_head_id: 'head-custom',
            context_json: {}
          };
        }
      },
      {
        sessionKernel: {},
        registry,
        registerDefaults: false
      }
    );

    const combined = await runtime.getCombined({
      workflowId: 'wf-custom',
      observerId: 'builder-1',
      observerRole: 'builder'
    });

    expect(combined.projection.screen.id).toBe('custom-screen');
    expect(combined.intentSurface.intents[0].intentKey).toBe('custom.do_thing');
  });
});
