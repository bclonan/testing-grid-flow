import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { v4 as uuid } from 'uuid';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DeterministicIntentSurfaceRuntime, RuntimeStore, SessionKernelRuntime, getPool, hashJson } from '@runtime-grid/core';
import { GridEngine } from '@runtime-grid/grid-engine';
import { EVENT_TYPES, INTENT_TYPES, SUBSCRIPTION_DESCRIPTIONS, SUBSCRIPTION_TYPES, WORKFLOW_STATUS } from '@runtime-grid/contracts';
import { runTransactionBenchmark } from '@runtime-grid/benchmark-kit';
import { buildSessionKernelRouter } from './session-kernel-routes.js';

const app = express();
const runtime = new RuntimeStore();
const sessionKernel = new SessionKernelRuntime(runtime);
const intentSurfaces = new DeterministicIntentSurfaceRuntime(runtime, { sessionKernel });
const grid = new GridEngine();
const port = Number(process.env.PORT || 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const benchmarkRuns = new Map();
const outputsDir = path.resolve(__dirname, '../../../runtime-data/outputs');
await fs.mkdir(outputsDir, { recursive: true });
await sessionKernel.ensureSchema();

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

function getBuilderBlockCatalog() {
  return {
    categories: [
      {
        id: 'prompt',
        label: 'Prompt',
        description: 'Generate or reshape text from workflow context.',
        blocks: [
          { type: 'prompt.generate', label: 'Prompt Generate', description: 'Create an AI-style response from a prompt template.' },
          { type: 'prompt.provider', label: 'Provider Prompt', description: 'Send a prompt to any OpenAI-compatible model or provider endpoint.' }
        ]
      },
      {
        id: 'transform',
        label: 'Transform',
        description: 'Rewrite, extract, or derive new values from existing context.',
        blocks: [
          { type: 'transform.template', label: 'Template', description: 'Render a template using workflow variables.' },
          { type: 'transform.uppercase', label: 'Uppercase', description: 'Uppercase a source value.' },
          { type: 'transform.concat', label: 'Concat', description: 'Join multiple templated parts.' },
          { type: 'transform.regex', label: 'Regex', description: 'Extract or replace text with a regular expression.' },
          { type: 'transform.math', label: 'Math', description: 'Evaluate a trusted arithmetic expression.' },
          { type: 'transform.conditional', label: 'Conditional', description: 'Branch to one of two outputs from a trusted expression.' },
          { type: 'output.shape', label: 'Output Shape', description: 'Project a structured object for downstream intents or scoped session consumers.' }
        ]
      },
      {
        id: 'files',
        label: 'Files',
        description: 'Read and write text files for workflow state handoff.',
        blocks: [
          { type: 'file.read_text', label: 'Read Text File', description: 'Read a text file into workflow context.' },
          { type: 'file.write_text', label: 'Write Text File', description: 'Write a workflow value to a file.' },
          { type: 'file.write_json', label: 'Write JSON File', description: 'Persist a structured payload as JSON.' }
        ]
      },
      {
        id: 'database',
        label: 'Database',
        description: 'Test connections, read data, and execute trusted statements or stored procedures.',
        blocks: [
          { type: 'db.test_connection', label: 'DB Test Connection', description: 'Run a simple connection check query and capture latency and sample output.' },
          { type: 'db.read', label: 'DB Read', description: 'Run a trusted database read query.' },
          { type: 'db.execute', label: 'DB Execute / SP', description: 'Execute a trusted statement or stored procedure and capture row output.' }
        ]
      },
      {
        id: 'api',
        label: 'API',
        description: 'Call internal or external APIs and carry responses forward.',
        blocks: [
          { type: 'api.call', label: 'API Call', description: 'Send an HTTP request to any configured provider.' },
          { type: 'web.search', label: 'Web Search', description: 'Search the web with a configured search provider.' },
          { type: 'api.call.github', label: 'GitHub REST', description: 'Call the GitHub API with a pre-shaped block.' },
          { type: 'api.call.google_docs', label: 'Google Docs REST', description: 'Call the Google Docs API with a pre-shaped block.' }
        ]
      },
      {
        id: 'context',
        label: 'Context',
        description: 'Merge references, shared docs, and metadata into workflow state.',
        blocks: [
          { type: 'context.merge', label: 'Context Merge', description: 'Merge variables, docs, references, or metadata.' },
          { type: 'session.record', label: 'Scoped Session Record', description: 'Persist a structured record that subscribers or other machines can observe.' },
          { type: 'artifact.emit', label: 'Emit Final Output', description: 'Promote a value to the workflow output artifact.' }
        ]
      },
      {
        id: 'control',
        label: 'Control',
        description: 'Control timing and fan-out within the background orchestrator.',
        blocks: [
          { type: 'delay.wait', label: 'Wait', description: 'Pause a chain for a short duration.' },
          { type: 'parallel.group', label: 'Parallel Group', description: 'Run grouped steps in parallel and merge their context.' }
        ]
      },
      {
        id: 'custom',
        label: 'Custom',
        description: 'Drop down to raw step JSON when you need something experimental.',
        blocks: [
          { type: 'custom', label: 'Custom JSON', description: 'Directly supply a step object.' }
        ]
      }
    ]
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
      '/api/builder/templates',
      '/api/builder/block-catalog',
      '/api/channel-demo/bootstrap',
      '/api/events/stream'
    ]
  });
});

app.get('/health', asyncHandler(async (_req, res) => {
  await getPool().query('SELECT 1');
  res.json({ ok: true });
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
  benchmarkRuns.set(benchmarkId, { status: 'running', startedAt: new Date().toISOString() });
  runTransactionBenchmark(runtime, req.body || {})
    .then((result) => benchmarkRuns.set(benchmarkId, { status: 'completed', completedAt: new Date().toISOString(), result }))
    .catch((error) => benchmarkRuns.set(benchmarkId, { status: 'failed', completedAt: new Date().toISOString(), error: error.message }));
  res.status(202).json({ benchmarkId, status: 'running' });
}));

app.get('/api/benchmarks/:id', asyncHandler(async (req, res) => {
  const result = benchmarkRuns.get(req.params.id);
  if (!result) return res.status(404).json({ error: 'Benchmark not found' });
  res.json(result);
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
  res.json({
    templates: [
      {
        id: 'ai-note-to-file', name: 'Prompt to file', input: 'Review this transaction and prepare a concise note.', steps: [
          { type: 'prompt.generate', prompt: 'Summarize for ops: {{input}}', outputKey: 'summary' },
          { type: 'transform.uppercase', sourceKey: 'summary', outputKey: 'loudSummary' },
          { type: 'file.write_text', sourceKey: 'loudSummary', fileName: 'ops-summary.txt', outputKey: 'fileRef' },
          { type: 'artifact.emit', sourceKey: 'loudSummary', outputKey: 'final' }
        ]
      },
      {
        id: 'template-chain', name: 'Template chain', input: 'Morgan approved the draft.', steps: [
          { type: 'transform.template', template: 'Original: {{input}}', outputKey: 'base' },
          { type: 'transform.concat', parts: ['{{base}}', ' Timeline event recorded on ', 'linux'], joinWith: '', outputKey: 'combined' },
          { type: 'artifact.emit', sourceKey: 'combined', outputKey: 'final' }
        ]
      },
      {
        id: 'api-to-context', name: 'API health call to output', input: 'Check the API', steps: [
          { type: 'api.call', url: 'http://api:3000/health', responseType: 'json', outputKey: 'healthCheck' },
          { type: 'transform.template', template: 'API ok: {{healthCheck.body.ok}}', outputKey: 'healthSummary' },
          { type: 'artifact.emit', sourceKey: 'healthSummary', outputKey: 'final' }
        ]
      },
      {
        id: 'db-read-with-context', name: 'Database read with context carry', input: 'Account summary needed', steps: [
          { type: 'db.read', query: 'SELECT COUNT(*) as total_accounts FROM accounts', outputKey: 'accountStats' },
          { type: 'transform.template', template: '{{input}}: {{accountStats.total_accounts}} accounts exist', outputKey: 'dbMessage' },
          { type: 'transform.conditional', condition: 'parseInt(accountStats.total_accounts) > 0', ifTrue: 'DB has data', ifFalse: 'No accounts', outputKey: 'dbCheck' },
          { type: 'file.write_text', sourceKey: 'dbMessage', fileName: 'db-report.txt', outputKey: 'reportFile' },
          { type: 'artifact.emit', sourceKey: 'reportFile', outputKey: 'final' }
        ]
      },
      {
        id: 'regex-extraction-pipeline', name: 'Regex extraction and processing', input: 'Transaction from alice@example.com for $150.50', steps: [
          { type: 'transform.regex', pattern: '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-z]{2,}', extract: true, outputKey: 'emails' },
          { type: 'transform.regex', pattern: '\\$([\\d.]+)', capture: 1, extract: true, sourceKey: 'input', outputKey: 'amounts' },
          { type: 'transform.template', template: 'Extracted {{amounts.length}} amounts and {{emails.length}} emails', outputKey: 'extractSummary' },
          { type: 'file.write_text', sourceKey: 'extractSummary', fileName: 'extraction-log.txt', outputKey: 'logFile' }
        ]
      },
      {
        id: 'math-transform-chain', name: 'Math calculations with context', input: '100', steps: [
          { type: 'transform.math', expression: 'parseInt(input) * 1.1', outputKey: 'withTax' },
          { type: 'transform.math', expression: 'parseInt(step_1.withTax) + 50', outputKey: 'withFee' },
          { type: 'transform.template', template: 'Original: {{input}}, After tax: {{step_1.withTax}}, Final: {{step_2.withFee}}', outputKey: 'calculation' },
          { type: 'artifact.emit', sourceKey: 'calculation', outputKey: 'final' }
        ]
      },
      {
        id: 'conditional-workflow', name: 'Conditional branching with context', input: 'Process large order', steps: [
          { type: 'db.read', query: "SELECT COUNT(*) as count FROM workflows WHERE status = 'completed'", outputKey: 'workflowStats' },
          { type: 'transform.conditional', condition: 'parseInt(step_1.count) > 5', ifTrue: 'High volume detected - escalating', ifFalse: 'Normal volume - processing', outputKey: 'volumeCheck' },
          { type: 'transform.template', template: '{{input}} | {{step_2.volumeCheck}}', outputKey: 'decision' },
          { type: 'file.write_text', sourceKey: 'decision', fileName: 'routing-decision.txt', outputKey: 'decisionFile' },
          { type: 'artifact.emit', sourceKey: 'decision', outputKey: 'final' }
        ]
      },
      {
        id: 'multi-source-aggregation', name: 'Aggregate from multiple sources', input: 'Create summary', steps: [
          { type: 'db.read', query: 'SELECT name, email, balance_cents FROM accounts LIMIT 2', outputKey: 'accounts' },
          { type: 'transform.template', template: '{{input}}: Found {{accounts.length}} sample accounts', outputKey: 'summary' },
          { type: 'transform.concat', parts: ['ID: {{input}}', 'Summary: {{step_2.summary}}', 'Timestamp: '], joinWith: ' | ', outputKey: 'fullReport' },
          { type: 'file.write_text', sourceKey: 'fullReport', fileName: 'aggregated-report.txt', outputKey: 'reportRef' },
          { type: 'artifact.emit', sourceKey: 'fullReport', outputKey: 'final' }
        ]
      },
      {
        id: 'db-connection-test',
        name: 'DB connection test and query',
        input: 'Validate runtime database',
        steps: [
          { type: 'db.test_connection', label: 'runtime-db', query: 'SELECT 1 as ok', outputKey: 'dbHealth' },
          { type: 'db.read', query: 'SELECT COUNT(*) as workflow_total FROM workflows', outputKey: 'workflowCount' },
          { type: 'output.shape', shape: { db: '{{dbHealth.label}}', ok: '{{dbHealth.ok}}', totalWorkflows: '{{workflowCount.workflow_total}}' }, setAsOutput: true, outputKey: 'finalShape' },
          { type: 'session.record', kind: 'db-health', sourceKey: 'finalShape', outputKey: 'sessionDbHealth' }
        ]
      },
      {
        id: 'stored-procedure-style-exec',
        name: 'Stored procedure style execute',
        input: 'Execute trusted database statement',
        steps: [
          { type: 'db.execute', query: 'SELECT NOW() as executed_at', outputKey: 'executionResult' },
          { type: 'output.shape', shape: { command: '{{executionResult.command}}', rowCount: '{{executionResult.rowCount}}' }, setAsOutput: true, outputKey: 'execShape' },
          { type: 'file.write_json', sourceKey: 'executionResult', fileName: 'db-execute-output.json', outputKey: 'execFile' }
        ]
      },
      {
        id: 'web-research-brief',
        name: 'Web research brief',
        input: 'runtime grid event sourced workflow patterns',
        steps: [
          { type: 'web.search', query: '{{input}}', outputKey: 'searchResults' },
          { type: 'transform.template', template: 'Research topic: {{input}} | Heading: {{searchResults.heading}} | Abstract: {{searchResults.abstract}}', outputKey: 'researchSummary' },
          { type: 'session.record', kind: 'research-brief', sourceKey: 'searchResults', outputKey: 'researchRecord' },
          { type: 'artifact.emit', sourceKey: 'researchSummary', outputKey: 'final' }
        ]
      },
      {
        id: 'generic-ai-provider',
        name: 'AI provider request',
        input: 'Summarize the workflow',
        steps: [
          { type: 'prompt.provider', endpoint: '{{providerEndpoint}}', model: '{{providerModel}}', apiKey: '{{providerApiKey}}', prompt: 'Summarize for ops: {{input}}', responsePath: 'body.choices.0.message.content', outputKey: 'providerSummary' },
          { type: 'artifact.emit', sourceKey: 'providerSummary', outputKey: 'final' }
        ]
      },
      {
        id: 'github-repo-api-template',
        name: 'GitHub REST repo lookup',
        input: 'openai/openai-cookbook',
        steps: [
          { type: 'api.call', url: 'https://api.github.com/repos/{{input}}', responseType: 'json', headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer {{githubToken}}' }, outputKey: 'repoInfo' },
          { type: 'output.shape', shape: { fullName: '{{repoInfo.body.full_name}}', stars: '{{repoInfo.body.stargazers_count}}', url: '{{repoInfo.body.html_url}}' }, setAsOutput: true, outputKey: 'repoShape' },
          { type: 'session.record', kind: 'github-repo', sourceKey: 'repoShape', outputKey: 'repoRecord' }
        ]
      },
      {
        id: 'google-docs-api-template',
        name: 'Google Docs fetch',
        input: 'document-id',
        steps: [
          { type: 'api.call', url: 'https://docs.googleapis.com/v1/documents/{{input}}', responseType: 'json', headers: { Authorization: 'Bearer {{googleDocsToken}}' }, outputKey: 'googleDoc' },
          { type: 'output.shape', shape: { documentId: '{{googleDoc.body.documentId}}', title: '{{googleDoc.body.title}}' }, setAsOutput: true, outputKey: 'docShape' },
          { type: 'session.record', kind: 'google-doc', sourceKey: 'docShape', outputKey: 'docRecord' }
        ]
      },
      {
        id: 'api-file-session-broadcast',
        name: 'API call to file and session broadcast',
        input: 'health check',
        steps: [
          { type: 'api.call', url: 'http://api:3000/health', responseType: 'json', outputKey: 'healthResult' },
          { type: 'output.shape', shape: { ok: '{{healthResult.body.ok}}', checkedAt: '{{input}}' }, setAsOutput: true, outputKey: 'healthProjection' },
          { type: 'file.write_json', sourceKey: 'healthProjection', fileName: 'health-projection.json', outputKey: 'healthFile' },
          { type: 'session.record', kind: 'health-feed', sourceKey: 'healthProjection', outputKey: 'healthRecord' }
        ]
      },
      {
        id: 'dom-table-feed',
        name: 'DOM and table subscription feed',
        input: 'ops dashboard refresh',
        steps: [
          { type: 'db.read', query: 'SELECT name, email, balance_cents FROM accounts ORDER BY name LIMIT 3', outputKey: 'rows' },
          { type: 'output.shape', shape: { headline: 'Updated {{rows.length}} table rows' }, setAsOutput: true, outputKey: 'tableProjection' },
          { type: 'session.record', kind: 'dom-table-feed', sourceKey: 'rows', outputKey: 'tableRecord' },
          { type: 'artifact.emit', sourceKey: 'rows', outputKey: 'final' }
        ]
      }
    ]
  });
}));

app.get('/api/builder/block-catalog', asyncHandler(async (_req, res) => {
  res.json(getBuilderBlockCatalog());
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
  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    Connection: 'keep-alive'
  });

  let lastId = Number(req.query.lastId || 0);
  const workflowId = req.query.workflowId || null;
  const requestedTypes = req.query.types ? String(req.query.types).split(',').map((x) => x.trim()).filter(Boolean) : [];
  const subscriptionType = req.query.subscriptionType || SUBSCRIPTION_TYPES.FIREHOSE;
  const workflowView = String(req.query.view || 'raw');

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
