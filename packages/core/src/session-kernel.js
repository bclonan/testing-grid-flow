import { v4 as uuid } from 'uuid';
import { EVENT_TYPES, INTENT_TYPES, WORKFLOW_STATUS, WORKFLOW_TYPES } from '@runtime-grid/contracts';
import { getPool, withTransaction } from './db.js';
import { hashJson } from './utils.js';
import { buildInitialApprovalSessionContext, registerApprovalSessionPlugins } from './session-kernel-approval.js';

const SESSION_KERNEL_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS session_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    observer_id TEXT NOT NULL,
    role TEXT NOT NULL,
    display_name TEXT NOT NULL,
    policy_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (workflow_id, observer_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_session_participants_workflow_role ON session_participants(workflow_id, role)`,
  `CREATE TABLE IF NOT EXISTS session_subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    observer_id TEXT NOT NULL,
    transport TEXT NOT NULL DEFAULT 'sse',
    screen_id TEXT NULL,
    last_event_id BIGINT NULL,
    last_projection_hash TEXT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_session_subscriptions_workflow_observer ON session_subscriptions(workflow_id, observer_id)`,
  `CREATE TABLE IF NOT EXISTS session_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    intent_id UUID NULL REFERENCES intents(id) ON DELETE SET NULL,
    observer_id TEXT NOT NULL,
    action_key TEXT NOT NULL,
    state_hash TEXT NOT NULL,
    summary TEXT NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_session_receipts_workflow_created ON session_receipts(workflow_id, created_at DESC)`,
  `CREATE TABLE IF NOT EXISTS session_checkpoints (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    head_id UUID NULL REFERENCES heads(id) ON DELETE SET NULL,
    label TEXT NOT NULL,
    state_hash TEXT NOT NULL,
    payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE INDEX IF NOT EXISTS idx_session_checkpoints_workflow_created ON session_checkpoints(workflow_id, created_at DESC)`,
  `ALTER TABLE session_subscriptions ADD COLUMN IF NOT EXISTS participant_id UUID NULL REFERENCES session_participants(id) ON DELETE SET NULL`,
  `ALTER TABLE session_subscriptions ADD COLUMN IF NOT EXISTS connection_id TEXT NULL`,
  `ALTER TABLE session_subscriptions ADD COLUMN IF NOT EXISTS observer_kind TEXT NOT NULL DEFAULT 'participant'`,
  `ALTER TABLE session_subscriptions ADD COLUMN IF NOT EXISTS view_name TEXT NULL`,
  `ALTER TABLE session_subscriptions ADD COLUMN IF NOT EXISTS scope_id TEXT NULL`,
  `ALTER TABLE session_subscriptions DROP CONSTRAINT IF EXISTS session_subscriptions_workflow_id_observer_id_transport_key`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_session_subscriptions_workflow_connection_transport ON session_subscriptions(workflow_id, connection_id, transport) WHERE connection_id IS NOT NULL`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_session_subscriptions_workflow_observer_transport_base ON session_subscriptions(workflow_id, observer_id, transport) WHERE connection_id IS NULL`,
  `CREATE INDEX IF NOT EXISTS idx_session_subscriptions_scope_view ON session_subscriptions(workflow_id, scope_id, view_name)`
];

function cloneJson(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function currentIso() {
  return new Date().toISOString();
}

function sessionSummaryArtifact(workflow, context, participants) {
  return {
    sessionId: workflow.id,
    sessionType: context.kernel?.sessionType || 'unknown',
    workflowStatus: workflow.status,
    kernel: context.kernel || {},
    metadata: context.metadata || {},
    participants: participants.map((participant) => ({
      observerId: participant.observer_id,
      role: participant.role,
      displayName: participant.display_name,
      status: participant.status
    })),
    tunnel: {
      machineRefs: context.tunnel?.machineRefs || {},
      carry: context.tunnel?.carry || {},
      artifactRefs: context.tunnel?.artifactRefs || []
    }
  };
}

function deriveWorkflowStatus(context) {
  if (context.kernel?.status === 'approved') return WORKFLOW_STATUS.APPROVED;
  if (context.kernel?.status === 'rejected') return WORKFLOW_STATUS.REJECTED;
  if (context.kernel?.closed) return WORKFLOW_STATUS.COMPLETED;
  return WORKFLOW_STATUS.PROCESSING;
}

function validateUuidLike(value, label) {
  if (!value || typeof value !== 'string') throw new Error(`${label} is required`);
}

function normalizeObserverSelector(selectorInput) {
  if (typeof selectorInput === 'string') {
    return { observerId: selectorInput };
  }
  const selector = selectorInput && typeof selectorInput === 'object' ? selectorInput : {};
  return {
    participantId: selector.participantId || null,
    observerId: selector.observerId || null,
    observerRole: selector.observerRole || null,
    connectionId: selector.connectionId || null,
    view: selector.view || null,
    allowAnonymousRead: selector.allowAnonymousRead !== false
  };
}

function buildSyntheticObserver(selector) {
  const syntheticObserverId = selector.observerId
    || (selector.connectionId ? `connection:${selector.connectionId}` : `anonymous:${selector.view || 'observer'}`);
  const role = selector.observerRole || 'read_only';
  return {
    id: null,
    workflow_id: null,
    observer_id: syntheticObserverId,
    role,
    display_name: selector.connectionId ? `Connection ${selector.connectionId}` : 'Read-only observer',
    policy_json: {
      readOnly: true,
      anonymous: !selector.observerId,
      connectionId: selector.connectionId || null,
      view: selector.view || null
    },
    status: 'active',
    observer_kind: selector.connectionId ? 'connection' : 'anonymous',
    participant: false
  };
}

export class SessionIntentRegistry {
  constructor() {
    this.handlers = new Map();
  }

  register(handler) {
    if (!handler?.key) throw new Error('Session intent handler key is required');
    this.handlers.set(handler.key, handler);
    return this;
  }

  get(key) {
    return this.handlers.get(key);
  }

  listForSessionType(sessionType) {
    return [...this.handlers.values()].filter((handler) => !handler.sessionTypes || handler.sessionTypes.includes(sessionType));
  }
}

export class SessionProjectionRegistry {
  constructor() {
    this.builders = new Map();
  }

  register(builder) {
    const sessionTypes = Array.isArray(builder?.sessionTypes) ? builder.sessionTypes : [];
    if (!sessionTypes.length) throw new Error('Projection builder must declare sessionTypes');
    for (const sessionType of sessionTypes) {
      this.builders.set(sessionType, builder);
    }
    return this;
  }

  get(sessionType) {
    return this.builders.get(sessionType);
  }
}

export class SessionKernelRuntime {
  constructor(runtimeStore, { intentRegistry, projectionRegistry, registerDefaults = true } = {}) {
    this.runtime = runtimeStore;
    this.intentRegistry = intentRegistry || new SessionIntentRegistry();
    this.projectionRegistry = projectionRegistry || new SessionProjectionRegistry();
    if (registerDefaults) {
      registerApprovalSessionPlugins(this.intentRegistry, this.projectionRegistry);
    }
  }

  async ensureSchema() {
    const client = await getPool().connect();
    try {
      await client.query('SELECT pg_advisory_lock($1)', [42424243]);
      for (const statement of SESSION_KERNEL_SCHEMA) {
        await client.query(statement);
      }
    } finally {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [42424243]);
      } catch {
        // Best effort unlock; connection teardown also releases the advisory lock.
      }
      client.release();
    }
  }

  async createSession({
    name,
    sessionType = 'approval_session',
    createdBy = 'session-kernel-api',
    metadata = {},
    policy = {},
    request = {},
    participants = []
  }) {
    await this.ensureSchema();
    return withTransaction(async (client) => {
      const workflowId = uuid();
      const patchId = uuid();
      const headId = uuid();
      const context = sessionType === 'approval_session'
        ? buildInitialApprovalSessionContext({ name, createdBy, metadata, request, policy })
        : {
            kernel: { sessionType, title: name || 'Scoped Session', status: 'submitted', closed: false, createdBy, createdAt: currentIso() },
            metadata,
            policy,
            tunnel: { contextRefs: {}, artifactRefs: [], machineRefs: { phase: 'submitted' }, stepOutputs: {}, carry: {}, recentActions: [] },
            screens: {},
            domain: { timeline: [] }
          };
      const workflowStatus = deriveWorkflowStatus(context);
      const stateHash = hashJson(context);

      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [workflowId, WORKFLOW_TYPES.SESSION_KERNEL, workflowStatus, JSON.stringify(context), headId]
      );
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [patchId, workflowId, createdBy, JSON.stringify([{ path: 'session', op: 'set', value: context }]), stateHash]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, createdBy, workflowStatus, 'Session created', stateHash]
      );

      const normalizedParticipants = participants.map((participant) => ({
        observerId: participant.observerId,
        role: participant.role,
        displayName: participant.displayName || participant.observerId,
        policy: participant.policy || {}
      }));

      for (const participant of normalizedParticipants) {
        const participantId = uuid();
        await client.query(
          `INSERT INTO session_participants (id, workflow_id, observer_id, role, display_name, policy_json, status)
           VALUES ($1, $2, $3, $4, $5, $6, 'active')
           ON CONFLICT (workflow_id, observer_id)
           DO UPDATE SET role = EXCLUDED.role, display_name = EXCLUDED.display_name, policy_json = EXCLUDED.policy_json, status = 'active', updated_at = NOW()`,
          [participantId, workflowId, participant.observerId, participant.role, participant.displayName, JSON.stringify(participant.policy)]
        );
        await client.query(
          `INSERT INTO session_subscriptions (id, workflow_id, observer_id, participant_id, transport, screen_id, observer_kind, scope_id, status)
           VALUES ($1, $2, $3, $4, 'sse', NULL, 'participant', $5, 'active')
           ON CONFLICT (workflow_id, observer_id, transport) WHERE connection_id IS NULL
           DO UPDATE SET participant_id = EXCLUDED.participant_id, observer_kind = 'participant', scope_id = EXCLUDED.scope_id, status = 'active', updated_at = NOW()`,
          [uuid(), workflowId, participant.observerId, participantId, workflowId]
        );
      }

      const workflow = { id: workflowId, status: workflowStatus };
      const receiptPayload = {
        type: 'session.create',
        sessionType,
        participantCount: normalizedParticipants.length,
        metadata
      };
      const receiptId = await this._insertReceipt(client, {
        workflowId,
        intentId: null,
        observerId: createdBy,
        actionKey: 'session.create',
        summary: 'Session created',
        payload: receiptPayload,
        stateHash
      });
      const checkpointId = await this._insertCheckpoint(client, {
        workflowId,
        headId,
        label: 'initial',
        createdBy,
        payload: {
          kernelStatus: context.kernel.status,
          workflowStatus,
          receiptId
        },
        stateHash
      });
      await this._insertArtifact(client, workflowId, 'session.summary', 1, sessionSummaryArtifact(workflow, context, normalizedParticipants.map((participant) => ({
        observer_id: participant.observerId,
        role: participant.role,
        display_name: participant.displayName,
        status: 'active'
      }))));
      await this._insertEvent(client, workflowId, EVENT_TYPES.SESSION_CREATED, {
        workflowId,
        headId,
        sessionType,
        participantCount: normalizedParticipants.length,
        receiptId,
        checkpointId
      });
      for (const participant of normalizedParticipants) {
        await this._insertEvent(client, workflowId, EVENT_TYPES.SESSION_PARTICIPANT_ATTACHED, {
          workflowId,
          observerId: participant.observerId,
          role: participant.role
        });
      }
      return { workflowId, headId, receiptId, checkpointId };
    });
  }

  async getSession(sessionId) {
    await this.ensureSchema();
    const workflow = await this.runtime.getWorkflow(sessionId);
    if (!workflow || workflow.type !== WORKFLOW_TYPES.SESSION_KERNEL) return null;
    const [participants, subscriptions, receipts, checkpoints] = await Promise.all([
      this.listParticipants(sessionId),
      this.listSubscriptions(sessionId),
      this.listReceipts(sessionId),
      this.listCheckpoints(sessionId)
    ]);
    return {
      workflow,
      participants,
      subscriptions,
      receipts,
      checkpoints
    };
  }

  async listParticipants(sessionId) {
    const { rows } = await getPool().query(
      `SELECT * FROM session_participants WHERE workflow_id = $1 ORDER BY created_at ASC`,
      [sessionId]
    );
    return rows;
  }

  async listSubscriptions(sessionId) {
    const { rows } = await getPool().query(
      `SELECT * FROM session_subscriptions WHERE workflow_id = $1 ORDER BY created_at ASC`,
      [sessionId]
    );
    return rows;
  }

  async listReceipts(sessionId, limit = 100) {
    const { rows } = await getPool().query(
      `SELECT * FROM session_receipts WHERE workflow_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [sessionId, limit]
    );
    return rows;
  }

  async listCheckpoints(sessionId, limit = 50) {
    const { rows } = await getPool().query(
      `SELECT * FROM session_checkpoints WHERE workflow_id = $1 ORDER BY created_at DESC LIMIT $2`,
      [sessionId, limit]
    );
    return rows;
  }

  async getHistory(sessionId, limit = 100) {
    const [events, receipts, checkpoints] = await Promise.all([
      this.runtime.getEvents(sessionId, limit),
      this.listReceipts(sessionId, limit),
      this.listCheckpoints(sessionId, limit)
    ]);
    return { events, receipts, checkpoints };
  }

  async registerParticipant({ sessionId, observerId, role, displayName, policy = {}, transport = 'sse', screenId = null, actorId = 'session-kernel-api' }) {
    await this.ensureSchema();
    validateUuidLike(sessionId, 'sessionId');
    if (!observerId) throw new Error('observerId is required');
    if (!role) throw new Error('role is required');
    return withTransaction(async (client) => {
      const workflow = (await client.query(`SELECT * FROM workflows WHERE id = $1 FOR UPDATE`, [sessionId])).rows[0];
      if (!workflow || workflow.type !== WORKFLOW_TYPES.SESSION_KERNEL) throw new Error('Session not found');
      const participantId = uuid();
      await client.query(
        `INSERT INTO session_participants (id, workflow_id, observer_id, role, display_name, policy_json, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'active')
         ON CONFLICT (workflow_id, observer_id)
         DO UPDATE SET role = EXCLUDED.role, display_name = EXCLUDED.display_name, policy_json = EXCLUDED.policy_json, status = 'active', updated_at = NOW()`,
        [participantId, sessionId, observerId, role, displayName || observerId, JSON.stringify(policy)]
      );
      await client.query(
        `INSERT INTO session_subscriptions (id, workflow_id, observer_id, participant_id, transport, screen_id, observer_kind, scope_id, status)
         VALUES ($1, $2, $3, $4, $5, $6, 'participant', $7, 'active')
         ON CONFLICT (workflow_id, observer_id, transport) WHERE connection_id IS NULL
         DO UPDATE SET participant_id = EXCLUDED.participant_id, screen_id = EXCLUDED.screen_id, observer_kind = 'participant', scope_id = EXCLUDED.scope_id, status = 'active', updated_at = NOW()`,
        [uuid(), sessionId, observerId, participantId, transport, screenId, sessionId]
      );
      await this._insertEvent(client, sessionId, EVENT_TYPES.SESSION_PARTICIPANT_ATTACHED, {
        workflowId: sessionId,
        observerId,
        role
      });
      const participant = (await client.query(`SELECT * FROM session_participants WHERE workflow_id = $1 AND observer_id = $2`, [sessionId, observerId])).rows[0];
      return participant;
    });
  }

  async registerSubscription({ sessionId, participantId = null, observerId = null, observerRole = null, connectionId = null, transport = 'sse', view = null, screenId = null, actorId = 'session-kernel-api' }) {
    return this.touchSubscription({
      sessionId,
      participantId,
      observerId,
      observerRole,
      connectionId,
      transport,
      view,
      screenId,
      actorId,
      emitEvent: true
    });
  }

  async touchSubscription({ sessionId, participantId = null, observerId = null, observerRole = null, connectionId = null, transport = 'sse', view = null, screenId = null, lastEventId = null, projection = null, actorId = 'session-kernel-api', emitEvent = false }) {
    await this.ensureSchema();
    const projectionHash = projection ? hashJson(projection) : null;
    const session = await this.getSession(sessionId);
    if (!session) throw new Error('Session not found');
    const selector = normalizeObserverSelector({ participantId, observerId, observerRole, connectionId, view });
    let resolvedParticipant = null;
    if (selector.participantId) {
      resolvedParticipant = session.participants.find((item) => item.id === selector.participantId && item.status === 'active') || null;
    } else if (selector.observerId) {
      resolvedParticipant = session.participants.find((item) => item.observer_id === selector.observerId && item.status === 'active') || null;
    }
    const resolvedObserver = resolvedParticipant || buildSyntheticObserver(selector);
    const resolvedObserverId = resolvedObserver.observer_id;
    const resolvedParticipantId = resolvedParticipant?.id || null;
    const observerKind = resolvedParticipant ? 'participant' : (resolvedObserver.observer_kind || 'anonymous');

    return withTransaction(async (client) => {
      let existing = null;
      if (connectionId) {
        existing = (await client.query(
          `SELECT * FROM session_subscriptions WHERE workflow_id = $1 AND connection_id = $2 AND transport = $3`,
          [sessionId, connectionId, transport]
        )).rows[0] || null;
      } else {
        existing = (await client.query(
          `SELECT * FROM session_subscriptions WHERE workflow_id = $1 AND observer_id = $2 AND transport = $3 AND connection_id IS NULL`,
          [sessionId, resolvedObserverId, transport]
        )).rows[0] || null;
      }

      if (!resolvedParticipant && existing?.participant_id) {
        resolvedParticipant = session.participants.find((item) => item.id === existing.participant_id && item.status === 'active') || null;
      }
      const fallbackObserverId = existing?.observer_id || resolvedObserverId;
      const effectiveObserver = resolvedParticipant || (existing
        ? buildSyntheticObserver({ ...selector, observerId: fallbackObserverId, observerRole: observerRole || resolvedObserver.role })
        : resolvedObserver);
      const effectiveObserverId = effectiveObserver.observer_id;
      const effectiveParticipantId = resolvedParticipant?.id || null;
      const effectiveObserverKind = resolvedParticipant ? 'participant' : (existing?.observer_kind || effectiveObserver.observer_kind || 'anonymous');

      let row;
      if (existing) {
        row = (await client.query(
          `UPDATE session_subscriptions
             SET observer_id = $2,
                 transport = $3,
                 screen_id = COALESCE($4, screen_id),
                 last_event_id = COALESCE($5, last_event_id),
                 last_projection_hash = COALESCE($6, last_projection_hash),
                 participant_id = COALESCE($7, participant_id),
                 connection_id = COALESCE($8, connection_id),
                 observer_kind = $9,
                 view_name = COALESCE($10, view_name),
                 scope_id = COALESCE($11, scope_id),
                   status = 'active',
                   updated_at = NOW()
             WHERE id = $1
             RETURNING *`,
          [existing.id, effectiveObserverId, transport, screenId, lastEventId, projectionHash, effectiveParticipantId, connectionId, effectiveObserverKind, view, sessionId]
        )).rows[0];
      } else {
        row = (await client.query(
          `INSERT INTO session_subscriptions (
             id, workflow_id, observer_id, transport, screen_id, last_event_id, last_projection_hash,
             participant_id, connection_id, observer_kind, view_name, scope_id, status
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'active')
           RETURNING *`,
          [uuid(), sessionId, effectiveObserverId, transport, screenId, lastEventId, projectionHash, effectiveParticipantId, connectionId, effectiveObserverKind, view, sessionId]
        )).rows[0];
      }

      if (emitEvent) {
        await this._insertEvent(client, sessionId, EVENT_TYPES.SESSION_SUBSCRIPTION_UPDATED, {
          workflowId: sessionId,
          observerId: effectiveObserverId,
          participantId: effectiveParticipantId,
          connectionId,
          observerKind: effectiveObserverKind,
          transport,
          view,
          actorId
        });
      }
      return row;
    });
  }

  async getObserverContext(sessionId, selectorInput) {
    const selector = normalizeObserverSelector(selectorInput);
    const session = await this.getSession(sessionId);
    if (!session) throw new Error('Session not found');
    let participant = null;
    if (selector.participantId) {
      participant = session.participants.find((item) => item.id === selector.participantId && item.status === 'active') || null;
    } else if (selector.observerId) {
      participant = session.participants.find((item) => item.observer_id === selector.observerId && item.status === 'active') || null;
    }
    if (!participant && selector.connectionId) {
      const linkedSubscription = session.subscriptions.find((item) => item.connection_id === selector.connectionId && item.status === 'active') || null;
      if (linkedSubscription?.participant_id) {
        participant = session.participants.find((item) => item.id === linkedSubscription.participant_id && item.status === 'active') || null;
      } else if (linkedSubscription?.observer_id) {
        participant = session.participants.find((item) => item.observer_id === linkedSubscription.observer_id && item.status === 'active') || null;
      }
      if (!participant && linkedSubscription?.observer_id) {
        selector.observerId = linkedSubscription.observer_id;
      }
    }
    if (!participant && !selector.allowAnonymousRead) {
      throw new Error('Observer is not attached to this session');
    }
    const resolvedObserver = participant || buildSyntheticObserver(selector);
    return {
      workflow: session.workflow,
      context: session.workflow.context_json || {},
      participant: resolvedObserver,
      participants: session.participants,
      subscriptions: session.subscriptions,
      receipts: session.receipts,
      checkpoints: session.checkpoints,
      selector,
      isAttachedParticipant: Boolean(participant)
    };
  }

  async resolveIntentSurface(sessionId, selectorInput) {
    const ctx = await this.getObserverContext(sessionId, selectorInput);
    return this.resolveIntentSurfaceFromContext(ctx);
  }

  resolveIntentSurfaceFromContext({ workflow, context, participant, participants }) {
    const sessionType = context.kernel?.sessionType;
    const projectionVersion = workflow.current_head_id;
    const stateHash = hashJson(context || {});
    const readOnly = Boolean(participant.policy_json?.readOnly);
    const intents = readOnly ? [] : this.intentRegistry
      .listForSessionType(sessionType)
      .filter((handler) => !Array.isArray(handler.allowedRoles) || handler.allowedRoles.includes(participant.role))
      .map((handler) => {
        const enabled = handler.isAvailable({ workflow, context, observer: participant, participants });
        const described = typeof handler.describe === 'function'
          ? handler.describe({ workflow, context, observer: participant, participants })
          : {
              intentKey: handler.key,
              key: handler.key,
              label: handler.label,
              description: handler.description,
              category: handler.category || 'session',
              requiredInputs: handler.requiredInputs || [],
              defaults: handler.defaults || {},
              allowedActorTypes: handler.allowedRoles || [],
              transitionTarget: handler.transitionTarget || null,
              visibilityRules: { observerRole: participant.role }
            };
        return {
          ...described,
          key: described.key || described.intentKey || handler.key,
          intentKey: described.intentKey || described.key || handler.key,
          category: described.category || handler.category || 'session',
          requiredInputs: described.requiredInputs || handler.requiredInputs || [],
          defaults: described.defaults || handler.defaults || {},
          allowedActorTypes: described.allowedActorTypes || handler.allowedRoles || [],
          visibilityRules: described.visibilityRules || { observerRole: participant.role },
          enabled,
          disabled: !enabled,
          disableReason: enabled ? null : (typeof handler.getDisableReason === 'function'
            ? handler.getDisableReason({ workflow, context, observer: participant, participants })
            : `Intent ${handler.key} is not valid for the current session state.`),
          execution: {
            method: 'POST',
            href: `/api/workflows/${workflow.id}/intents/${encodeURIComponent(handler.key)}`,
            handler: handler.key,
            observerId: participant.observer_id,
            observerRole: participant.role
          },
          delegatedExecution: {
            eligible: true,
            mode: 'background_worker',
            queue: 'intents',
            transport: 'intent_queue'
          },
          expectedResult: {
            type: 'session.transition',
            transitionTarget: described.transitionTarget || handler.transitionTarget || null
          },
          projectionVersion,
          stateHash
        };
      });
    return {
      sessionId: workflow.id,
      workflowId: workflow.id,
      workflowType: workflow.type,
      observer: {
        observerId: participant.observer_id,
        role: participant.role,
        displayName: participant.display_name,
        policy: participant.policy_json || {},
        participantId: participant.id || null,
        observerKind: participant.observer_kind || (participant.id ? 'participant' : 'anonymous')
      },
      observerId: participant.observer_id,
      role: participant.role,
      revision: workflow.current_head_id,
      projectionVersion,
      stateHash,
      surfaceHash: hashJson({
        workflowId: workflow.id,
        observerId: participant.observer_id,
        revision: workflow.current_head_id,
        intents: intents.map((intent) => ({
          key: intent.key,
          enabled: intent.enabled,
          disableReason: intent.disableReason
        }))
      }),
      generatedAt: currentIso(),
      intents
    };
  }

  async getProjection(sessionId, selectorInput) {
    const ctx = await this.getObserverContext(sessionId, selectorInput);
    const intentSurface = this.resolveIntentSurfaceFromContext(ctx);
    const builder = this.projectionRegistry.get(ctx.context.kernel?.sessionType);
    if (!builder) throw new Error(`No projection builder for session type ${ctx.context.kernel?.sessionType}`);
    return builder.build({
      workflow: ctx.workflow,
      context: ctx.context,
      observer: ctx.participant,
      participants: ctx.participants,
      subscriptions: ctx.subscriptions,
      receipts: ctx.receipts,
      checkpoints: ctx.checkpoints,
      intentSurface
    });
  }

  async getObserverSnapshot(sessionId, selectorInput) {
    const selector = normalizeObserverSelector(selectorInput);
    const [projection, intentSurface, history] = await Promise.all([
      this.getProjection(sessionId, selector),
      this.resolveIntentSurface(sessionId, selector),
      this.getHistory(sessionId, 40)
    ]);
    return {
      sessionId,
      observerId: intentSurface.observerId,
      projection,
      intentSurface,
      history
    };
  }

  async queueIntent({ sessionId, participantId = null, observerId, observerRole = null, connectionId = null, intentKey, inputs = {}, senderId = observerId, idempotencyKey = null }) {
    await this.ensureSchema();
    const ctx = await this.getObserverContext(sessionId, { participantId, observerId, observerRole, connectionId, allowAnonymousRead: false });
    if (!ctx.isAttachedParticipant || ctx.participant.policy_json?.readOnly) {
      throw new Error('Read-only observers cannot execute intents');
    }
    const surface = this.resolveIntentSurfaceFromContext(ctx);
    const allowed = surface.intents.find((intent) => intent.intentKey === intentKey || intent.key === intentKey);
    if (!allowed) throw new Error(`Intent ${intentKey} is not currently valid for observer ${observerId}`);
    if (!allowed.enabled) throw new Error(allowed.disableReason || `Intent ${intentKey} is disabled`);
    const handler = this.intentRegistry.get(intentKey);
    if (!handler) throw new Error(`Unknown session intent ${intentKey}`);
    const intentId = await this.runtime.createIntent({
      workflowId: sessionId,
      senderId: senderId || ctx.participant.observer_id,
      type: intentKey,
      payload: {
        observerId: ctx.participant.observer_id,
        role: ctx.participant.role,
        inputs
      },
      parentHeadId: ctx.workflow.current_head_id,
      idempotencyKey: idempotencyKey || `${intentKey}:${sessionId}:${ctx.workflow.current_head_id}:${ctx.participant.observer_id}:${hashJson(inputs)}`
    });
    return { intentId, intentKey, revision: ctx.workflow.current_head_id };
  }

  async processIntent(intent) {
    if (!String(intent.type || '').startsWith('session.')) {
      throw new Error(`Unsupported session intent: ${intent.type}`);
    }
    const handler = this.intentRegistry.get(intent.type);
    if (!handler) throw new Error(`No session intent handler registered for ${intent.type}`);
    await this.ensureSchema();
    return withTransaction(async (client) => {
      const workflow = (await client.query(`SELECT * FROM workflows WHERE id = $1 FOR UPDATE`, [intent.workflow_id])).rows[0];
      if (!workflow || workflow.type !== WORKFLOW_TYPES.SESSION_KERNEL) throw new Error('Session not found');
      const context = cloneJson(workflow.context_json || {});
      const observerId = intent.payload_json?.observerId || intent.sender_id;
      const participant = (await client.query(
        `SELECT * FROM session_participants WHERE workflow_id = $1 AND observer_id = $2 AND status = 'active'`,
        [workflow.id, observerId]
      )).rows[0];
      if (!participant) throw new Error(`Observer ${observerId} is not attached to session`);
      if (Array.isArray(handler.allowedRoles) && !handler.allowedRoles.includes(participant.role)) {
        throw new Error(`Observer role ${participant.role} cannot execute ${intent.type}`);
      }
      const { rows: participantRows } = await client.query(
        `SELECT * FROM session_participants WHERE workflow_id = $1 ORDER BY created_at ASC`,
        [workflow.id]
      );
      if (!handler.isAvailable({ workflow, context, observer: participant, participants: participantRows })) {
        throw new Error(`Intent ${intent.type} is not currently valid`);
      }

      const result = handler.execute({
        workflow,
        context,
        observer: participant,
        participants: participantRows,
        inputs: intent.payload_json?.inputs || {},
        now: currentIso()
      });
      const nextContext = cloneJson(result.context || context);
      const nextStatus = result.workflowStatus || deriveWorkflowStatus(nextContext);
      const stateHash = hashJson(nextContext);
      const headId = uuid();
      const patchId = uuid();
      const summary = result.summary || handler.label || intent.type;
      const changes = [
        {
          path: 'session',
          op: 'set',
          value: nextContext
        }
      ];

      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [patchId, workflow.id, participant.observer_id, workflow.current_head_id, JSON.stringify(changes), stateHash]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [headId, workflow.id, workflow.current_head_id, participant.observer_id, nextStatus, summary, stateHash]
      );
      await client.query(
        `UPDATE workflows SET current_head_id = $2, status = $3, context_json = $4, updated_at = NOW() WHERE id = $1`,
        [workflow.id, headId, nextStatus, JSON.stringify(nextContext)]
      );

      const artifactVersion = await this._nextArtifactVersion(client, workflow.id, 'session.summary');
      await this._insertArtifact(client, workflow.id, 'session.summary', artifactVersion, sessionSummaryArtifact({ id: workflow.id, status: nextStatus }, nextContext, participantRows));
      await this._insertEvent(client, workflow.id, EVENT_TYPES.ARTIFACT_UPDATED, {
        workflowId: workflow.id,
        artifactType: 'session.summary',
        version: artifactVersion
      });

      const receiptId = await this._insertReceipt(client, {
        workflowId: workflow.id,
        intentId: intent.id,
        observerId: participant.observer_id,
        actionKey: intent.type,
        summary,
        payload: {
          inputs: intent.payload_json?.inputs || {},
          result: result.receiptPayload || {},
          nextKernelStatus: nextContext.kernel?.status
        },
        stateHash
      });
      await this._insertEvent(client, workflow.id, EVENT_TYPES.SESSION_RECEIPT_CREATED, {
        workflowId: workflow.id,
        receiptId,
        observerId: participant.observer_id,
        actionKey: intent.type
      });

      const checkpointId = await this._insertCheckpoint(client, {
        workflowId: workflow.id,
        headId,
        label: `${intent.type}:${nextContext.kernel?.status || nextStatus}`,
        createdBy: participant.observer_id,
        payload: {
          kernelStatus: nextContext.kernel?.status,
          summary,
          receiptId
        },
        stateHash
      });
      await this._insertEvent(client, workflow.id, EVENT_TYPES.SESSION_CHECKPOINT_CREATED, {
        workflowId: workflow.id,
        checkpointId,
        label: `${intent.type}:${nextContext.kernel?.status || nextStatus}`
      });

      const transitionEventType = intent.type === INTENT_TYPES.SESSION_CLOSE ? EVENT_TYPES.SESSION_CLOSED : EVENT_TYPES.SESSION_TRANSITIONED;
      await this._insertEvent(client, workflow.id, transitionEventType, {
        workflowId: workflow.id,
        intentId: intent.id,
        actionKey: intent.type,
        observerId: participant.observer_id,
        role: participant.role,
        headId,
        receiptId,
        checkpointId,
        summary,
        kernelStatus: nextContext.kernel?.status
      });

      return { headId, receiptId, checkpointId, status: nextStatus };
    });
  }

  async createCheckpoint({ sessionId, label, createdBy = 'session-kernel-api' }) {
    await this.ensureSchema();
    return withTransaction(async (client) => {
      const workflow = (await client.query(`SELECT * FROM workflows WHERE id = $1 FOR UPDATE`, [sessionId])).rows[0];
      if (!workflow || workflow.type !== WORKFLOW_TYPES.SESSION_KERNEL) throw new Error('Session not found');
      const stateHash = hashJson(workflow.context_json || {});
      const checkpointId = await this._insertCheckpoint(client, {
        workflowId: sessionId,
        headId: workflow.current_head_id,
        label: label || 'manual',
        createdBy,
        payload: {
          kernelStatus: workflow.context_json?.kernel?.status || workflow.status
        },
        stateHash
      });
      await this._insertEvent(client, sessionId, EVENT_TYPES.SESSION_CHECKPOINT_CREATED, {
        workflowId: sessionId,
        checkpointId,
        label: label || 'manual'
      });
      return { checkpointId };
    });
  }

  async _nextArtifactVersion(client, workflowId, type) {
    const { rows } = await client.query(
      `SELECT COALESCE(MAX(version), 0) + 1 AS next FROM artifacts WHERE workflow_id = $1 AND type = $2`,
      [workflowId, type]
    );
    return rows[0].next;
  }

  async _insertArtifact(client, workflowId, type, version, payload) {
    await client.query(
      `INSERT INTO artifacts (id, workflow_id, type, version, payload_json)
       VALUES ($1, $2, $3, $4, $5)`,
      [uuid(), workflowId, type, version, JSON.stringify(payload)]
    );
  }

  async _insertEvent(client, workflowId, type, payload) {
    await client.query(
      `INSERT INTO events (workflow_id, type, payload_json) VALUES ($1, $2, $3)`,
      [workflowId, type, JSON.stringify(payload)]
    );
  }

  async _insertReceipt(client, { workflowId, intentId, observerId, actionKey, summary, payload, stateHash }) {
    const receiptId = uuid();
    await client.query(
      `INSERT INTO session_receipts (id, workflow_id, intent_id, observer_id, action_key, state_hash, summary, payload_json)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [receiptId, workflowId, intentId, observerId, actionKey, stateHash, summary, JSON.stringify(payload || {})]
    );
    return receiptId;
  }

  async _insertCheckpoint(client, { workflowId, headId, label, createdBy, payload, stateHash }) {
    const checkpointId = uuid();
    await client.query(
      `INSERT INTO session_checkpoints (id, workflow_id, head_id, label, state_hash, payload_json, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [checkpointId, workflowId, headId, label, stateHash, JSON.stringify(payload || {}), createdBy]
    );
    return checkpointId;
  }
}

export function createSessionKernelRuntime(runtimeStore) {
  return new SessionKernelRuntime(runtimeStore);
}
