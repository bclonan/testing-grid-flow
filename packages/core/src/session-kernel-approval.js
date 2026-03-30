import { INTENT_TYPES, WORKFLOW_STATUS } from '@runtime-grid/contracts';

function isoNow() {
  return new Date().toISOString();
}

function pushConversation(context, entry) {
  const conversation = Array.isArray(context.domain?.conversation) ? context.domain.conversation.slice() : [];
  conversation.push(entry);
  context.domain.conversation = conversation;
}

function buildTimelineEntry(type, actorId, summary, contextUsed = []) {
  return {
    type,
    actorId,
    summary,
    contextUsed,
    createdAt: isoNow()
  };
}

export function buildInitialApprovalSessionContext({ name, createdBy, metadata = {}, request = {}, policy = {} }) {
  const submittedAt = isoNow();
  return {
    kernel: {
      sessionType: 'approval_session',
      title: name || 'Scoped Approval Session',
      status: 'submitted',
      closed: false,
      createdBy,
      createdAt: submittedAt,
      closedAt: null
    },
    metadata: {
      ...metadata,
      scenario: 'approval_session'
    },
    policy: {
      visibilityMode: 'least_exposure',
      allowCustomerClose: false,
      ...policy
    },
    tunnel: {
      contextRefs: {},
      artifactRefs: [],
      machineRefs: {
        phase: 'submitted',
        currentScreen: 'customer-request',
        lastActorRole: 'customer'
      },
      stepOutputs: {
        initialRequest: {
          customerName: request.customerName || 'Customer',
          merchant: request.merchant || 'Unknown merchant',
          amountCents: Number(request.amountCents || 0),
          requestText: request.requestText || '',
          submittedAt
        }
      },
      carry: {
        requestedInfo: null,
        providedInfo: null,
        decision: null
      },
      recentActions: [
        {
          key: 'session.created',
          actorId: createdBy,
          summary: 'Session created',
          createdAt: submittedAt
        }
      ]
    },
    screens: {
      customer: 'customer-request',
      ops: 'ops-review'
    },
    domain: {
      request: {
        customerName: request.customerName || 'Customer',
        merchant: request.merchant || 'Unknown merchant',
        amountCents: Number(request.amountCents || 0),
        requestText: request.requestText || '',
        submittedAt
      },
      review: {
        status: 'submitted',
        requestedInfo: null,
        customerResponse: null,
        decision: null,
        internalNote: '',
        decidedAt: null
      },
      conversation: [
        {
          actorRole: 'customer',
          actorId: createdBy,
          message: request.requestText || 'Request submitted',
          visibility: 'shared',
          createdAt: submittedAt
        }
      ],
      timeline: [
        buildTimelineEntry('session.created', createdBy, 'Customer submitted request', ['domain.request'])
      ]
    }
  };
}

function approvalStatusToWorkflowStatus(sessionStatus, closed) {
  if (sessionStatus === 'approved') return WORKFLOW_STATUS.APPROVED;
  if (sessionStatus === 'rejected') return WORKFLOW_STATUS.REJECTED;
  if (closed) return WORKFLOW_STATUS.COMPLETED;
  return WORKFLOW_STATUS.PROCESSING;
}

function normalizeRecentActions(context, action) {
  const recent = Array.isArray(context.tunnel?.recentActions) ? context.tunnel.recentActions.slice() : [];
  recent.push({ ...action, createdAt: action.createdAt || isoNow() });
  context.tunnel.recentActions = recent.slice(-20);
}

function addTimeline(context, entry) {
  const timeline = Array.isArray(context.domain?.timeline) ? context.domain.timeline.slice() : [];
  timeline.push(entry);
  context.domain.timeline = timeline;
}

function sharedConversationEntry(observer, message, visibility = 'shared') {
  return {
    actorRole: observer.role,
    actorId: observer.observer_id,
    message,
    visibility,
    createdAt: isoNow()
  };
}

function validateRequiredText(inputs, key, label) {
  if (!String(inputs?.[key] || '').trim()) {
    throw new Error(`${label} is required`);
  }
}

function baseDescriptor(handler, observer) {
  return {
    intentKey: handler.key,
    key: handler.key,
    label: handler.label,
    description: handler.description,
    category: handler.category || 'session',
    requiredInputs: handler.requiredInputs || [],
    defaults: handler.defaults || {},
    allowedActorTypes: handler.allowedRoles || [],
    transitionTarget: handler.transitionTarget || null,
    visibilityRules: {
      observerRole: observer.role,
      screenId: observer.role === 'ops' ? 'ops-review' : 'customer-request'
    }
  };
}

const approvalIntentHandlers = [
  {
    key: INTENT_TYPES.SESSION_APPROVAL_REQUEST_INFO,
    sessionTypes: ['approval_session'],
    label: 'Request Information',
    description: 'Ask the customer for clarification or additional information.',
    category: 'communication',
    allowedRoles: ['ops'],
    requiredInputs: [
      { key: 'question', label: 'Question', type: 'textarea', required: true },
      { key: 'internalNote', label: 'Internal note', type: 'textarea', required: false }
    ],
    defaults: { question: '', internalNote: '' },
    transitionTarget: 'waiting_for_customer',
    isAvailable({ context, observer }) {
      return observer.role === 'ops' && ['submitted', 'info_provided'].includes(context.kernel.status);
    },
    getDisableReason() {
      return 'Only available while ops is actively reviewing a submitted or updated request.';
    },
    describe(args) {
      return baseDescriptor(this, args.observer);
    },
    execute({ context, observer, inputs }) {
      validateRequiredText(inputs, 'question', 'question');
      const question = String(inputs.question).trim();
      const internalNote = String(inputs.internalNote || '').trim();
      context.kernel.status = 'waiting_for_customer';
      context.tunnel.machineRefs.phase = 'waiting_for_customer';
      context.tunnel.machineRefs.currentScreen = 'customer-request';
      context.tunnel.machineRefs.lastActorRole = observer.role;
      context.tunnel.stepOutputs.lastRequestInfo = { question, internalNote, requestedAt: isoNow() };
      context.tunnel.carry.requestedInfo = question;
      context.domain.review.status = 'waiting_for_customer';
      context.domain.review.requestedInfo = question;
      context.domain.review.customerResponse = null;
      context.domain.review.internalNote = internalNote;
      pushConversation(context, sharedConversationEntry(observer, `Requested info: ${question}`, 'shared'));
      addTimeline(context, buildTimelineEntry(this.key, observer.observer_id, 'Ops requested more information', ['domain.review.requestedInfo']));
      normalizeRecentActions(context, { key: this.key, actorId: observer.observer_id, summary: 'Requested more information' });
      return {
        context,
        workflowStatus: approvalStatusToWorkflowStatus(context.kernel.status, context.kernel.closed),
        summary: 'Requested more information',
        receiptPayload: { question, internalNote }
      };
    }
  },
  {
    key: INTENT_TYPES.SESSION_APPROVAL_PROVIDE_INFO,
    sessionTypes: ['approval_session'],
    label: 'Provide Information',
    description: 'Reply to the current information request.',
    category: 'communication',
    allowedRoles: ['customer'],
    requiredInputs: [
      { key: 'response', label: 'Response', type: 'textarea', required: true }
    ],
    defaults: { response: '' },
    transitionTarget: 'info_provided',
    isAvailable({ context, observer }) {
      return observer.role === 'customer' && context.kernel.status === 'waiting_for_customer';
    },
    getDisableReason() {
      return 'The customer can only respond when ops has explicitly requested more information.';
    },
    describe(args) {
      return baseDescriptor(this, args.observer);
    },
    execute({ context, observer, inputs }) {
      validateRequiredText(inputs, 'response', 'response');
      const response = String(inputs.response).trim();
      context.kernel.status = 'info_provided';
      context.tunnel.machineRefs.phase = 'info_provided';
      context.tunnel.machineRefs.currentScreen = 'ops-review';
      context.tunnel.machineRefs.lastActorRole = observer.role;
      context.tunnel.stepOutputs.lastProvidedInfo = { response, providedAt: isoNow() };
      context.tunnel.carry.providedInfo = response;
      context.domain.review.status = 'info_provided';
      context.domain.review.customerResponse = response;
      pushConversation(context, sharedConversationEntry(observer, response, 'shared'));
      addTimeline(context, buildTimelineEntry(this.key, observer.observer_id, 'Customer provided requested information', ['domain.review.customerResponse']));
      normalizeRecentActions(context, { key: this.key, actorId: observer.observer_id, summary: 'Provided requested information' });
      return {
        context,
        workflowStatus: approvalStatusToWorkflowStatus(context.kernel.status, context.kernel.closed),
        summary: 'Customer provided additional information',
        receiptPayload: { response }
      };
    }
  },
  {
    key: INTENT_TYPES.SESSION_APPROVAL_APPROVE,
    sessionTypes: ['approval_session'],
    label: 'Approve Request',
    description: 'Approve and close the request.',
    category: 'decision',
    allowedRoles: ['ops'],
    requiredInputs: [
      { key: 'reason', label: 'Reason', type: 'textarea', required: false }
    ],
    defaults: { reason: '' },
    transitionTarget: 'approved',
    isAvailable({ context, observer }) {
      return observer.role === 'ops' && ['submitted', 'info_provided'].includes(context.kernel.status);
    },
    getDisableReason() {
      return 'Approval is only available while ops is reviewing a submitted request or a fresh customer response.';
    },
    describe(args) {
      return baseDescriptor(this, args.observer);
    },
    execute({ context, observer, inputs }) {
      const reason = String(inputs.reason || '').trim();
      const decidedAt = isoNow();
      context.kernel.status = 'approved';
      context.kernel.closed = true;
      context.kernel.closedAt = decidedAt;
      context.tunnel.machineRefs.phase = 'approved';
      context.tunnel.machineRefs.currentScreen = 'ops-review';
      context.tunnel.machineRefs.lastActorRole = observer.role;
      context.tunnel.carry.decision = { result: 'approved', reason };
      context.domain.review.status = 'approved';
      context.domain.review.decision = { result: 'approved', reason };
      context.domain.review.decidedAt = decidedAt;
      pushConversation(context, sharedConversationEntry(observer, reason ? `Approved: ${reason}` : 'Approved request', 'shared'));
      addTimeline(context, buildTimelineEntry(this.key, observer.observer_id, 'Ops approved the request', ['domain.review.decision']));
      normalizeRecentActions(context, { key: this.key, actorId: observer.observer_id, summary: 'Approved request' });
      return {
        context,
        workflowStatus: approvalStatusToWorkflowStatus(context.kernel.status, context.kernel.closed),
        summary: 'Request approved',
        receiptPayload: { reason, decidedAt }
      };
    }
  },
  {
    key: INTENT_TYPES.SESSION_APPROVAL_REJECT,
    sessionTypes: ['approval_session'],
    label: 'Reject Request',
    description: 'Reject and close the request.',
    category: 'decision',
    allowedRoles: ['ops'],
    requiredInputs: [
      { key: 'reason', label: 'Reason', type: 'textarea', required: true }
    ],
    defaults: { reason: '' },
    transitionTarget: 'rejected',
    isAvailable({ context, observer }) {
      return observer.role === 'ops' && ['submitted', 'info_provided'].includes(context.kernel.status);
    },
    getDisableReason() {
      return 'Rejection is only available while ops is reviewing a submitted request or a fresh customer response.';
    },
    describe(args) {
      return baseDescriptor(this, args.observer);
    },
    execute({ context, observer, inputs }) {
      validateRequiredText(inputs, 'reason', 'reason');
      const reason = String(inputs.reason).trim();
      const decidedAt = isoNow();
      context.kernel.status = 'rejected';
      context.kernel.closed = true;
      context.kernel.closedAt = decidedAt;
      context.tunnel.machineRefs.phase = 'rejected';
      context.tunnel.machineRefs.currentScreen = 'ops-review';
      context.tunnel.machineRefs.lastActorRole = observer.role;
      context.tunnel.carry.decision = { result: 'rejected', reason };
      context.domain.review.status = 'rejected';
      context.domain.review.decision = { result: 'rejected', reason };
      context.domain.review.decidedAt = decidedAt;
      pushConversation(context, sharedConversationEntry(observer, `Rejected: ${reason}`, 'shared'));
      addTimeline(context, buildTimelineEntry(this.key, observer.observer_id, 'Ops rejected the request', ['domain.review.decision']));
      normalizeRecentActions(context, { key: this.key, actorId: observer.observer_id, summary: 'Rejected request' });
      return {
        context,
        workflowStatus: approvalStatusToWorkflowStatus(context.kernel.status, context.kernel.closed),
        summary: 'Request rejected',
        receiptPayload: { reason, decidedAt }
      };
    }
  },
  {
    key: INTENT_TYPES.SESSION_CLOSE,
    sessionTypes: ['approval_session'],
    label: 'Close Session',
    description: 'Close the session after a terminal decision.',
    category: 'lifecycle',
    allowedRoles: ['ops'],
    requiredInputs: [],
    defaults: {},
    transitionTarget: 'closed',
    isAvailable({ context, observer }) {
      return observer.role === 'ops' && ['approved', 'rejected'].includes(context.kernel.status) && !context.metadata?.sessionClosedByOperator;
    },
    getDisableReason() {
      return 'Close is only available after a final decision and before an operator has already marked the session closed.';
    },
    describe(args) {
      return baseDescriptor(this, args.observer);
    },
    execute({ context, observer }) {
      context.metadata.sessionClosedByOperator = true;
      context.kernel.closed = true;
      if (!context.kernel.closedAt) context.kernel.closedAt = isoNow();
      context.tunnel.machineRefs.phase = 'closed';
      context.tunnel.machineRefs.lastActorRole = observer.role;
      addTimeline(context, buildTimelineEntry(this.key, observer.observer_id, 'Session marked closed', ['kernel.closed']));
      normalizeRecentActions(context, { key: this.key, actorId: observer.observer_id, summary: 'Closed session' });
      return {
        context,
        workflowStatus: WORKFLOW_STATUS.COMPLETED,
        summary: 'Session closed',
        receiptPayload: { closedAt: context.kernel.closedAt }
      };
    }
  }
];

const approvalProjectionBuilder = {
  sessionTypes: ['approval_session'],
  build({ workflow, context, observer, participants, receipts, intentSurface }) {
    const sharedBlocks = [
      {
        type: 'status',
        key: 'session-status',
        label: 'Session Status',
        value: context.kernel.status
      },
      {
        type: 'fields',
        key: 'request-fields',
        label: 'Request',
        fields: [
          { label: 'Customer', value: context.domain.request.customerName },
          { label: 'Merchant', value: context.domain.request.merchant },
          { label: 'Amount', value: `$${(Number(context.domain.request.amountCents || 0) / 100).toFixed(2)}` },
          { label: 'Request', value: context.domain.request.requestText || '-' }
        ]
      }
    ];

    const conversationBlocks = [
      {
        type: 'timeline',
        key: 'conversation',
        label: 'Conversation',
        entries: (context.domain.conversation || [])
          .filter((entry) => entry.visibility !== 'ops-only' || observer.role === 'ops')
          .map((entry) => ({
            actorRole: entry.actorRole,
            message: entry.message,
            createdAt: entry.createdAt
          }))
      }
    ];

    const customerBlocks = [
      ...sharedBlocks,
      ...(context.kernel.status === 'waiting_for_customer' ? [{
        type: 'banner',
        key: 'request-info-banner',
        tone: 'warning',
        label: 'Additional information requested',
        value: context.domain.review.requestedInfo || 'Ops requested more information.'
      }] : []),
      ...conversationBlocks
    ];

    const opsBlocks = [
      ...sharedBlocks,
      {
        type: 'fields',
        key: 'review-state',
        label: 'Review State',
        fields: [
          { label: 'Current review status', value: context.domain.review.status },
          { label: 'Requested info', value: context.domain.review.requestedInfo || '-' },
          { label: 'Customer response', value: context.domain.review.customerResponse || '-' },
          { label: 'Decision', value: context.domain.review.decision?.result || '-' },
          { label: 'Internal note', value: context.domain.review.internalNote || '-' }
        ]
      },
      {
        type: 'fields',
        key: 'tunnel-summary',
        label: 'Tunnel Memory',
        fields: [
          { label: 'Phase', value: context.tunnel.machineRefs.phase },
          { label: 'Last actor role', value: context.tunnel.machineRefs.lastActorRole || '-' },
          { label: 'Carry/requestedInfo', value: context.tunnel.carry.requestedInfo || '-' },
          { label: 'Carry/providedInfo', value: context.tunnel.carry.providedInfo || '-' },
          { label: 'Carry/decision', value: context.tunnel.carry.decision?.result || '-' }
        ]
      },
      {
        type: 'timeline',
        key: 'recent-receipts',
        label: 'Recent Receipts',
        entries: receipts.slice(0, 6).map((receipt) => ({
          actorRole: receipt.observer_id,
          message: `${receipt.action_key} -> ${receipt.summary}`,
          createdAt: receipt.created_at
        }))
      },
      ...conversationBlocks
    ];

    const blocks = observer.role === 'ops' ? opsBlocks : customerBlocks;
    return {
      sessionId: workflow.id,
      workflowStatus: workflow.status,
      observer: {
        observerId: observer.observer_id,
        role: observer.role,
        displayName: observer.display_name
      },
      summary: {
        title: context.kernel.title,
        status: context.kernel.status,
        closed: Boolean(context.kernel.closed),
        revision: workflow.current_head_id
      },
      screen: {
        id: observer.role === 'ops' ? 'ops-review' : 'customer-request',
        title: observer.role === 'ops' ? 'Ops Review Screen' : 'Customer Session Screen',
        blocks
      },
      participants: participants.map((participant) => ({
        observerId: participant.observer_id,
        role: participant.role,
        displayName: participant.display_name
      })),
      intentSurface
    };
  }
};

export function registerApprovalSessionPlugins(intentRegistry, projectionRegistry) {
  for (const handler of approvalIntentHandlers) {
    intentRegistry.register(handler);
  }
  projectionRegistry.register(approvalProjectionBuilder);
}
