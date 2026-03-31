import { INTENT_TYPES, WORKFLOW_STATUS, WORKFLOW_TYPES } from '@runtime-grid/contracts';
import { hashJson } from './utils.js';
import { SessionKernelRuntime } from './session-kernel.js';

function isoNow() {
  return new Date().toISOString();
}

function buildExecutionContract({ workflowId, intentKey, observerId, observerRole }) {
  return {
    method: 'POST',
    href: `/api/workflows/${workflowId}/intents/${encodeURIComponent(intentKey)}`,
    handler: intentKey,
    observerId,
    observerRole
  };
}

function defaultDelegation() {
  return {
    eligible: true,
    mode: 'background_worker',
    queue: 'intents',
    transport: 'intent_queue'
  };
}

function observerEnvelope({ observerId, observerRole, policy = {}, displayName = null }) {
  return {
    observerId: observerId || `${observerRole || 'observer'}-view`,
    role: observerRole || 'raw',
    displayName: displayName || observerId || `${observerRole || 'observer'} view`,
    policy
  };
}

function transactionTerminal(status) {
  return [WORKFLOW_STATUS.APPROVED, WORKFLOW_STATUS.REJECTED, WORKFLOW_STATUS.COMPLETED, WORKFLOW_STATUS.FAILED].includes(status);
}

function transactionIntentDescriptors({ workflow, observer, projectionVersion, stateHash }) {
  const intents = [
    {
      key: INTENT_TYPES.REVIEW_ADD_NOTE,
      label: 'Add Review Note',
      description: 'Append an operational note without changing the final decision.',
      category: 'review',
      requiredInputs: [
        { key: 'message', label: 'Note', type: 'textarea', required: true }
      ],
      defaults: { message: '' },
      visibilityRules: { observerRole: 'ops', editable: true },
      enabled: !transactionTerminal(workflow.status),
      disableReason: transactionTerminal(workflow.status) ? 'Review notes are locked after the workflow reaches a terminal state.' : null,
      expectedResult: { type: 'note.appended', transitionTarget: workflow.status },
      delegatedExecution: defaultDelegation()
    },
    {
      key: INTENT_TYPES.REVIEW_OVERRIDE_APPROVE,
      label: 'Approve Workflow',
      description: 'Force approval through the canonical runtime transition path.',
      category: 'decision',
      requiredInputs: [
        { key: 'reason', label: 'Reason', type: 'textarea', required: false }
      ],
      defaults: { reason: 'Approved from intent surface' },
      visibilityRules: { observerRole: 'ops', editable: true },
      enabled: !transactionTerminal(workflow.status),
      disableReason: transactionTerminal(workflow.status) ? 'This workflow already reached a terminal decision.' : null,
      expectedResult: { type: 'workflow.status', transitionTarget: WORKFLOW_STATUS.APPROVED },
      delegatedExecution: defaultDelegation()
    },
    {
      key: INTENT_TYPES.REVIEW_OVERRIDE_REJECT,
      label: 'Reject Workflow',
      description: 'Force rejection through the canonical runtime transition path.',
      category: 'decision',
      requiredInputs: [
        { key: 'reason', label: 'Reason', type: 'textarea', required: true }
      ],
      defaults: { reason: '' },
      visibilityRules: { observerRole: 'ops', editable: true },
      enabled: !transactionTerminal(workflow.status),
      disableReason: transactionTerminal(workflow.status) ? 'This workflow already reached a terminal decision.' : null,
      expectedResult: { type: 'workflow.status', transitionTarget: WORKFLOW_STATUS.REJECTED },
      delegatedExecution: defaultDelegation()
    }
  ];

  return intents
    .filter((intent) => intent.visibilityRules.observerRole === observer.role)
    .map((intent) => ({
      ...intent,
      intentKey: intent.key,
      disabled: !intent.enabled,
      projectionVersion,
      stateHash,
      execution: buildExecutionContract({
        workflowId: workflow.id,
        intentKey: intent.key,
        observerId: observer.observerId,
        observerRole: observer.role
      })
    }));
}

function transactionProjection({ workflow, observer }) {
  const context = workflow.context_json || {};
  const notes = Array.isArray(workflow.notes) ? workflow.notes : [];
  const history = Array.isArray(workflow.history) ? workflow.history : [];
  const requestFields = [
    { label: 'Merchant', value: context.merchant || '-' },
    { label: 'Amount', value: `$${(Number(context.amountCents || 0) / 100).toFixed(2)}` },
    { label: 'Scenario', value: context.scenario || '-' },
    { label: 'Customer message', value: context.customerMessage || '-' }
  ];
  const checkFields = [
    { label: 'Balance check', value: context.balanceCheck?.status || 'pending' },
    { label: 'Credit check', value: context.creditCheck?.status || 'pending' },
    { label: 'Approval', value: context.approval?.status || workflow.status },
    { label: 'Decided by', value: context.approval?.decidedBy || '-' }
  ];
  const blocks = observer.role === 'ops'
    ? [
        { type: 'status', key: 'workflow-status', label: 'Workflow Status', value: workflow.status },
        { type: 'fields', key: 'request-fields', label: 'Request', fields: requestFields },
        { type: 'fields', key: 'review-fields', label: 'Review State', fields: checkFields },
        {
          type: 'timeline',
          key: 'notes',
          label: 'Notes',
          entries: notes.map((note) => ({
            actorRole: note.author_id,
            message: note.message,
            createdAt: note.created_at
          }))
        },
        {
          type: 'timeline',
          key: 'history',
          label: 'Workflow History',
          entries: history.slice(0, 10).map((head) => ({
            actorRole: head.committed_by,
            message: `${head.status} -> ${head.summary}`,
            createdAt: head.created_at
          }))
        }
      ]
    : [
        { type: 'status', key: 'workflow-status', label: 'Workflow Status', value: workflow.status },
        { type: 'fields', key: 'request-fields', label: 'Request', fields: requestFields },
        {
          type: 'banner',
          key: 'customer-status',
          tone: 'info',
          label: 'Customer View',
          value: context.customerMessage || 'No customer-facing update yet.'
        }
      ];

  return {
    workflowId: workflow.id,
    workflowType: workflow.type,
    observer,
    summary: {
      title: `${context.merchant || 'Workflow'} approval`,
      status: workflow.status,
      closed: transactionTerminal(workflow.status),
      revision: workflow.current_head_id
    },
    screen: {
      id: observer.role === 'ops' ? 'launch-ops-review' : 'launch-customer-status',
      title: observer.role === 'ops' ? 'Launch Review Surface' : 'Customer Status Surface',
      blocks
    }
  };
}

function transactionDisableReason(intentKey, workflowStatus) {
  if (transactionTerminal(workflowStatus)) {
    return `Intent ${intentKey} is unavailable because the workflow is already ${workflowStatus}.`;
  }
  return `Intent ${intentKey} is not available for the current workflow state.`;
}

export class IntentSurfaceProviderRegistry {
  constructor() {
    this.providers = [];
  }

  register(provider) {
    this.providers.push(provider);
    return this;
  }

  resolve(workflow) {
    return this.providers.find((provider) => provider.supports(workflow)) || null;
  }
}

function createSessionKernelProvider(sessionKernel) {
  return {
    id: 'session-kernel-intent-pack',
    supports(workflow) {
      return workflow.type === WORKFLOW_TYPES.SESSION_KERNEL;
    },
    async resolveObserver({ workflowId, observerId, observerRole, participantId, connectionId, view }) {
      const ctx = await sessionKernel.getObserverContext(workflowId, {
        participantId,
        observerId,
        observerRole,
        connectionId,
        view,
        allowAnonymousRead: true
      });
      return observerEnvelope({
        observerId: ctx.participant.observer_id,
        observerRole: ctx.participant.role,
        displayName: ctx.participant.display_name,
        policy: {
          ...(ctx.participant.policy_json || {}),
          participantId: ctx.participant.id || null,
          observerKind: ctx.participant.observer_kind || (ctx.participant.id ? 'participant' : 'anonymous'),
          connectionId: connectionId || null,
          view: view || null
        }
      });
    },
    async buildCombined({ workflow, observer, includeHistory = false }) {
      const snapshot = await sessionKernel.getObserverSnapshot(workflow.id, {
        participantId: observer.policy?.participantId || null,
        observerId: observer.observerId,
        observerRole: observer.role,
        connectionId: observer.policy?.connectionId || null,
        view: observer.policy?.view || null,
        allowAnonymousRead: true
      });
      return {
        workflowId: workflow.id,
        workflowType: workflow.type,
        resourceKind: 'session',
        feature: 'Deterministic Intent Surface Plugin System',
        observer,
        projectionVersion: snapshot.intentSurface.projectionVersion || workflow.current_head_id,
        stateHash: snapshot.intentSurface.stateHash || hashJson(workflow.context_json || {}),
        generatedAt: snapshot.intentSurface.generatedAt || isoNow(),
        projection: snapshot.projection,
        intentSurface: snapshot.intentSurface,
        history: includeHistory ? snapshot.history : undefined,
        links: {
          self: `/api/workflows/${workflow.id}/affordances?observerId=${encodeURIComponent(observer.observerId)}`,
          projection: `/api/workflows/${workflow.id}/projection?observerId=${encodeURIComponent(observer.observerId)}`,
          intentSurface: `/api/workflows/${workflow.id}/intent-surface?observerId=${encodeURIComponent(observer.observerId)}`,
          executeBase: `/api/workflows/${workflow.id}/intents`
        }
      };
    },
    async executeIntent({ workflow, observer, intentKey, inputs = {}, senderId, idempotencyKey }) {
      const surface = await sessionKernel.resolveIntentSurface(workflow.id, {
        participantId: observer.policy?.participantId || null,
        observerId: observer.observerId,
        observerRole: observer.role,
        connectionId: observer.policy?.connectionId || null,
        view: observer.policy?.view || null,
        allowAnonymousRead: true
      });
      const descriptor = (surface.intents || []).find((intent) => intent.key === intentKey || intent.intentKey === intentKey);
      if (!descriptor) throw new Error(`Intent ${intentKey} is not visible for observer ${observer.observerId}`);
      if (!descriptor.enabled) throw new Error(descriptor.disableReason || `Intent ${intentKey} is disabled`);
      return sessionKernel.queueIntent({
        sessionId: workflow.id,
        participantId: observer.policy?.participantId || null,
        observerId: observer.observerId,
        observerRole: observer.role,
        connectionId: observer.policy?.connectionId || null,
        intentKey,
        inputs,
        senderId: senderId || observer.observerId,
        idempotencyKey
      });
    }
  };
}

function createTransactionApprovalProvider(runtime) {
  return {
    id: 'transaction-approval-launch-pack',
    supports(workflow) {
      return workflow.type === WORKFLOW_TYPES.TRANSACTION_APPROVAL;
    },
    async resolveObserver({ observerId, observerRole = 'ops' }) {
      return observerEnvelope({
        observerId: observerId || `${observerRole}-launch`,
        observerRole,
        displayName: observerRole === 'ops' ? 'Launch Ops Observer' : `${observerRole} observer`
      });
    },
    async buildCombined({ workflow, observer, includeHistory = false }) {
      const projectionVersion = workflow.current_head_id;
      const stateHash = hashJson(workflow.context_json || {});
      const projection = transactionProjection({ workflow, observer });
      const intents = transactionIntentDescriptors({ workflow, observer, projectionVersion, stateHash });
      const intentSurface = {
        workflowId: workflow.id,
        workflowType: workflow.type,
        observer,
        projectionVersion,
        stateHash,
        surfaceHash: hashJson({
          workflowId: workflow.id,
          observer,
          projectionVersion,
          intents: intents.map((intent) => ({
            key: intent.key,
            enabled: intent.enabled,
            disableReason: intent.disableReason
          }))
        }),
        generatedAt: isoNow(),
        intents
      };

      return {
        workflowId: workflow.id,
        workflowType: workflow.type,
        resourceKind: 'workflow',
        feature: 'Deterministic Intent Surface Plugin System',
        observer,
        projectionVersion,
        stateHash,
        generatedAt: intentSurface.generatedAt,
        projection,
        intentSurface,
        history: includeHistory ? { notes: workflow.notes || [], heads: workflow.history || [], schedules: workflow.schedules || [] } : undefined,
        links: {
          self: `/api/workflows/${workflow.id}/affordances?observerId=${encodeURIComponent(observer.observerId)}&observerRole=${encodeURIComponent(observer.role)}`,
          projection: `/api/workflows/${workflow.id}/projection?observerId=${encodeURIComponent(observer.observerId)}&observerRole=${encodeURIComponent(observer.role)}`,
          intentSurface: `/api/workflows/${workflow.id}/intent-surface?observerId=${encodeURIComponent(observer.observerId)}&observerRole=${encodeURIComponent(observer.role)}`,
          executeBase: `/api/workflows/${workflow.id}/intents`
        }
      };
    },
    async executeIntent({ workflow, observer, intentKey, inputs = {}, senderId, idempotencyKey }) {
      const allowed = transactionIntentDescriptors({
        workflow,
        observer,
        projectionVersion: workflow.current_head_id,
        stateHash: hashJson(workflow.context_json || {})
      });
      const descriptor = allowed.find((intent) => intent.key === intentKey || intent.intentKey === intentKey);
      if (!descriptor) throw new Error(`Intent ${intentKey} is not visible for role ${observer.role}`);
      if (!descriptor.enabled) throw new Error(descriptor.disableReason || transactionDisableReason(intentKey, workflow.status));
      const payload = intentKey === INTENT_TYPES.REVIEW_ADD_NOTE
        ? { message: String(inputs.message || '').trim() }
        : { reason: String(inputs.reason || '').trim() };
      if (intentKey === INTENT_TYPES.REVIEW_ADD_NOTE && !payload.message) {
        throw new Error('message is required');
      }
      if (intentKey === INTENT_TYPES.REVIEW_OVERRIDE_REJECT && !payload.reason) {
        throw new Error('reason is required');
      }
      const intentId = await runtime.createIntent({
        workflowId: workflow.id,
        senderId: senderId || observer.observerId,
        type: intentKey,
        payload,
        parentHeadId: workflow.current_head_id,
        idempotencyKey: idempotencyKey || `${intentKey}:${workflow.id}:${workflow.current_head_id}:${observer.observerId}:${hashJson(payload)}`
      });
      return { intentId, intentKey, revision: workflow.current_head_id };
    }
  };
}

export class DeterministicIntentSurfaceRuntime {
  constructor(runtime, { sessionKernel, registry, registerDefaults = true } = {}) {
    this.runtime = runtime;
    this.sessionKernel = sessionKernel || new SessionKernelRuntime(runtime);
    this.registry = registry || new IntentSurfaceProviderRegistry();
    if (registerDefaults) {
      this.registry.register(createSessionKernelProvider(this.sessionKernel));
      this.registry.register(createTransactionApprovalProvider(this.runtime));
    }
  }

  async getProviderForWorkflow(workflowId) {
    const workflow = await this.runtime.getWorkflow(workflowId);
    if (!workflow) throw new Error('Workflow not found');
    const provider = this.registry.resolve(workflow);
    if (!provider) throw new Error(`No deterministic intent surface provider registered for workflow type ${workflow.type}`);
    return { workflow, provider };
  }

  async getProjection({ workflowId, observerId, observerRole }) {
    const combined = await this.getCombined({ workflowId, observerId, observerRole });
    return combined.projection;
  }

  async getIntentSurface({ workflowId, observerId, observerRole }) {
    const combined = await this.getCombined({ workflowId, observerId, observerRole });
    return combined.intentSurface;
  }

  async getCombined({ workflowId, observerId, observerRole, participantId = null, connectionId = null, view = null, includeHistory = false }) {
    const { workflow, provider } = await this.getProviderForWorkflow(workflowId);
    const observer = await provider.resolveObserver({ workflowId, workflow, observerId, observerRole, participantId, connectionId, view });
    return provider.buildCombined({ workflow, observer, includeHistory });
  }

  async executeIntent({ workflowId, observerId, observerRole, participantId = null, connectionId = null, view = null, intentKey, inputs = {}, senderId, idempotencyKey }) {
    const { workflow, provider } = await this.getProviderForWorkflow(workflowId);
    const observer = await provider.resolveObserver({ workflowId, workflow, observerId, observerRole, participantId, connectionId, view });
    return provider.executeIntent({ workflow, observer, intentKey, inputs, senderId, idempotencyKey });
  }
}
