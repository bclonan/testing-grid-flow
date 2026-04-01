import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { v4 as uuid } from 'uuid';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DeterministicIntentSurfaceRuntime, RuntimeStore, SessionKernelRuntime, getPool, hashJson } from '@runtime-grid/core';
import { GridEngine } from '@runtime-grid/grid-engine';
import { EVENT_TYPES, INTENT_TYPES, SUBSCRIPTION_DESCRIPTIONS, SUBSCRIPTION_TYPES, WORKFLOW_STATUS, WORKFLOW_TYPES } from '@runtime-grid/contracts';
import { buildSessionKernelRouter } from './session-kernel-routes.js';
import { getBuilderBlockCatalog, getBuilderTemplates } from './builder-library.js';

const app = express();
const runtime = new RuntimeStore();
const sessionKernel = new SessionKernelRuntime(runtime);
const intentSurfaces = new DeterministicIntentSurfaceRuntime(runtime, { sessionKernel });
const grid = new GridEngine();
const port = Number(process.env.PORT || 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputsDir = path.resolve(__dirname, '../../../runtime-data/outputs');
await fs.mkdir(outputsDir, { recursive: true });
await sessionKernel.ensureSchema();
const activeStreamConnections = new Map();

// Simple UUID validation function
const validateUuid = (str) => {
  if (typeof str !== 'string') return false;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
};

app.use(cors({ origin: true }));
app.use(express.json({ limit: '1mb' }));
app.use('/api/session-kernel', buildSessionKernelRouter({ kernel: sessionKernel, validateUuid }));

// Async error wrapper
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};


function projectForView(view, payload) {
  if (!payload) return payload;
  if (view === 'customer') {
    return {
      workflowId: payload.workflowId,
      summary: payload.summary || (payload.mode === 'created' ? 'Channel ready' : undefined),
      status: payload.status || (payload.mode === 'created' ? 'ready' : undefined),
      message: payload.message?.body || payload.customerMessage || payload.summary || (payload.mode === 'created' ? `Channel ${payload.channelName || payload.workflowId} is ready` : undefined)
    };
  }
  if (view === 'ops') {
    return {
      workflowId: payload.workflowId,
      summary: payload.summary || (payload.mode === 'created' ? 'Channel demo created' : undefined),
      status: payload.status || (payload.mode === 'created' ? 'ready' : undefined),
      detail: payload.message || payload.eventPayload || payload
    };
  }
  if (view === 'audit') return { workflowId: payload.workflowId, type: payload.type || payload.eventType || 'event', payload };
  return payload;
}

function deriveIdempotencyKey(prefix, req) {
  return req.body.idempotencyKey || `${prefix}:${hashJson(req.body || {})}`;
}

function buildMachineRunIdempotencyKey(body = {}) {
  if (body.idempotencyKey) return String(body.idempotencyKey);
  return `machine.run:${String(body.machineId || 'default-machine')}:${hashJson({
    templateId: body.templateId || null,
    name: body.name || null,
    input: body.input || '',
    steps: Array.isArray(body.steps) ? body.steps : [],
    variables: body.variables && typeof body.variables === 'object' ? body.variables : {},
    references: Array.isArray(body.references) ? body.references : [],
    docs: Array.isArray(body.docs) ? body.docs : [],
    metadata: body.metadata && typeof body.metadata === 'object' ? body.metadata : {},
    scopeKey: body.scopeKey || null
  })}`;
}

async function findMachineRunByIdempotencyKey(idempotencyKey) {
  const { rows } = await getPool().query(
    `SELECT id, current_head_id, status
       FROM workflows
      WHERE type = 'workflow_chain'
        AND context_json->'metadata'->>'machineRunKey' = $1
      ORDER BY created_at DESC
      LIMIT 1`,
    [idempotencyKey]
  );
  return rows[0] || null;
}

function resolveMachineTemplate(templateId) {
  if (!templateId) return null;
  return getBuilderTemplates().find((template) => template.id === templateId) || null;
}

function buildMachineRunPayload(body = {}) {
  const template = resolveMachineTemplate(body.templateId);
  if (body.templateId && !template) {
    const error = new Error(`Unknown machine template "${body.templateId}"`);
    error.statusCode = 400;
    throw error;
  }

  const machineRunKey = buildMachineRunIdempotencyKey(body);
  const steps = Array.isArray(body.steps) && body.steps.length ? body.steps : (template?.steps || []);
  const metadata = {
    ...(template?.metadata || {}),
    ...(body.metadata && typeof body.metadata === 'object' ? body.metadata : {}),
    runMode: 'machine_run',
    machineId: body.machineId || 'default-machine',
    scopeKey: body.scopeKey || null,
    templateId: template?.id || null,
    machineRunKey,
    submittedVia: body.submittedVia || 'machine-runner'
  };

  return {
    machineRunKey,
    name: body.name || template?.name || 'Machine Run',
    input: body.input ?? template?.input ?? '',
    steps,
    senderId: body.senderId || body.machineId || 'machine-runner',
    variables: {
      ...(template?.variables && typeof template.variables === 'object' ? template.variables : {}),
      ...(body.variables && typeof body.variables === 'object' ? body.variables : {})
    },
    references: Array.isArray(body.references) ? body.references : [],
    docs: Array.isArray(body.docs) ? body.docs : [],
    metadata,
    template
  };
}

function summarizeMachineWorkflow(workflow) {
  const context = workflow?.context_json || {};
  return {
    workflowId: workflow.id,
    workflowType: workflow.type,
    machine: {
      machineId: context.metadata?.machineId || null,
      scopeKey: context.metadata?.scopeKey || null,
      machineRunKey: context.metadata?.machineRunKey || null,
      templateId: context.metadata?.templateId || null
    },
    status: workflow.status,
    projectionVersion: workflow.current_head_id,
    stateHash: hashJson(context || {}),
    summary: {
      title: context.name || 'Machine Run',
      status: workflow.status,
      output: context.output,
      files: Array.isArray(context.files) ? context.files.length : 0,
      sessionRecords: Array.isArray(context.sessionRecords) ? context.sessionRecords.length : 0,
      timelineSteps: Array.isArray(context.timeline) ? context.timeline.length : 0
    },
    context: {
      input: context.input,
      variables: context.variables || {},
      output: context.output,
      files: context.files || [],
      sessionRecords: context.sessionRecords || [],
      references: context.references || [],
      sharedDocs: context.sharedDocs || [],
      metadata: context.metadata || {},
      timeline: context.timeline || []
    },
    history: {
      heads: workflow.history || [],
      notes: workflow.notes || [],
      artifacts: workflow.artifacts || [],
      schedules: workflow.schedules || []
    },
    links: {
      workflow: `/api/workflows/${workflow.id}`,
      observe: `/api/machines/runs/${workflow.id}/observe`,
      affordances: `/api/machines/runs/${workflow.id}/affordances`,
      intentBase: `/api/machines/runs/${workflow.id}/intents`
    }
  };
}

function summarizeBenchmarkWorkflow(workflow) {
  const context = workflow?.context_json || {};
  return {
    benchmarkId: workflow.id,
    workflowId: workflow.id,
    workflowType: workflow.type,
    status: context.status || workflow.status,
    startedAt: context.startedAt || workflow.created_at,
    completedAt: context.completedAt || null,
    benchmarkType: context.benchmarkType || 'transaction-benchmark',
    options: context.options || {},
    result: context.result || null,
    error: context.error || null,
    links: {
      workflow: `/api/workflows/${workflow.id}`,
      benchmark: `/api/benchmarks/${workflow.id}`
    }
  };
}

function registerStreamConnection(req, meta = {}) {
  const connectionId = String(req.query.connectionId || uuid());
  activeStreamConnections.set(connectionId, {
    connectionId,
    workflowId: meta.workflowId || null,
    subscriptionType: meta.subscriptionType || SUBSCRIPTION_TYPES.FIREHOSE,
    workflowView: meta.workflowView || 'raw',
    requestedTypes: Array.isArray(meta.requestedTypes) ? meta.requestedTypes : [],
    observerId: String(req.query.observerId || ''),
    participantId: String(req.query.participantId || ''),
    remoteAddress: req.headers['x-forwarded-for'] || req.socket?.remoteAddress || req.ip || '',
    userAgent: String(req.headers['user-agent'] || ''),
    connectedAt: new Date().toISOString()
  });
  return connectionId;
}

function unregisterStreamConnection(connectionId) {
  if (!connectionId) return;
  activeStreamConnections.delete(connectionId);
}

function summarizeActiveStreams() {
  const connections = [...activeStreamConnections.values()].map((item) => ({
    ...item,
    ageSeconds: Math.max(0, Math.round((Date.now() - new Date(item.connectedAt).getTime()) / 1000))
  }));
  const bySubscriptionType = Object.values(connections.reduce((acc, item) => {
    const key = item.subscriptionType || SUBSCRIPTION_TYPES.FIREHOSE;
    acc[key] = acc[key] || { subscriptionType: key, count: 0 };
    acc[key].count += 1;
    return acc;
  }, {})).sort((a, b) => b.count - a.count);
  const byWorkflow = Object.values(connections.reduce((acc, item) => {
    const key = item.workflowId || 'global';
    if (!acc[key]) {
      acc[key] = {
        workflowId: item.workflowId,
        count: 0,
        views: new Set(),
        subscriptionTypes: new Set(),
        connectionIds: []
      };
    }
    acc[key].count += 1;
    if (item.workflowView) acc[key].views.add(item.workflowView);
    if (item.subscriptionType) acc[key].subscriptionTypes.add(item.subscriptionType);
    acc[key].connectionIds.push(item.connectionId);
    return acc;
  }, {})).map((item) => ({
    workflowId: item.workflowId,
    count: item.count,
    views: [...item.views].sort(),
    subscriptionTypes: [...item.subscriptionTypes].sort(),
    connectionIds: item.connectionIds
  })).sort((a, b) => b.count - a.count);

  return {
    activeConnections: connections.length,
    bySubscriptionType,
    byWorkflow,
    connections
  };
}

async function collectRuntimeMetrics() {
  const pool = getPool();
  const [
    tableCountsResult,
    workflowStatusResult,
    workflowTypeResult,
    dbSizeResult,
    dbConnectionsResult,
    relationSizesResult,
    recentActivityResult,
    sessionSubscriptionRows,
    recentWorkflowRows
  ] = await Promise.all([
    pool.query(`
      SELECT
        (SELECT COUNT(*) FROM workflows) AS workflows,
        (SELECT COUNT(*) FROM heads) AS heads,
        (SELECT COUNT(*) FROM intents) AS intents,
        (SELECT COUNT(*) FROM claims) AS claims,
        (SELECT COUNT(*) FROM patch_bundles) AS patch_bundles,
        (SELECT COUNT(*) FROM artifacts) AS artifacts,
        (SELECT COUNT(*) FROM events) AS events,
        (SELECT COUNT(*) FROM schedules) AS schedules,
        (SELECT COUNT(*) FROM notes) AS notes,
        (SELECT COUNT(*) FROM session_participants) AS session_participants,
        (SELECT COUNT(*) FROM session_subscriptions) AS session_subscriptions,
        (SELECT COUNT(*) FROM session_receipts) AS session_receipts,
        (SELECT COUNT(*) FROM session_checkpoints) AS session_checkpoints
    `),
    pool.query(`SELECT status, COUNT(*)::int AS count FROM workflows GROUP BY status ORDER BY count DESC, status ASC`),
    pool.query(`SELECT type, COUNT(*)::int AS count FROM workflows GROUP BY type ORDER BY count DESC, type ASC`),
    pool.query(`SELECT pg_database_size(current_database()) AS bytes, pg_size_pretty(pg_database_size(current_database())) AS pretty`),
    pool.query(`
      SELECT
        COUNT(*) FILTER (WHERE datname = current_database())::int AS active,
        current_setting('max_connections')::int AS max
      FROM pg_stat_activity
    `),
    pool.query(`
      SELECT
        c.relname AS table_name,
        pg_total_relation_size(c.oid) AS bytes,
        pg_size_pretty(pg_total_relation_size(c.oid)) AS pretty,
        COALESCE(s.n_live_tup, 0)::bigint AS estimated_rows
      FROM pg_class c
      LEFT JOIN pg_stat_user_tables s ON s.relid = c.oid
      WHERE c.relname = ANY($1)
      ORDER BY pg_total_relation_size(c.oid) DESC, c.relname ASC
    `, [[
      'workflows',
      'heads',
      'intents',
      'claims',
      'patch_bundles',
      'artifacts',
      'events',
      'schedules',
      'notes',
      'session_participants',
      'session_subscriptions',
      'session_receipts',
      'session_checkpoints'
    ]]),
    pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM events WHERE created_at > NOW() - INTERVAL '1 hour') AS events_last_hour,
        (SELECT COUNT(*)::int FROM events WHERE created_at > NOW() - INTERVAL '1 day') AS events_last_day,
        (SELECT COUNT(*)::int FROM workflows WHERE updated_at > NOW() - INTERVAL '1 hour') AS workflows_updated_last_hour,
        (SELECT COUNT(*)::int FROM intents WHERE created_at > NOW() - INTERVAL '1 hour') AS intents_created_last_hour,
        (SELECT COUNT(*)::int FROM intents WHERE status = 'pending') AS intents_pending,
        (SELECT COUNT(*)::int FROM intents WHERE status = 'claimed') AS intents_claimed,
        (SELECT COUNT(*)::int FROM intents WHERE status = 'failed') AS intents_failed,
        (SELECT COUNT(*)::int FROM session_subscriptions WHERE status = 'active') AS active_session_subscriptions
    `),
    pool.query(`
      SELECT
        workflow_id,
        observer_id,
        participant_id,
        connection_id,
        observer_kind,
        transport,
        view_name,
        scope_id,
        status,
        updated_at
      FROM session_subscriptions
      ORDER BY updated_at DESC
      LIMIT 30
    `),
    pool.query(`
      SELECT id, type, status, updated_at
      FROM workflows
      ORDER BY updated_at DESC
      LIMIT 20
    `)
  ]);

  const tableCounts = Object.fromEntries(Object.entries(tableCountsResult.rows[0] || {}).map(([key, value]) => [key, Number(value)]));
  const recentActivity = Object.fromEntries(Object.entries(recentActivityResult.rows[0] || {}).map(([key, value]) => [key, Number(value)]));
  const streams = summarizeActiveStreams();

  return {
    generatedAt: new Date().toISOString(),
    service: 'runtime-grid-api',
    process: {
      pid: process.pid,
      uptimeSeconds: Math.round(process.uptime()),
      memory: process.memoryUsage()
    },
    grid: {
      workflowAnchors: tableCounts.workflows || 0,
      activeWorkflowStreams: streams.byWorkflow.filter((item) => item.workflowId).length,
      activeStreamConnections: streams.activeConnections,
      activeSessionSubscriptions: recentActivity.active_session_subscriptions || 0,
      description: 'A workflow id is the shared grid anchor. Browsers, services, workers, and scoped observers attach to that anchor through connection-specific or observer-specific subscriptions.'
    },
    streams,
    database: {
      size: dbSizeResult.rows[0] || { bytes: 0, pretty: '0 bytes' },
      connections: dbConnectionsResult.rows[0] || { active: 0, max: 0 },
      tableCounts,
      workflowStatusCounts: workflowStatusResult.rows,
      workflowTypeCounts: workflowTypeResult.rows,
      recentActivity,
      relationSizes: relationSizesResult.rows,
      sessionSubscriptions: sessionSubscriptionRows.rows,
      recentWorkflows: recentWorkflowRows.rows
    }
  };
}

app.get('/', (_req, res) => {
  res.json({
    service: 'runtime-grid-api',
    ok: true,
    docsUrl: 'http://localhost:3003',
    builderUrl: 'http://localhost:3004',
    customerUrl: 'http://localhost:3001',
    bankOpsUrl: 'http://localhost:3002',
    healthUrl: '/health',
    summary: 'Intent-driven workflow runtime with deterministic intent surfaces, scoped workflow views, background orchestration, and block-based builder support.',
    keyEndpoints: [
      '/api/workflows',
      '/api/workflows/:id/affordances',
      '/api/runtime/metrics',
      '/api/builder/templates',
      '/api/builder/block-catalog',
      '/api/machines/templates',
      '/api/machines/runs',
      '/api/channel-demo/bootstrap',
      '/api/events/stream'
    ]
  });
});

app.get('/health', asyncHandler(async (_req, res) => {
  await getPool().query('SELECT 1');
  res.json({ ok: true });
}));

app.get('/api/runtime/metrics', asyncHandler(async (_req, res) => {
  res.json(await collectRuntimeMetrics());
}));

app.get('/api/accounts', asyncHandler(async (_req, res) => {
  res.json(await runtime.listAccounts());
}));

app.get('/api/workflows', asyncHandler(async (_req, res) => {
  res.json(await runtime.listWorkflows());
}));

app.get('/api/workflows/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  res.json(workflow);
}));

app.get('/api/workflows/:id/observer', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const snapshot = await runtime.getWorkflowObserverSnapshot(id);
  if (!snapshot) return res.status(404).json({ error: 'Not found' });
  res.json(snapshot);
}));

app.get('/api/workflows/:id/projection', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const projection = await intentSurfaces.getProjection({
    workflowId: id,
    observerId: String(req.query.observerId || ''),
    observerRole: String(req.query.observerRole || ''),
    participantId: String(req.query.participantId || ''),
    connectionId: String(req.query.connectionId || ''),
    view: String(req.query.view || '')
  });
  res.json(projection);
}));

app.get('/api/workflows/:id/intent-surface', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const intentSurface = await intentSurfaces.getIntentSurface({
    workflowId: id,
    observerId: String(req.query.observerId || ''),
    observerRole: String(req.query.observerRole || ''),
    participantId: String(req.query.participantId || ''),
    connectionId: String(req.query.connectionId || ''),
    view: String(req.query.view || '')
  });
  res.json(intentSurface);
}));

app.get('/api/workflows/:id/affordances', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const payload = await intentSurfaces.getCombined({
    workflowId: id,
    observerId: String(req.query.observerId || ''),
    observerRole: String(req.query.observerRole || ''),
    participantId: String(req.query.participantId || ''),
    connectionId: String(req.query.connectionId || ''),
    view: String(req.query.view || ''),
    includeHistory: ['1', 'true', 'yes'].includes(String(req.query.includeHistory || '').toLowerCase())
  });
  res.json(payload);
}));

app.post('/api/workflows/:id/intents/:intentKey', asyncHandler(async (req, res) => {
  const { id, intentKey } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const result = await intentSurfaces.executeIntent({
    workflowId: id,
    observerId: String(req.body.observerId || ''),
    observerRole: String(req.body.observerRole || ''),
    participantId: String(req.body.participantId || ''),
    connectionId: String(req.body.connectionId || ''),
    view: String(req.body.view || ''),
    intentKey,
    inputs: req.body.inputs || {},
    senderId: req.body.senderId || null,
    idempotencyKey: req.body.idempotencyKey || null
  });
  res.status(202).json(result);
}));

app.get('/api/workflows/:id/overlays', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  res.json(await grid.listOverlays(id));
}));

app.post('/api/transactions', asyncHandler(async (req, res) => {
  const { accountId, amount, merchant, scenario } = req.body;
  if (!accountId || typeof accountId !== 'string' || !accountId.trim()) {
    return res.status(400).json({ error: 'accountId is required and must be a non-empty UUID' });
  }

  // Validate UUID format
  if (!validateUuid(accountId.trim())) {
    return res.status(400).json({ error: 'accountId must be a valid UUID' });
  }

  const senderId = req.body.senderId || 'customer-web';
  const amountCents = Math.round(Number(amount) * 100);
  const result = await runtime.createTransactionWorkflow({
    accountId: accountId.trim(),
    amountCents,
    merchant,
    scenario,
    senderId
  });
  res.status(201).json(result);
}));

app.post('/api/workflows/:id/notes', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  const intentId = await runtime.createIntent({
    workflowId: id,
    senderId: req.body.senderId || 'bank-ops-web',
    type: INTENT_TYPES.REVIEW_ADD_NOTE,
    payload: { message: req.body.message },
    parentHeadId: workflow.current_head_id,
    idempotencyKey: deriveIdempotencyKey(`note:${id}`, req)
  });
  res.status(202).json({ intentId });
}));

app.post('/api/workflows/:id/manual-approve', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  const intentId = await runtime.createIntent({
    workflowId: id,
    senderId: req.body.senderId || 'bank-ops-web',
    type: INTENT_TYPES.REVIEW_OVERRIDE_APPROVE,
    payload: { reason: req.body.reason || '' },
    parentHeadId: workflow.current_head_id,
    idempotencyKey: deriveIdempotencyKey(`approve:${id}`, req)
  });
  res.status(202).json({ intentId });
}));

app.post('/api/workflows/:id/manual-reject', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  const intentId = await runtime.createIntent({
    workflowId: id,
    senderId: req.body.senderId || 'bank-ops-web',
    type: INTENT_TYPES.REVIEW_OVERRIDE_REJECT,
    payload: { reason: req.body.reason || '' },
    parentHeadId: workflow.current_head_id,
    idempotencyKey: deriveIdempotencyKey(`reject:${id}`, req)
  });
  res.status(202).json({ intentId });
}));

app.post('/api/workflows/:id/schedules', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const schedule = await runtime.createSchedule({
    workflowId: id,
    type: req.body.type || 'once',
    targetIntentType: req.body.targetIntentType,
    payload: req.body.payload || {},
    runAt: req.body.runAt,
    retryPolicy: req.body.retryPolicy || null,
    createdBy: req.body.createdBy || 'scheduler-web'
  });
  res.status(201).json(schedule);
}));

app.get('/api/subscriptions/types', asyncHandler(async (_req, res) => {
  res.json({
    types: Object.values(SUBSCRIPTION_TYPES).map((type) => ({
      type,
      description: SUBSCRIPTION_DESCRIPTIONS[type]
    })),
    eventTypes: Object.values(EVENT_TYPES)
  });
}));

app.get('/api/grid', asyncHandler(async (_req, res) => {
  const [dictionary, regions] = await Promise.all([grid.listDictionary(), grid.listRegions()]);
  res.json({ dictionary, regions });
}));

app.post('/api/grid/encode', asyncHandler(async (req, res) => {
  const text = String(req.body.text || '');
  const tokens = await grid.encodeText(text);
  const compressed = grid.compressTokens(tokens);
  res.json({
    input: text,
    tokens,
    compressed,
    stats: {
      tokenCount: tokens.length,
      compressedCount: compressed.length,
      reductionRatio: tokens.length ? Number((compressed.length / tokens.length).toFixed(3)) : 1
    }
  });
}));

app.post('/api/grid/decode', asyncHandler(async (req, res) => {
  const compressed = Array.isArray(req.body.compressed) ? req.body.compressed : null;
  const tokens = compressed ? grid.decompressTokens(compressed) : (Array.isArray(req.body.tokens) ? req.body.tokens : []);
  const text = await grid.decodeTokens(tokens);
  res.json({ text, tokenCount: tokens.length });
}));

app.post('/api/benchmarks/transaction', asyncHandler(async (req, res) => {
  const benchmarkId = uuid();
  const benchmark = await runtime.createBenchmarkWorkflow({
    benchmarkId,
    benchmarkType: 'transaction-benchmark',
    options: req.body || {},
    senderId: req.body.senderId || 'benchmark-api'
  });
  res.status(202).json({ benchmarkId: benchmark.benchmarkId, workflowId: benchmark.workflowId, status: 'running' });
}));

app.get('/api/benchmarks/:id', asyncHandler(async (req, res) => {
  if (!validateUuid(req.params.id)) {
    return res.status(400).json({ error: 'Invalid benchmark ID format' });
  }
  const workflow = await runtime.getWorkflow(req.params.id);
  if (!workflow || workflow.type !== WORKFLOW_TYPES.BENCHMARK_RUN) {
    return res.status(404).json({ error: 'Benchmark not found' });
  }
  res.json(summarizeBenchmarkWorkflow(workflow));
}));



app.post('/api/channel-demo/bootstrap', asyncHandler(async (req, res) => {
  const demo = await runtime.createChannelDemoWorkflow({ senderId: req.body.senderId || 'channel-demo', channelName: req.body.channelName || 'shared-grid-channel' });
  res.status(201).json(demo);
}));

app.post('/api/channel-demo/:workflowId/publish', asyncHandler(async (req, res) => {
  const { workflowId } = req.params;

  // Validate UUID format
  if (!validateUuid(workflowId)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const result = await runtime.publishChannelMessage({ workflowId, senderId: req.body.senderId || 'channel-demo', audience: req.body.audience || 'all', body: req.body.body || '', tags: Array.isArray(req.body.tags) ? req.body.tags : [] });
  res.status(201).json(result);
}));

app.get('/api/channel-demo/:workflowId', asyncHandler(async (req, res) => {
  const { workflowId } = req.params;

  // Validate UUID format
  if (!validateUuid(workflowId)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(workflowId);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  res.json({ workflowId: workflow.id, channelName: workflow.context_json?.channelName, projections: workflow.context_json?.projections || {}, messages: workflow.context_json?.messages || [] });
}));

app.get('/api/builder/templates', asyncHandler(async (_req, res) => {
  res.json({ templates: getBuilderTemplates() });
}));

app.get('/api/builder/block-catalog', asyncHandler(async (_req, res) => {
  res.json(getBuilderBlockCatalog());
}));

app.get('/api/machines/templates', asyncHandler(async (_req, res) => {
  const templates = getBuilderTemplates().map((template) => ({
    id: template.id,
    name: template.name,
    category: template.category,
    readiness: template.readiness,
    description: template.description,
    whenToUse: template.whenToUse,
    outcome: template.outcome,
    tags: template.tags || []
  }));
  res.json({ templates });
}));

app.post('/api/machines/runs', asyncHandler(async (req, res) => {
  const payload = buildMachineRunPayload(req.body || {});
  const existing = await findMachineRunByIdempotencyKey(payload.machineRunKey);
  if (existing) {
    return res.status(200).json({
      workflowId: existing.id,
      headId: existing.current_head_id,
      status: existing.status,
      reused: true,
      machineRunKey: payload.machineRunKey,
      links: {
        workflow: `/api/workflows/${existing.id}`,
        observe: `/api/machines/runs/${existing.id}/observe`,
        affordances: `/api/machines/runs/${existing.id}/affordances`
      }
    });
  }

  const workflow = await runtime.createChainWorkflow({
    senderId: payload.senderId,
    name: payload.name,
    input: payload.input,
    steps: payload.steps,
    variables: payload.variables,
    references: payload.references,
    docs: payload.docs,
    metadata: payload.metadata
  });
  res.status(202).json({
    ...workflow,
    status: 'pending',
    reused: false,
    machineRunKey: payload.machineRunKey,
    templateId: payload.template?.id || null,
    links: {
      workflow: `/api/workflows/${workflow.workflowId}`,
      observe: `/api/machines/runs/${workflow.workflowId}/observe`,
      affordances: `/api/machines/runs/${workflow.workflowId}/affordances`
    }
  });
}));

app.get('/api/machines/runs/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  res.json(summarizeMachineWorkflow(workflow));
}));

app.get('/api/machines/runs/:id/observe', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  res.json({
    resourceKind: 'machine_run',
    observer: {
      observerId: String(req.query.observerId || req.query.machineId || 'machine-observer'),
      role: String(req.query.observerRole || 'machine'),
      scopeKey: String(req.query.scopeKey || workflow.context_json?.metadata?.scopeKey || '')
    },
    projection: summarizeMachineWorkflow(workflow),
    intentSurface: {
      workflowId: workflow.id,
      observerId: String(req.query.observerId || req.query.machineId || 'machine-observer'),
      projectionVersion: workflow.current_head_id,
      stateHash: hashJson(workflow.context_json || {}),
      intents: []
    }
  });
}));

app.get('/api/machines/runs/:id/affordances', asyncHandler(async (req, res) => {
  const { id } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  try {
    const payload = await intentSurfaces.getCombined({
      workflowId: id,
      observerId: String(req.query.observerId || req.query.machineId || ''),
      observerRole: String(req.query.observerRole || 'machine'),
      participantId: String(req.query.participantId || ''),
      connectionId: String(req.query.connectionId || ''),
      view: String(req.query.view || ''),
      includeHistory: ['1', 'true', 'yes'].includes(String(req.query.includeHistory || '').toLowerCase())
    });
    return res.json(payload);
  } catch (_error) {
    const workflow = await runtime.getWorkflow(id);
    if (!workflow) return res.status(404).json({ error: 'Not found' });
    return res.json({
      workflowId: workflow.id,
      workflowType: workflow.type,
      resourceKind: 'machine_run',
      feature: 'Machine Run Surface',
      observer: {
        observerId: String(req.query.observerId || req.query.machineId || 'machine-observer'),
        role: String(req.query.observerRole || 'machine'),
        displayName: 'Machine Observer'
      },
      projectionVersion: workflow.current_head_id,
      stateHash: hashJson(workflow.context_json || {}),
      generatedAt: new Date().toISOString(),
      projection: summarizeMachineWorkflow(workflow),
      intentSurface: {
        workflowId: workflow.id,
        observerId: String(req.query.observerId || req.query.machineId || 'machine-observer'),
        projectionVersion: workflow.current_head_id,
        stateHash: hashJson(workflow.context_json || {}),
        generatedAt: new Date().toISOString(),
        intents: []
      },
      history: req.query.includeHistory ? summarizeMachineWorkflow(workflow).history : undefined,
      links: {
        self: `/api/machines/runs/${workflow.id}/affordances`,
        workflow: `/api/workflows/${workflow.id}`,
        observe: `/api/machines/runs/${workflow.id}/observe`
      }
    });
  }
}));

app.post('/api/machines/runs/:id/intents/:intentKey', asyncHandler(async (req, res) => {
  const { id, intentKey } = req.params;
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }
  const result = await intentSurfaces.executeIntent({
    workflowId: id,
    observerId: String(req.body.observerId || req.body.machineId || 'machine-runner'),
    observerRole: String(req.body.observerRole || 'machine'),
    participantId: String(req.body.participantId || ''),
    connectionId: String(req.body.connectionId || ''),
    view: String(req.body.view || ''),
    intentKey,
    inputs: req.body.inputs || {},
    senderId: req.body.senderId || req.body.machineId || 'machine-runner',
    idempotencyKey: req.body.idempotencyKey || null
  });
  res.status(202).json(result);
}));

app.post('/api/builder/run', asyncHandler(async (req, res) => {
  const { name, input, steps, senderId, variables, references, docs, metadata } = req.body;
  const workflow = await runtime.createChainWorkflow({
    senderId: senderId || 'workflow-builder-web',
    name: name || 'Demo AI Chain',
    input: input || '',
    steps: Array.isArray(steps) ? steps : [],
    variables: variables && typeof variables === 'object' ? variables : {},
    references: Array.isArray(references) ? references : [],
    docs: Array.isArray(docs) ? docs : [],
    metadata: metadata && typeof metadata === 'object' ? metadata : {}
  });
  res.status(202).json({ ...workflow, status: 'pending' });
}));

app.get('/api/builder/workflows/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  const runStatus = workflow.status === WORKFLOW_STATUS.COMPLETED
    ? 'completed'
    : workflow.status === WORKFLOW_STATUS.FAILED
      ? 'failed'
      : 'running';
  res.json({ workflow, run: { status: runStatus } });
}));

app.get('/api/builder/files/:workflowId/:fileName', asyncHandler(async (req, res) => {
  const { workflowId } = req.params;

  // Validate UUID format
  if (!validateUuid(workflowId)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const safeName = path.basename(req.params.fileName);
  const filePath = path.join(outputsDir, safeName);
  const content = await fs.readFile(filePath, 'utf8');
  res.type('text/plain').send(content);
}));

app.get('/api/decisions', asyncHandler(async (_req, res) => {
  const decisionsDir = path.resolve(__dirname, '../../../docs/architecture/decisions');
  const files = (await fs.readdir(decisionsDir)).filter((name) => name.endsWith('.md')).sort();
  const decisions = await Promise.all(files.map(async (name) => ({
    name,
    content: await fs.readFile(path.join(decisionsDir, name), 'utf8')
  })));
  res.json({ decisions });
}));

// AI Scenario APIs
app.post('/api/scenarios/store', asyncHandler(async (req, res) => {
  const { scenarioKey, type, context, instructions, senderId } = req.body;
  if (!scenarioKey || !type) return res.status(400).json({ error: 'scenarioKey and type required' });
  const result = await runtime.createAIScenario({ scenarioKey, type, context: context || {}, instructions: instructions || '', senderId: senderId || 'api-client' });
  res.status(201).json(result);
}));

app.get('/api/scenarios/:scenarioKey', asyncHandler(async (req, res) => {
  const scenario = await runtime.queryScenarioByKey(req.params.scenarioKey);
  if (!scenario) return res.status(404).json({ error: 'Scenario not found' });
  res.json(scenario);
}));

app.post('/api/code-analysis/create', asyncHandler(async (req, res) => {
  const { codeId, filePath, code, senderId } = req.body;
  if (!code || !filePath) return res.status(400).json({ error: 'code and filePath required' });
  const result = await runtime.createCodeAnalysisWorkflow({ codeId: codeId || uuid(), filePath, code, senderId: senderId || 'code-analyzer' });
  res.status(201).json(result);
}));

app.post('/api/github-repo/ingest', asyncHandler(async (req, res) => {
  const { repoId, owner, repo, url, topics, description, senderId } = req.body;
  if (!owner || !repo) return res.status(400).json({ error: 'owner and repo required' });
  const result = await runtime.storeGitHubRepo({ repoId: repoId || uuid(), owner, repo, url: url || `https://github.com/${owner}/${repo}`, topics, description, senderId: senderId || 'github-ingestor' });
  res.status(201).json(result);
}));

app.post('/api/codebase/analyze', asyncHandler(async (req, res) => {
  const { projectId, projectName, files, metadata, senderId } = req.body;
  if (!projectId || !projectName || !files || !Array.isArray(files)) return res.status(400).json({ error: 'projectId, projectName, and files array required' });
  if (files.length === 0) return res.status(400).json({ error: 'files array cannot be empty' });
  const result = await runtime.createCodebaseAnalysis({
    projectId,
    projectName,
    files,
    metadata: metadata || {},
    senderId: senderId || 'codebase-analyzer'
  });
  res.status(201).json(result);
}));

app.get('/api/codebase/:projectId', asyncHandler(async (req, res) => {
  const codebase = await runtime.queryCodebaseByProjectId(req.params.projectId);
  if (!codebase) return res.status(404).json({ error: 'Codebase not found' });
  res.json(codebase);
}));

app.get('/api/codebase/:projectId/:fileId', asyncHandler(async (req, res) => {
  const file = await runtime.queryCodebaseFileById(req.params.projectId, req.params.fileId);
  if (!file) return res.status(404).json({ error: 'File not found in codebase' });
  res.json(file);
}));

app.get('/api/events/stream', asyncHandler(async (req, res) => {
  const workflowId = req.query.workflowId || null;
  const requestedTypes = req.query.types ? String(req.query.types).split(',').map((x) => x.trim()).filter(Boolean) : [];
  const subscriptionType = req.query.subscriptionType || SUBSCRIPTION_TYPES.FIREHOSE;
  const workflowView = String(req.query.view || 'raw');
  const connectionId = registerStreamConnection(req, { workflowId, requestedTypes, subscriptionType, workflowView });
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive',
    'X-Runtime-Connection-Id': connectionId
  });

  let lastId = Number(req.query.lastId || 0);

  const sendEvents = async () => {
    let query = 'SELECT * FROM events WHERE id > $1';
    const params = [lastId];

    if (workflowId) {
      params.push(workflowId);
      query += ` AND workflow_id = $${params.length}`;
    }

    if (subscriptionType === SUBSCRIPTION_TYPES.SCHEDULES) {
      requestedTypes.push(EVENT_TYPES.SCHEDULE_STATUS);
    }
    if (subscriptionType === SUBSCRIPTION_TYPES.ARTIFACTS) {
      requestedTypes.push(EVENT_TYPES.ARTIFACT_UPDATED, EVENT_TYPES.HEAD_UPDATED);
    }
    if (subscriptionType === SUBSCRIPTION_TYPES.BENCHMARKS) {
      requestedTypes.push(EVENT_TYPES.BENCHMARK_COMPLETED);
    }
    if (subscriptionType === SUBSCRIPTION_TYPES.WORKFLOW_VIEW) {
      requestedTypes.push(EVENT_TYPES.HEAD_UPDATED, EVENT_TYPES.NOTE_ADDED, EVENT_TYPES.CHANNEL_MESSAGE, EVENT_TYPES.CHAIN_STEP, EVENT_TYPES.CHAIN_COMPLETED);
    }

    const uniqueTypes = [...new Set(requestedTypes)];
    if (uniqueTypes.length) {
      params.push(uniqueTypes);
      query += ` AND type = ANY($${params.length})`;
    }

    query += ' ORDER BY id ASC LIMIT 100';

    const { rows } = await getPool().query(query, params);
    for (const row of rows) {
      lastId = row.id;
      res.write(`id: ${row.id}\n`);
      res.write(`event: ${row.type}\n`);
      const basePayload = { ...row.payload_json, id: row.id, createdAt: row.created_at, workflowId: row.workflow_id, eventType: row.type };
      const projectedPayload = subscriptionType === SUBSCRIPTION_TYPES.WORKFLOW_VIEW ? projectForView(workflowView, basePayload) : basePayload;
      res.write(`data: ${JSON.stringify(projectedPayload)}\n\n`);
    }
  };

  const interval = setInterval(() => {
    sendEvents().catch((error) => {
      res.write(`event: error\ndata: ${JSON.stringify({ message: error.message })}\n\n`);
    });
  }, 1000);

  req.on('close', () => {
    clearInterval(interval);
    unregisterStreamConnection(connectionId);
    res.end();
  });

  await sendEvents();
}));

app.use((err, req, res, next) => {
  console.error('Error:', err.message);
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({ error: err.message || 'Internal server error' });
});

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
