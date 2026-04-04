import { v4 as uuid } from 'uuid';
import { EVENT_TYPES, INTENT_STATUS, INTENT_TYPES, WORKFLOW_STATUS, WORKFLOW_TYPES } from '@runtime-grid/contracts';
import { getPool, withTransaction } from './db.js';
import { hashJson } from './utils.js';

const RUNTIME_AUX_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS storage_bindings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    binding_key TEXT NOT NULL UNIQUE,
    storage_key TEXT NOT NULL,
    storage_workflow_id UUID NULL REFERENCES workflows(id) ON DELETE CASCADE,
    binding_workflow_id UUID NULL REFERENCES workflows(id) ON DELETE SET NULL,
    name TEXT NOT NULL DEFAULT '',
    access_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_storage_bindings_binding_key ON storage_bindings(binding_key)`,
  `CREATE INDEX IF NOT EXISTS idx_storage_bindings_storage_key ON storage_bindings(storage_key, created_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_storage_bindings_storage_workflow_id ON storage_bindings(storage_workflow_id)`,
  `CREATE INDEX IF NOT EXISTS idx_storage_bindings_binding_workflow_id ON storage_bindings(binding_workflow_id)`
];

export class RuntimeStore {
  async ensureSchema() {
    const client = await getPool().connect();
    try {
      await client.query('SELECT pg_advisory_lock($1)', [42424244]);
      for (const statement of RUNTIME_AUX_SCHEMA) {
        await client.query(statement);
      }
    } finally {
      try {
        await client.query('SELECT pg_advisory_unlock($1)', [42424244]);
      } catch {
        // Best effort unlock; connection teardown also releases the advisory lock.
      }
      client.release();
    }
  }

  async listAccounts() {
    const { rows } = await getPool().query('SELECT * FROM accounts ORDER BY name');
    return rows;
  }

  async createTransactionWorkflow({ accountId, amountCents, merchant, scenario, senderId }) {
    const accountIdSafe = accountId || null;
    return withTransaction(async (client) => {
      const workflowId = uuid();
      const patchId = uuid();
      const headId = uuid();
      const context = {
        merchant,
        amountCents,
        scenario,
        customerMessage: '',
        approval: null,
        balanceCheck: { status: 'pending' },
        creditCheck: { status: 'pending' },
        manualReview: { notesCount: 0 },
        history: []
      };
      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, 'transaction_approval', $2, $3, $4, $5)`,
        [workflowId, WORKFLOW_STATUS.PENDING, accountId, JSON.stringify(context), headId]
      );
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [patchId, workflowId, senderId, JSON.stringify([{ path: 'workflow', op: 'set', value: context }]), hashJson(context)]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.PENDING, 'Transaction created', hashJson(context)]
      );
      await client.query(
        `INSERT INTO intents (id, workflow_id, sender_id, type, payload_json, parent_head_id, status, idempotency_key)
         VALUES ($1, $2, $3, 'transaction.submit', $4, $5, $6, $7)`,
        [uuid(), workflowId, senderId, JSON.stringify({ amountCents, merchant, scenario }), headId, INTENT_STATUS.PENDING, `transaction.submit:${workflowId}`]
      );
      await this._insertArtifact(client, workflowId, 'workflow.summary', 1, await this._buildSummaryArtifact(client, workflowId));
      await this._insertEvent(client, workflowId, EVENT_TYPES.HEAD_UPDATED, { workflowId, headId, summary: 'Transaction created' });
      return { workflowId, headId };
    });
  }

  async createBenchmarkWorkflow({ benchmarkId = uuid(), benchmarkType = 'transaction-benchmark', options = {}, senderId = 'benchmark-api' }) {
    return withTransaction(async (client) => {
      const workflowId = benchmarkId;
      const patchId = uuid();
      const headId = uuid();
      const context = {
        benchmarkId: workflowId,
        benchmarkType,
        options,
        status: 'running',
        startedAt: new Date().toISOString(),
        completedAt: null,
        result: null,
        error: null
      };
      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [workflowId, WORKFLOW_TYPES.BENCHMARK_RUN, WORKFLOW_STATUS.PROCESSING, JSON.stringify(context), headId]
      );
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [patchId, workflowId, senderId, JSON.stringify([{ path: 'workflow', op: 'set', value: context }]), hashJson(context)]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.PROCESSING, 'Benchmark queued', hashJson(context)]
      );
      await client.query(
        `INSERT INTO intents (id, workflow_id, sender_id, type, payload_json, parent_head_id, status, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [uuid(), workflowId, senderId, INTENT_TYPES.BENCHMARK_TRANSACTION_RUN, JSON.stringify({ benchmarkId: workflowId, options }), headId, INTENT_STATUS.PENDING, `benchmark.run:${workflowId}`]
      );
      await this._insertArtifact(client, workflowId, 'benchmark.summary', 1, this._buildBenchmarkSummary({ workflowId, status: WORKFLOW_STATUS.PROCESSING, context }));
      await this._insertEvent(client, workflowId, EVENT_TYPES.HEAD_UPDATED, { workflowId, headId, summary: 'Benchmark queued' });
      return { benchmarkId: workflowId, workflowId, headId };
    });
  }

  async updateBenchmarkWorkflow({ benchmarkId, status, result = null, error = null, summary = null, committedBy = 'benchmark-worker' }) {
    return withTransaction(async (client) => {
      const workflowRow = (await client.query(`SELECT * FROM workflows WHERE id = $1 FOR UPDATE`, [benchmarkId])).rows[0];
      if (!workflowRow) throw new Error('Benchmark workflow not found');
      const nextContext = {
        ...(workflowRow.context_json || {}),
        status,
        completedAt: ['completed', 'failed'].includes(status) ? new Date().toISOString() : null,
        result,
        error
      };
      const nextStatus = status === 'completed'
        ? WORKFLOW_STATUS.COMPLETED
        : status === 'failed'
          ? WORKFLOW_STATUS.FAILED
          : WORKFLOW_STATUS.PROCESSING;
      const patchId = uuid();
      const headId = uuid();
      const stateHash = hashJson({ workflowId: benchmarkId, status: nextStatus, context: nextContext });
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [patchId, benchmarkId, committedBy, workflowRow.current_head_id, JSON.stringify([{ path: 'context.benchmark', op: 'set', value: nextContext }]), stateHash]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [headId, benchmarkId, workflowRow.current_head_id, committedBy, nextStatus, summary || `Benchmark ${status}`, stateHash]
      );
      await client.query(
        `UPDATE workflows SET current_head_id = $2, status = $3, context_json = $4, updated_at = NOW() WHERE id = $1`,
        [benchmarkId, headId, nextStatus, JSON.stringify(nextContext)]
      );
      const summaryVersion = await this._nextArtifactVersion(client, benchmarkId, 'benchmark.summary');
      await this._insertArtifact(client, benchmarkId, 'benchmark.summary', summaryVersion, this._buildBenchmarkSummary({
        workflowId: benchmarkId,
        status: nextStatus,
        context: nextContext
      }));
      await this._insertEvent(client, benchmarkId, EVENT_TYPES.ARTIFACT_UPDATED, { workflowId: benchmarkId, artifactType: 'benchmark.summary', version: summaryVersion });
      await this._insertEvent(client, benchmarkId, EVENT_TYPES.HEAD_UPDATED, { workflowId: benchmarkId, headId, status: nextStatus, summary: summary || `Benchmark ${status}` });
      return { benchmarkId, workflowId: benchmarkId, status, result, error };
    });
  }

  async listWorkflows() {
    const { rows } = await getPool().query(
      `SELECT w.*, a.name AS account_name, a.email AS account_email, a.balance_cents, a.credit_score
       FROM workflows w
       LEFT JOIN accounts a ON a.id = w.account_id
       ORDER BY w.updated_at DESC`
    );
    return rows;
  }

  async getWorkflow(workflowId) {
    const { rows } = await getPool().query(
      `SELECT w.*, a.name AS account_name, a.email AS account_email, a.balance_cents, a.credit_score
       FROM workflows w LEFT JOIN accounts a ON a.id = w.account_id WHERE w.id = $1`,
      [workflowId]
    );
    const workflow = rows[0] || null;
    if (!workflow) return null;
    const [artifacts, notes, history, schedules] = await Promise.all([
      this.getArtifacts(workflowId),
      this.getNotes(workflowId),
      this.getHeads(workflowId),
      this.getSchedules(workflowId)
    ]);
    return { ...workflow, artifacts, notes, history, schedules };
  }

  async getWorkflowObserverSnapshot(workflowId) {
    const workflow = await this.getWorkflow(workflowId);
    if (!workflow) return null;
    const [intents, claims, events] = await Promise.all([
      this.getIntents(workflowId),
      this.getClaims(workflowId),
      this.getEvents(workflowId)
    ]);
    return {
      workflow,
      intents,
      claims,
      events,
      context: workflow.context_json || {},
      sessionRecords: workflow.context_json?.sessionRecords || [],
      sharedDocs: workflow.context_json?.sharedDocs || [],
      references: workflow.context_json?.references || []
    };
  }

  async getArtifacts(workflowId) {
    const { rows } = await getPool().query(
      `SELECT DISTINCT ON (type) * FROM artifacts WHERE workflow_id = $1 ORDER BY type, version DESC`,
      [workflowId]
    );
    return rows;
  }

  async getArtifactByType(workflowId, type) {
    const { rows } = await getPool().query(
      `SELECT * FROM artifacts WHERE workflow_id = $1 AND type = $2 ORDER BY version DESC LIMIT 1`,
      [workflowId, type]
    );
    return rows[0] || null;
  }

  async getHeads(workflowId) {
    const { rows } = await getPool().query(
      `SELECT * FROM heads WHERE workflow_id = $1 ORDER BY created_at DESC`,
      [workflowId]
    );
    return rows;
  }

  async getNotes(workflowId) {
    const { rows } = await getPool().query(
      `SELECT * FROM notes WHERE workflow_id = $1 ORDER BY created_at ASC`,
      [workflowId]
    );
    return rows;
  }

  async getSchedules(workflowId) {
    const { rows } = await getPool().query(
      `SELECT * FROM schedules WHERE workflow_id = $1 ORDER BY created_at DESC`,
      [workflowId]
    );
    return rows;
  }

  async getIntents(workflowId) {
    const { rows } = await getPool().query(
      `SELECT * FROM intents WHERE workflow_id = $1 ORDER BY created_at DESC`,
      [workflowId]
    );
    return rows;
  }

  async getClaims(workflowId) {
    const { rows } = await getPool().query(
      `SELECT c.*, i.type AS intent_type, i.workflow_id
       FROM claims c
       JOIN intents i ON i.id = c.intent_id
       WHERE i.workflow_id = $1
       ORDER BY c.created_at DESC`,
      [workflowId]
    );
    return rows;
  }

  async getEvents(workflowId, limit = 80) {
    const { rows } = await getPool().query(
      `SELECT * FROM events WHERE workflow_id = $1 ORDER BY id DESC LIMIT $2`,
      [workflowId, limit]
    );
    return rows;
  }

  async listClaimableIntents() {
    const { rows } = await getPool().query(
      `SELECT i.*
       FROM intents i
       LEFT JOIN claims c ON c.intent_id = i.id AND c.status = 'active' AND c.lease_until > NOW()
       WHERE i.status = 'pending'
         AND (i.not_before_at IS NULL OR i.not_before_at <= NOW())
         AND c.id IS NULL
       ORDER BY i.created_at ASC
       LIMIT 10`
    );
    return rows;
  }

  async claimIntent(intentId, observerId, leaseMs = 15000) {
    return withTransaction(async (client) => {
      const { rows } = await client.query(
        `SELECT * FROM intents WHERE id = $1 FOR UPDATE`,
        [intentId]
      );
      const intent = rows[0];
      if (!intent || intent.status !== 'pending') return null;
      const { rows: activeClaims } = await client.query(
        `SELECT * FROM claims WHERE intent_id = $1 AND status = 'active' AND lease_until > NOW()`,
        [intentId]
      );
      if (activeClaims.length) return null;
      const claimId = uuid();
      await client.query(
        `INSERT INTO claims (id, intent_id, observer_id, lease_until, status)
         VALUES ($1, $2, $3, NOW() + ($4 || ' milliseconds')::interval, 'active')`,
        [claimId, intentId, observerId, leaseMs]
      );
      await client.query(`UPDATE intents SET status='claimed', updated_at=NOW() WHERE id = $1`, [intentId]);
      return { claimId, intent };
    });
  }

  async markIntent(intentId, status) {
    await withTransaction(async (client) => {
      const { rows } = await client.query(`UPDATE intents SET status = $2, updated_at = NOW() WHERE id = $1 RETURNING workflow_id, type`, [intentId, status]);
      const intent = rows[0];
      if (intent) {
        await this._insertEvent(client, intent.workflow_id, EVENT_TYPES.INTENT_STATUS, { intentId, status, intentType: intent.type, workflowId: intent.workflow_id });
      }
    });
  }

  async releaseClaim(claimId, status = 'released') {
    await getPool().query(`UPDATE claims SET status = $2 WHERE id = $1`, [claimId, status]);
  }

  async appendNote({ workflowId, authorId, message }) {
    return withTransaction(async (client) => {
      await client.query(`INSERT INTO notes (id, workflow_id, author_id, message) VALUES ($1, $2, $3, $4)`, [uuid(), workflowId, authorId, message]);
      const version = await this._nextArtifactVersion(client, workflowId, 'workflow.notes');
      const notes = (await client.query(`SELECT * FROM notes WHERE workflow_id=$1 ORDER BY created_at ASC`, [workflowId])).rows;
      await this._insertArtifact(client, workflowId, 'workflow.notes', version, { notes });
      await this._insertEvent(client, workflowId, EVENT_TYPES.ARTIFACT_UPDATED, { workflowId, artifactType: 'workflow.notes', version });
      await this._insertEvent(client, workflowId, EVENT_TYPES.NOTE_ADDED, { workflowId, message, authorId });
      await this._touchWorkflow(client, workflowId);
    });
  }

  async createIntent({ workflowId, senderId, type, payload, parentHeadId, notBeforeAt, idempotencyKey }) {
    const id = uuid();
    const finalIdempotencyKey = idempotencyKey || `${type}:${id}`;
    const { rows } = await getPool().query(
      `INSERT INTO intents (id, workflow_id, sender_id, type, payload_json, parent_head_id, status, idempotency_key, not_before_at)
       VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7, $8)
       ON CONFLICT (idempotency_key)
       DO UPDATE SET updated_at = intents.updated_at
       RETURNING id`,
      [id, workflowId, senderId, type, JSON.stringify(payload || {}), parentHeadId, finalIdempotencyKey, notBeforeAt || null]
    );
    return rows[0]?.id || id;
  }

  async createSchedule({ workflowId, type, targetIntentType, payload, runAt, retryPolicy, createdBy }) {
    const { rows } = await getPool().query(
      `INSERT INTO schedules (workflow_id, type, target_intent_type, payload_json, run_at, retry_policy_json, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING *`,
      [workflowId, type, targetIntentType, JSON.stringify(payload || {}), runAt || null, retryPolicy ? JSON.stringify(retryPolicy) : null, createdBy]
    );
    return rows[0];
  }

  async findDueSchedules() {
    const { rows } = await getPool().query(
      `SELECT * FROM schedules WHERE status = 'active' AND run_at IS NOT NULL AND run_at <= NOW() ORDER BY run_at ASC LIMIT 20`
    );
    return rows;
  }

  async materializeSchedule(schedule) {
    return withTransaction(async (client) => {
      const { rows: scheduleRows } = await client.query(
        `SELECT * FROM schedules WHERE id = $1 FOR UPDATE`,
        [schedule.id]
      );
      const currentSchedule = scheduleRows[0];
      if (!currentSchedule || currentSchedule.status !== 'active' || (currentSchedule.run_at && new Date(currentSchedule.run_at) > new Date())) {
        return null;
      }

      const runId = uuid();
      const intentId = uuid();

      // Create the intent FIRST so the foreign key exists
      const { rows: wfRows } = await client.query(`SELECT current_head_id FROM workflows WHERE id = $1`, [currentSchedule.workflow_id]);
      const parentHeadId = wfRows[0]?.current_head_id || null;
      await client.query(
        `INSERT INTO intents (id, workflow_id, sender_id, type, payload_json, parent_head_id, status, idempotency_key)
         VALUES ($1, $2, 'scheduler-worker', $3, $4, $5, 'pending', $6)`,
        [intentId, currentSchedule.workflow_id, currentSchedule.target_intent_type, currentSchedule.payload_json, parentHeadId, `schedule:${currentSchedule.id}:${currentSchedule.attempts_made + 1}`]
      );

      // Then create the schedule_run with the valid foreign key reference
      await client.query(
        `INSERT INTO schedule_runs (id, schedule_id, attempt_number, eligible_at, started_at, finished_at, status, generated_intent_id)
         VALUES ($1, $2, $3, NOW(), NOW(), NOW(), 'succeeded', $4)`,
        [runId, currentSchedule.id, currentSchedule.attempts_made + 1, intentId]
      );
      await client.query(
        `UPDATE schedules SET status='completed', attempts_made = attempts_made + 1, updated_at=NOW() WHERE id = $1`,
        [currentSchedule.id]
      );
      await this._insertEvent(client, currentSchedule.workflow_id, EVENT_TYPES.SCHEDULE_STATUS, { workflowId: currentSchedule.workflow_id, scheduleId: currentSchedule.id, status: 'completed' });
      return intentId;
    });
  }

  async commitWorkflowUpdate({ workflowId, parentHeadId, committedBy, status, summary, context, changes, eventType = EVENT_TYPES.HEAD_UPDATED, eventPayload = {} }) {
    return withTransaction(async (client) => {
      const workflowRow = (await client.query(`SELECT * FROM workflows WHERE id = $1 FOR UPDATE`, [workflowId])).rows[0];
      if (!workflowRow) throw new Error('Workflow not found');
      if ((workflowRow.current_head_id || null) !== (parentHeadId || null)) {
        throw new Error('Stale parent head');
      }
      const patchId = uuid();
      const headId = uuid();
      const stateHash = hashJson({ workflowId, status, context, changes });
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [patchId, workflowId, committedBy, parentHeadId, JSON.stringify(changes || []), stateHash]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [headId, workflowId, parentHeadId, committedBy, status, summary, stateHash]
      );
      await client.query(
        `UPDATE workflows SET current_head_id = $2, status = $3, context_json = $4, updated_at = NOW() WHERE id = $1`,
        [workflowId, headId, status, JSON.stringify(context)]
      );
      const nextVersion = await this._nextArtifactVersion(client, workflowId, 'workflow.summary');
      await this._insertArtifact(client, workflowId, 'workflow.summary', nextVersion, await this._buildSummaryArtifact(client, workflowId, { headId, status, context }));
      await this._insertEvent(client, workflowId, EVENT_TYPES.ARTIFACT_UPDATED, { workflowId, artifactType: 'workflow.summary', version: nextVersion });
      const timelineVersion = await this._nextArtifactVersion(client, workflowId, 'workflow.timeline');
      const timelineRows = (await client.query(`SELECT * FROM heads WHERE workflow_id = $1 ORDER BY created_at ASC`, [workflowId])).rows;
      await this._insertArtifact(client, workflowId, 'workflow.timeline', timelineVersion, { entries: timelineRows.map((row) => ({ id: row.id, status: row.status, summary: row.summary, createdAt: row.created_at })) });
      await this._insertEvent(client, workflowId, EVENT_TYPES.ARTIFACT_UPDATED, { workflowId, artifactType: 'workflow.timeline', version: timelineVersion });
      await this._insertEvent(client, workflowId, eventType, { workflowId, headId, status, summary, ...eventPayload });
      return headId;
    });
  }

  async _buildSummaryArtifact(client, workflowId, override) {
    let wf;
    if (override) {
      const row = (await client.query(
        `SELECT w.*, a.name account_name, a.email account_email, a.balance_cents, a.credit_score
         FROM workflows w LEFT JOIN accounts a ON a.id = w.account_id WHERE w.id = $1`, [workflowId]
      )).rows[0];
      wf = { ...row, current_head_id: override.headId, status: override.status, context_json: override.context };
    } else {
      wf = (await client.query(
        `SELECT w.*, a.name account_name, a.email account_email, a.balance_cents, a.credit_score
         FROM workflows w LEFT JOIN accounts a ON a.id = w.account_id WHERE w.id = $1`, [workflowId]
      )).rows[0];
    }
    const notes = (await client.query(`SELECT COUNT(*)::int AS count FROM notes WHERE workflow_id=$1`, [workflowId])).rows[0].count;
    return {
      workflowId,
      status: wf.status,
      currentHeadId: wf.current_head_id,
      account: {
        id: wf.account_id,
        name: wf.account_name,
        email: wf.account_email,
        balanceCents: wf.balance_cents,
        creditScore: wf.credit_score
      },
      context: wf.context_json,
      notesCount: notes,
      updatedAt: wf.updated_at
    };
  }

  async _nextArtifactVersion(client, workflowId, type) {
    const { rows } = await client.query(`SELECT COALESCE(MAX(version),0)+1 AS next FROM artifacts WHERE workflow_id=$1 AND type=$2`, [workflowId, type]);
    return rows[0].next;
  }

  _buildBenchmarkSummary({ workflowId, status, context }) {
    return {
      benchmarkId: workflowId,
      workflowId,
      benchmarkType: context.benchmarkType || 'transaction-benchmark',
      status,
      startedAt: context.startedAt || null,
      completedAt: context.completedAt || null,
      timedOut: context.result?.timedOut || false,
      options: context.options || {},
      result: context.result || null,
      error: context.error || null
    };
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

  async _touchWorkflow(client, workflowId) {
    await client.query(`UPDATE workflows SET updated_at=NOW() WHERE id=$1`, [workflowId]);
  }

  async findGridStorageWorkflow(storageKey) {
    const { rows } = await getPool().query(
      `SELECT * FROM workflows
       WHERE type = $1 AND context_json->>'storageKey' = $2
       ORDER BY created_at DESC
       LIMIT 1`,
      [WORKFLOW_TYPES.GRID_STORAGE, storageKey]
    );
    return rows[0] || null;
  }

  async listGridStorageWorkflows(limit = 20) {
    const safeLimit = Math.max(1, Math.min(Number(limit || 20), 100));
    const { rows } = await getPool().query(
      `SELECT id, type, status, context_json, created_at, updated_at
       FROM workflows
       WHERE type = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [WORKFLOW_TYPES.GRID_STORAGE, safeLimit]
    );
    return rows;
  }

  async findGridStorageBinding(bindingKey) {
    await this.ensureSchema();
    const indexed = (await getPool().query(
      `SELECT *
         FROM storage_bindings
        WHERE binding_key = $1
        ORDER BY created_at DESC
        LIMIT 1`,
      [bindingKey]
    )).rows[0];
    if (indexed) return indexed;
    const legacy = (await getPool().query(
      `SELECT *
         FROM workflows
        WHERE type = $1
          AND context_json->>'kind' = 'grid_storage_binding'
          AND context_json->>'bindingKey' = $2
        ORDER BY created_at DESC
        LIMIT 1`,
      [WORKFLOW_TYPES.KV_BINDING, bindingKey]
    )).rows[0];
    if (!legacy) return null;
    const access = legacy.context_json?.access || {};
    const metadata = legacy.context_json?.metadata || {};
    const backfilled = (await getPool().query(
      `INSERT INTO storage_bindings (
         binding_key, storage_key, storage_workflow_id, binding_workflow_id, name, access_json, metadata_json, created_by, status
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active')
       ON CONFLICT (binding_key) DO UPDATE
         SET storage_key = EXCLUDED.storage_key,
             storage_workflow_id = EXCLUDED.storage_workflow_id,
             binding_workflow_id = EXCLUDED.binding_workflow_id,
             name = EXCLUDED.name,
             access_json = EXCLUDED.access_json,
             metadata_json = EXCLUDED.metadata_json,
             created_by = EXCLUDED.created_by,
             updated_at = NOW()
       RETURNING *`,
      [
        bindingKey,
        legacy.context_json?.storageKey,
        (await this.findGridStorageWorkflow(legacy.context_json?.storageKey || ''))?.id || null,
        legacy.id,
        legacy.context_json?.name || '',
        JSON.stringify(access),
        JSON.stringify(metadata),
        legacy.context_json?.createdBy || 'grid-storage-binding'
      ]
    )).rows[0];
    return backfilled || null;
  }

  async listGridStorageBindings(limit = 20) {
    await this.ensureSchema();
    const safeLimit = Math.max(1, Math.min(Number(limit || 20), 100));
    const { rows } = await getPool().query(
      `SELECT *
         FROM storage_bindings
        ORDER BY created_at DESC
        LIMIT $1`,
      [safeLimit]
    );
    return rows;
  }

  async createGridStorageWorkflow({
    senderId = 'grid-storage',
    storageKey,
    stateHash,
    fileName = 'upload.bin',
    contentType = 'application/octet-stream',
    byteLength = 0,
    access = {},
    graph = {},
    preview = {},
    storage = {},
    visual = {},
    overlay = {},
    ingest = {}
  }) {
    return withTransaction(async (client) => {
      const existing = (await client.query(
        `SELECT id, current_head_id
         FROM workflows
         WHERE type = $1 AND context_json->>'storageKey' = $2
         ORDER BY created_at DESC
         LIMIT 1`,
        [WORKFLOW_TYPES.GRID_STORAGE, storageKey]
      )).rows[0];
      if (existing) {
        return { workflowId: existing.id, headId: existing.current_head_id, storageKey, reused: true };
      }

      const workflowId = uuid();
      const patchId = uuid();
      const headId = uuid();
      const context = {
        storageKey,
        stateHash,
        fileName,
        contentType,
        byteLength,
        access,
        graph: {
          stats: graph.stats || {},
          generatorCount: graph.generators?.length || 0,
          compressedPointCount: graph.compressedPoints?.length || 0,
          uniqueChunkCount: graph.stats?.uniqueChunkCount || 0,
          chunkCount: graph.stats?.chunkCount || 0
        },
        preview,
        visual,
        storage,
        overlay,
        ingest,
        uploadedAt: new Date().toISOString()
      };

      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [workflowId, WORKFLOW_TYPES.GRID_STORAGE, WORKFLOW_STATUS.COMPLETED, JSON.stringify(context), headId]
      );
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [patchId, workflowId, senderId, JSON.stringify([{ path: 'gridStorage', op: 'set', value: context }]), hashJson(context)]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.COMPLETED, `Stored ${fileName} as ${storageKey}`, hashJson(context)]
      );

      await this._insertArtifact(client, workflowId, 'grid.storage.manifest', 1, {
        workflowId,
        storageKey,
        stateHash,
        fileName,
        contentType,
        byteLength,
        access,
        preview,
        storage,
        graph: {
          stats: graph.stats || {},
          generatorSample: (graph.generators || []).slice(0, 32)
        },
        overlay,
        ingest
      });
      await this._insertArtifact(client, workflowId, 'grid.storage.graph', 1, {
        storageKey,
        stateHash,
        compressedPoints: graph.compressedPoints || [],
        generators: (graph.generators || []).slice(0, 64),
        relativeLattice: graph.relativeLattice || null,
        chunks: graph.chunks || [],
        uniqueChunks: graph.uniqueChunks || [],
        stats: graph.stats || {}
      });
      await this._insertArtifact(client, workflowId, 'grid.storage.visual', 1, {
        storageKey,
        stateHash,
        fileName,
        contentType,
        visual
      });
      await this._insertArtifact(client, workflowId, 'grid.storage.overlay', 1, {
        storageKey,
        stateHash,
        fileName,
        contentType,
        overlay,
        ingest
      });
      await this._insertEvent(client, workflowId, EVENT_TYPES.ARTIFACT_UPDATED, {
        workflowId,
        artifactType: 'grid.storage.manifest',
        version: 1
      });
      await this._insertEvent(client, workflowId, EVENT_TYPES.ARTIFACT_UPDATED, {
        workflowId,
        artifactType: 'grid.storage.graph',
        version: 1
      });
      await this._insertEvent(client, workflowId, EVENT_TYPES.ARTIFACT_UPDATED, {
        workflowId,
        artifactType: 'grid.storage.visual',
        version: 1
      });
      await this._insertEvent(client, workflowId, EVENT_TYPES.ARTIFACT_UPDATED, {
        workflowId,
        artifactType: 'grid.storage.overlay',
        version: 1
      });
      await this._insertEvent(client, workflowId, EVENT_TYPES.HEAD_UPDATED, {
        workflowId,
        headId,
        summary: `Grid storage created for ${fileName}`,
        storageKey
      });
      return { workflowId, headId, storageKey, reused: false };
    });
  }

  async createGridStorageBinding({
    senderId = 'grid-storage-binding',
    bindingKey,
    storageKey,
    name = '',
    access = {},
    metadata = {}
  }) {
    await this.ensureSchema();
    return withTransaction(async (client) => {
      await client.query(`SELECT pg_advisory_xact_lock(hashtext($1))`, [bindingKey]);
      const existing = (await client.query(
        `SELECT *
           FROM storage_bindings
          WHERE binding_key = $1
          ORDER BY created_at DESC
          LIMIT 1`,
        [bindingKey]
      )).rows[0];
      if (existing) {
        return {
          workflowId: existing.binding_workflow_id,
          headId: null,
          bindingKey,
          storageKey: existing.storage_key,
          reused: true
        };
      }

      const storageWorkflow = (await client.query(
        `SELECT id
           FROM workflows
          WHERE type = $1 AND context_json->>'storageKey' = $2
          ORDER BY created_at DESC
          LIMIT 1`,
        [WORKFLOW_TYPES.GRID_STORAGE, storageKey]
      )).rows[0];
      if (!storageWorkflow) {
        throw new Error(`Grid storage workflow not found for storage key ${storageKey}`);
      }

      const workflowId = uuid();
      const patchId = uuid();
      const headId = uuid();
      const context = {
        kind: 'grid_storage_binding',
        bindingKey,
        storageKey,
        name,
        access,
        metadata,
        createdBy: senderId,
        createdAt: new Date().toISOString()
      };

      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [workflowId, WORKFLOW_TYPES.KV_BINDING, WORKFLOW_STATUS.COMPLETED, JSON.stringify(context), headId]
      );
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [patchId, workflowId, senderId, JSON.stringify([{ path: 'gridStorageBinding', op: 'set', value: context }]), hashJson(context)]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.COMPLETED, `Bound ${storageKey} as ${bindingKey}`, hashJson(context)]
      );

      await this._insertArtifact(client, workflowId, 'grid.storage.binding', 1, {
        workflowId,
        bindingKey,
        storageKey,
        name,
        access,
        metadata
      });
      await this._insertEvent(client, workflowId, EVENT_TYPES.ARTIFACT_UPDATED, {
        workflowId,
        artifactType: 'grid.storage.binding',
        version: 1
      });
      await this._insertEvent(client, workflowId, EVENT_TYPES.HEAD_UPDATED, {
        workflowId,
        headId,
        summary: `Grid storage binding created for ${storageKey}`,
        bindingKey,
        storageKey
      });
      await client.query(
        `INSERT INTO storage_bindings (
           binding_key, storage_key, storage_workflow_id, binding_workflow_id, name, access_json, metadata_json, created_by, status
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'active')`,
        [
          bindingKey,
          storageKey,
          storageWorkflow.id,
          workflowId,
          name,
          JSON.stringify(access || {}),
          JSON.stringify(metadata || {}),
          senderId
        ]
      );
      return { workflowId, headId, bindingKey, storageKey, reused: false };
    });
  }


  async createChannelDemoWorkflow({ senderId = 'channel-demo', channelName = 'shared-grid-channel' } = {}) {
    return withTransaction(async (client) => {
      const workflowId = uuid();
      const patchId = uuid();
      const headId = uuid();
      const context = {
        channelName,
        messages: [],
        projections: { raw: [], customer: [], ops: [], audit: [] },
        lastMessage: null
      };
      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, 'channel_demo', $2, NULL, $3, $4)`,
        [workflowId, WORKFLOW_STATUS.PROCESSING, JSON.stringify(context), headId]
      );
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [patchId, workflowId, senderId, JSON.stringify([{ path: 'channel', op: 'set', value: context }]), hashJson(context)]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.PROCESSING, 'Channel demo created', hashJson(context)]
      );
      await this._insertArtifact(client, workflowId, 'channel.summary', 1, { workflowId, channelName, projections: context.projections });
      await this._insertEvent(client, workflowId, EVENT_TYPES.CHANNEL_MESSAGE, {
        workflowId,
        channelName,
        mode: 'created',
        status: 'ready',
        summary: 'Channel demo created',
        customerMessage: `Channel ${channelName} is ready`
      });
      return { workflowId, headId, channelName };
    });
  }

  async publishChannelMessage({ workflowId, senderId, audience = 'all', body, tags = [] }) {
    return withTransaction(async (client) => {
      const workflowRow = (await client.query(`SELECT * FROM workflows WHERE id = $1 FOR UPDATE`, [workflowId])).rows[0];
      if (!workflowRow) throw new Error('Workflow not found');
      const context = workflowRow.context_json || {};
      const messages = Array.isArray(context.messages) ? context.messages.slice() : [];
      const message = { id: uuid(), senderId, audience, body, tags, createdAt: new Date().toISOString() };
      messages.push(message);
      const projections = {
        raw: messages,
        customer: messages.filter((m) => ['all', 'customer'].includes(m.audience)).map((m) => ({ senderId: m.senderId, body: m.body })),
        ops: messages.filter((m) => ['all', 'ops'].includes(m.audience)).map((m) => ({ senderId: m.senderId, body: m.body, tags: m.tags })),
        audit: messages.map((m) => ({ ...m, redactedBody: m.body.replace(/[A-Za-z0-9]/g, '•') }))
      };
      const next = { ...context, messages, projections, lastMessage: message };
      const headId = uuid();
      const patchId = uuid();
      const stateHash = hashJson(next);
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash) VALUES ($1,$2,$3,$4,$5,$6)`,
        [patchId, workflowId, senderId, workflowRow.current_head_id, JSON.stringify([{ path: 'context.messages', op: 'append', value: message }]), stateHash]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [headId, workflowId, workflowRow.current_head_id, senderId, workflowRow.status || WORKFLOW_STATUS.PROCESSING, `Channel message from ${senderId}`, stateHash]
      );
      await client.query(`UPDATE workflows SET current_head_id=$2, context_json=$3, updated_at=NOW() WHERE id=$1`, [workflowId, headId, JSON.stringify(next)]);
      const version = await this._nextArtifactVersion(client, workflowId, 'channel.summary');
      await this._insertArtifact(client, workflowId, 'channel.summary', version, { workflowId, channelName: next.channelName, projections });
      await this._insertEvent(client, workflowId, EVENT_TYPES.CHANNEL_MESSAGE, { workflowId, message, projections });
      return { workflowId, headId, message, projections };
    });
  }

  async createChainWorkflow({ senderId = 'workflow-builder', name, input, steps, variables = {}, references = [], docs = [], metadata = {} }) {
    return withTransaction(async (client) => {
      const workflowId = uuid();
      const patchId = uuid();
      const headId = uuid();
      const context = {
        name,
        input,
        steps,
        variables: { input, ...variables },
        timeline: [],
        output: null,
        files: [],
        sessionRecords: [],
        references: Array.isArray(references) ? references : [],
        sharedDocs: Array.isArray(docs) ? docs : [],
        metadata: metadata && typeof metadata === 'object' ? metadata : {}
      };
      await client.query(`INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id) VALUES ($1, 'workflow_chain', $2, NULL, $3, $4)`,
        [workflowId, WORKFLOW_STATUS.PENDING, JSON.stringify(context), headId]);
      await client.query(`INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash) VALUES ($1,$2,$3,NULL,$4,$5)`,
        [patchId, workflowId, senderId, JSON.stringify([{ path: 'workflow', op: 'set', value: context }]), hashJson(context)]);
      await client.query(`INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash) VALUES ($1,$2,NULL,$3,$4,$5,$6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.PENDING, 'Workflow builder chain created', hashJson(context)]);
      await client.query(
        `INSERT INTO intents (id, workflow_id, sender_id, type, payload_json, parent_head_id, status, idempotency_key)
         VALUES ($1, $2, $3, $4, $5, $6, 'pending', $7)`,
        [uuid(), workflowId, senderId, INTENT_TYPES.CHAIN_RUN, JSON.stringify({ workflowId }), headId, `chain.run:${workflowId}`]
      );
      await this._insertArtifact(client, workflowId, 'builder.summary', 1, { workflowId, name, timeline: [], output: null, files: [] });
      await this._insertEvent(client, workflowId, EVENT_TYPES.HEAD_UPDATED, { workflowId, headId, summary: 'Workflow builder chain created' });
      return { workflowId, headId };
    });
  }

  async publishSystemEvent(type, payload) {
    await getPool().query(
      `INSERT INTO events (workflow_id, type, payload_json) VALUES (NULL, $1, $2)`,
      [type, JSON.stringify(payload)]
    );
  }

  async createAIScenario({ scenarioKey, type, context, instructions, senderId = 'system' }) {
    return withTransaction(async (client) => {
      const workflowId = uuid();
      const headId = uuid();
      const scenarioContext = {
        scenarioKey,
        type,
        context,
        instructions,
        learnings: [],
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [workflowId, type, WORKFLOW_STATUS.COMPLETED, JSON.stringify(scenarioContext), headId]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.COMPLETED, `Scenario ${scenarioKey} stored`, hashJson(scenarioContext)]
      );
      await this._insertArtifact(client, workflowId, 'scenario.definition', 1, { scenarioKey, type, context, instructions });
      await this._insertEvent(client, workflowId, EVENT_TYPES.SCENARIO_STORED, { scenarioKey, type });
      return { workflowId, headId, scenarioKey };
    });
  }

  async queryScenarioByKey(scenarioKey) {
    const { rows } = await getPool().query(
      `SELECT w.*, a.payload_json as scenario_data
       FROM workflows w
       LEFT JOIN artifacts a ON w.id = a.workflow_id AND a.type = 'scenario.definition' AND a.version = 1
       WHERE w.context_json->>'scenarioKey' = $1
       ORDER BY w.created_at DESC LIMIT 1`,
      [scenarioKey]
    );
    return rows[0] || null;
  }

  async createCodeAnalysisWorkflow({ codeId, filePath, code, senderId = 'code-analyzer' }) {
    return withTransaction(async (client) => {
      const workflowId = uuid();
      const headId = uuid();
      const context = {
        codeId,
        filePath,
        code,
        analysis: {
          functions: [],
          complexity: 0,
          issues: [],
          suggestions: []
        },
        status: 'analyzing'
      };
      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, 'code_analysis', $2, NULL, $3, $4)`,
        [workflowId, WORKFLOW_STATUS.PROCESSING, JSON.stringify(context), headId]
      );
      await client.query(
        `INSERT INTO patch_bundles (id, workflow_id, actor_id, parent_head_id, changes_json, state_hash) 
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [uuid(), workflowId, senderId, JSON.stringify([{ path: 'context', op: 'set', value: context }]), hashJson(context)]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.PROCESSING, `Analyzing ${filePath}`, hashJson(context)]
      );
      return { workflowId, headId, codeId };
    });
  }

  async storeGitHubRepo({ repoId, owner, repo, url, topics, description, senderId = 'github-ingestor' }) {
    return withTransaction(async (client) => {
      const workflowId = uuid();
      const headId = uuid();
      const context = {
        repoId,
        owner,
        repo,
        url,
        topics: topics || [],
        description,
        files: [],
        learnings: [],
        ingestedAt: new Date().toISOString()
      };
      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, 'github_repo', $2, NULL, $3, $4)`,
        [workflowId, WORKFLOW_STATUS.COMPLETED, JSON.stringify(context), headId]
      );
      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.COMPLETED, `GitHub repo ${owner}/${repo} ingested`, hashJson(context)]
      );
      await this._insertArtifact(client, workflowId, 'github.metadata', 1, { repoId, owner, repo, url, topics, description });
      await this._insertEvent(client, workflowId, EVENT_TYPES.GITHUB_INGESTED, { repoId, owner, repo });
      return { workflowId, headId, repoId };
    });
  }

  async createCodebaseAnalysis({ projectId, projectName, files, metadata = {}, senderId = 'codebase-analyzer' }) {
    return withTransaction(async (client) => {
      const workflowId = uuid();
      const headId = uuid();

      // Analyze each file to extract metadata
      const analyzedFiles = files.map((file, idx) => {
        const isText = /\.(js|ts|jsx|tsx|json|sql|md|py|java|cs|go|rb|php)$/.test(file.path);
        return {
          fileId: `file-${idx}`,
          path: file.path,
          size: file.content?.length || 0,
          language: this._detectLanguage(file.path),
          isText,
          functions: isText ? this._extractFunctions(file.content, file.path) : [],
          imports: isText ? this._extractImports(file.content, file.path) : [],
          complexity: isText ? this._estimateComplexity(file.content) : 0,
          linesOfCode: isText ? (file.content?.split('\n').length || 0) : 0
        };
      });

      const context = {
        projectId,
        projectName,
        fileCount: files.length,
        totalSize: files.reduce((sum, f) => sum + (f.content?.length || 0), 0),
        files: analyzedFiles,
        summary: {
          totalFunctions: analyzedFiles.reduce((sum, f) => sum + f.functions.length, 0),
          averageComplexity: analyzedFiles.reduce((sum, f) => sum + f.complexity, 0) / Math.max(analyzedFiles.length, 1),
          languages: [...new Set(analyzedFiles.map(f => f.language).filter(Boolean))]
        },
        metadata,
        analyzedAt: new Date().toISOString()
      };

      await client.query(
        `INSERT INTO workflows (id, type, status, account_id, context_json, current_head_id)
         VALUES ($1, $2, $3, NULL, $4, $5)`,
        [workflowId, WORKFLOW_TYPES.CODEBASE_ANALYSIS, WORKFLOW_STATUS.COMPLETED, JSON.stringify(context), headId]
      );

      await client.query(
        `INSERT INTO heads (id, workflow_id, parent_id, committed_by, status, summary, state_hash)
         VALUES ($1, $2, NULL, $3, $4, $5, $6)`,
        [headId, workflowId, senderId, WORKFLOW_STATUS.COMPLETED, `Codebase ${projectName} analyzed (${files.length} files)`, hashJson(context)]
      );

      // Store each file as a separate artifact for easy retrieval by fileId
      for (let i = 0; i < analyzedFiles.length; i++) {
        await this._insertArtifact(client, workflowId, `codebase.file.${i}`, 1, analyzedFiles[i]);
      }

      // Store overall codebase metadata
      await this._insertArtifact(client, workflowId, 'codebase.metadata', 1, context.summary);
      await this._insertArtifact(client, workflowId, 'codebase.structure', 1, {
        projectId,
        projectName,
        files: analyzedFiles.map(f => ({ fileId: f.fileId, path: f.path, language: f.language }))
      });

      await this._insertEvent(client, workflowId, EVENT_TYPES.CODEBASE_ANALYZED, { projectId, projectName, fileCount: files.length });

      return { workflowId, headId, projectId, fileCount: files.length };
    });
  }

  async queryCodebaseByProjectId(projectId) {
    const { rows } = await getPool().query(
      `SELECT w.*, a.payload_json as codebase_data
       FROM workflows w
       LEFT JOIN artifacts a ON w.id = a.workflow_id AND a.type = 'codebase.metadata' AND a.version = 1
       WHERE w.type = $1 AND w.context_json->>'projectId' = $2
       ORDER BY w.created_at DESC LIMIT 1`,
      [WORKFLOW_TYPES.CODEBASE_ANALYSIS, projectId]
    );
    return rows[0] || null;
  }

  async queryCodebaseFileById(projectId, fileId) {
    // Extract numeric index from fileId (e.g., "file-0" -> "0")
    const idx = fileId.split('-').pop();
    const { rows } = await getPool().query(
      `SELECT w.context_json, a.payload_json as file_data
       FROM workflows w
       LEFT JOIN artifacts a ON w.id = a.workflow_id AND a.type = $1 AND a.version = 1
       WHERE w.type = $2 AND w.context_json->>'projectId' = $3`,
      [`codebase.file.${idx}`, WORKFLOW_TYPES.CODEBASE_ANALYSIS, projectId]
    );
    if (!rows[0]) return null;
    return {
      projectId,
      fileId,
      ...rows[0].file_data
    };
  }

  _detectLanguage(filePath) {
    const ext = filePath.split('.').pop();
    const langMap = {
      'js': 'JavaScript', 'ts': 'TypeScript', 'jsx': 'JSX', 'tsx': 'TSX',
      'json': 'JSON', 'sql': 'SQL', 'md': 'Markdown', 'py': 'Python',
      'java': 'Java', 'cs': 'C#', 'go': 'Go', 'rb': 'Ruby', 'php': 'PHP'
    };
    return langMap[ext] || 'Unknown';
  }

  _extractFunctions(content, filePath) {
    if (!content) return [];
    const ext = filePath.split('.').pop();

    if (['js', 'ts', 'jsx', 'tsx'].includes(ext)) {
      const funcRegex = /(?:async\s+)?function\s+(\w+)|const\s+(\w+)\s*=|export\s+(?:async\s+)?function\s+(\w+)/g;
      const matches = [];
      let match;
      while ((match = funcRegex.exec(content))) {
        matches.push({ name: match[1] || match[2] || match[3] });
      }
      return matches.slice(0, 20); // Limit to first 20
    } else if (['py'].includes(ext)) {
      const funcRegex = /def\s+(\w+)/g;
      const matches = [];
      let match;
      while ((match = funcRegex.exec(content))) {
        matches.push({ name: match[1] });
      }
      return matches.slice(0, 20);
    }
    return [];
  }

  _extractImports(content, filePath) {
    if (!content) return [];
    const ext = filePath.split('.').pop();

    if (['js', 'ts', 'jsx', 'tsx'].includes(ext)) {
      const importRegex = /(?:import|require)\s+(?:{[^}]*}|['\"]([^'\"]+)['\"]|(\w+))/g;
      const imports = [];
      let match;
      while ((match = importRegex.exec(content))) {
        imports.push(match[1] || match[2]);
      }
      return [...new Set(imports)].slice(0, 15);
    } else if (['py'].includes(ext)) {
      const importRegex = /(?:from|import)\s+([a-zA-Z0-9_.]+)/g;
      const imports = [];
      let match;
      while ((match = importRegex.exec(content))) {
        imports.push(match[1]);
      }
      return [...new Set(imports)].slice(0, 15);
    }
    return [];
  }

  _estimateComplexity(content) {
    if (!content) return 0;
    const conditionals = (content.match(/if|else|switch|case/g) || []).length;
    const loops = (content.match(/for|while|map|filter/g) || []).length;
    const depth = Math.max(...(content.split('\n').map(line => (line.match(/[{(]/g) || []).length) || [0]));
    return Math.min(conditionals + loops + depth, 20); // Cap at 20
  }
}
