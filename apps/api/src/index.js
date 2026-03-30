import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { v4 as uuid } from 'uuid';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { RuntimeStore, getPool, withTransaction } from '@runtime-grid/core';
import { GridEngine } from '@runtime-grid/grid-engine';
import { EVENT_TYPES, INTENT_TYPES, SUBSCRIPTION_DESCRIPTIONS, SUBSCRIPTION_TYPES, WORKFLOW_STATUS } from '@runtime-grid/contracts';
import { runTransactionBenchmark } from '@runtime-grid/benchmark-kit';

const app = express();
const runtime = new RuntimeStore();
const grid = new GridEngine();
const port = Number(process.env.PORT || 3000);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const benchmarkRuns = new Map();
const builderRuns = new Map();
const outputsDir = path.resolve(__dirname, '../../../runtime-data/outputs');
await fs.mkdir(outputsDir, { recursive: true });

// Simple UUID validation function
const validateUuid = (str) => {
  if (typeof str !== 'string') return false;
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return uuidRegex.test(str);
};

app.use(cors({ origin: true }));
app.use(express.json({ limit: '1mb' }));

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Error:', err.message);
  const statusCode = err.statusCode || 500;
  res.status(statusCode).json({ error: err.message || 'Internal server error' });
});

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

function renderTemplate(template, variables) {
  return String(template || '').replace(/{{\s*([\w.]+)\s*}}/g, (_, key) => {
    const value = key.split('.').reduce((acc, part) => acc?.[part], variables);
    return value == null ? '' : String(value);
  });
}

async function appendBuilderStep(workflowId, summary, context, changes, eventType = EVENT_TYPES.CHAIN_STEP, eventPayload = {}) {
  const current = await runtime.getWorkflow(workflowId);
  await runtime.commitWorkflowUpdate({ workflowId, parentHeadId: current.current_head_id, committedBy: 'workflow-builder', status: WORKFLOW_STATUS.PROCESSING, summary, context, changes, eventType, eventPayload });
}

function cloneValue(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function renderStructuredValue(value, variables) {
  if (typeof value === 'string') return renderTemplate(value, variables);
  if (Array.isArray(value)) return value.map((item) => renderStructuredValue(item, variables));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, renderStructuredValue(nested, variables)]));
  }
  return value;
}

function normalizeWorkflowContext(context = {}) {
  return {
    ...context,
    variables: { ...(context.variables || {}) },
    timeline: Array.isArray(context.timeline) ? context.timeline.slice() : [],
    files: Array.isArray(context.files) ? context.files.slice() : [],
    dbQueries: Array.isArray(context.dbQueries) ? context.dbQueries.slice() : [],
    references: Array.isArray(context.references) ? context.references.slice() : [],
    sharedDocs: Array.isArray(context.sharedDocs) ? context.sharedDocs.slice() : [],
    metadata: context.metadata && typeof context.metadata === 'object' ? { ...context.metadata } : {}
  };
}

function branchLabel(stepIndex, branchIndex, nestedIndex) {
  return `${stepIndex + 1}.${branchIndex + 1}.${nestedIndex + 1}`;
}

async function executeBuilderAtomicStep(step, workflowId, context) {
  const vars = context.variables || {};
  let output = null;

  switch (step.type) {
    case 'ai.mock':
      output = `[AI:${step.model || 'demo'}] ${renderTemplate(step.prompt || '{{input}}', vars)}`;
      break;
    case 'transform.uppercase':
      output = String(vars[step.sourceKey || 'input'] || '').toUpperCase();
      break;
    case 'transform.template':
      output = renderTemplate(step.template || '', vars);
      break;
    case 'transform.concat':
      output = (step.parts || []).map((part) => renderTemplate(part, vars)).join(step.joinWith || '');
      break;
    case 'json.extract': {
      const source = vars[step.sourceKey || 'json'];
      try {
        const parsed = typeof source === 'string' ? JSON.parse(source) : source;
        output = String(step.path || '').split('.').reduce((acc, key) => acc?.[key], parsed);
      } catch {
        output = null;
      }
      break;
    }
    case 'file.write_text': {
      const content = String(vars[step.sourceKey || 'input'] || '');
      const fileName = step.fileName || `${workflowId}-${Date.now()}.txt`;
      const filePath = path.join(outputsDir, path.basename(fileName));
      await fs.writeFile(filePath, content, 'utf8');
      output = { fileName: path.basename(fileName), bytes: Buffer.byteLength(content, 'utf8') };
      context.files = [...(context.files || []), output];
      break;
    }
    case 'db.read': {
      try {
        const pool = getPool();
        const query = renderTemplate(step.query || 'SELECT * FROM accounts LIMIT 1', vars);
        const result = await pool.query(query);
        output = result.rows.length === 1 ? result.rows[0] : result.rows;
        context.dbQueries = [...(context.dbQueries || []), { query, timestamp: new Date().toISOString() }];
      } catch (err) {
        output = { error: err.message };
      }
      break;
    }
    case 'transform.regex': {
      const source = String(vars[step.sourceKey || 'input'] || '');
      const pattern = step.pattern || '(\\w+)';
      const flags = step.flags || 'g';
      try {
        const regex = new RegExp(pattern, flags);
        if (step.extract) {
          const matches = [];
          let match;
          while ((match = regex.exec(source))) {
            matches.push(step.captureGroup ? match[step.captureGroup] : match[0]);
          }
          output = matches;
        } else {
          output = source.replace(regex, step.replacement || '');
        }
      } catch (err) {
        output = { error: `Regex error: ${err.message}` };
      }
      break;
    }
    case 'transform.math': {
      try {
        const expression = renderTemplate(step.expression || '0', vars);
        const varNames = Object.keys(vars);
        const varValues = varNames.map((key) => vars[key]);
        const func = new Function(...varNames, `"use strict"; return (${expression})`);
        output = func(...varValues);
      } catch (err) {
        output = { error: `Math error: ${err.message}` };
      }
      break;
    }
    case 'transform.conditional': {
      try {
        const condition = renderTemplate(step.condition || 'true', vars);
        const varNames = Object.keys(vars);
        const varValues = varNames.map((key) => vars[key]);
        const func = new Function(...varNames, `"use strict"; return (${condition})`);
        output = func(...varValues)
          ? renderTemplate(step.ifTrue || '', vars)
          : renderTemplate(step.ifFalse || '', vars);
      } catch (err) {
        output = { error: `Conditional error: ${err.message}` };
      }
      break;
    }
    case 'context.merge': {
      let payload = step.value != null ? renderStructuredValue(step.value, vars) : step.value;
      if (payload == null && step.template) payload = renderTemplate(step.template, vars);
      if (payload == null && step.sourceKey) payload = vars[step.sourceKey];
      const target = step.target || 'metadata';
      if (target === 'variables' && payload && typeof payload === 'object' && !Array.isArray(payload)) {
        context.variables = { ...context.variables, ...cloneValue(payload) };
      } else if (target === 'references') {
        const nextRefs = Array.isArray(payload) ? payload : [payload];
        context.references = [...(context.references || []), ...cloneValue(nextRefs).filter(Boolean)];
      } else if (target === 'sharedDocs') {
        const nextDocs = Array.isArray(payload) ? payload : [payload];
        context.sharedDocs = [...(context.sharedDocs || []), ...cloneValue(nextDocs).filter(Boolean)];
      } else if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
        context.metadata = { ...(context.metadata || {}), ...cloneValue(payload) };
      } else {
        context.metadata = { ...(context.metadata || {}), [step.metadataKey || step.outputKey || 'value']: payload };
      }
      output = payload;
      break;
    }
    case 'artifact.emit':
      output = vars[step.sourceKey || 'input'];
      context.output = output;
      break;
    default:
      output = vars[step.sourceKey || 'input'];
  }

  return output;
}

async function executeParallelGroup({ workflowId, context, step, stepIndex }) {
  const baseContext = normalizeWorkflowContext(context);
  const branches = Array.isArray(step.branches) ? step.branches : [];
  const branchRuns = branches.map(async (branch, branchIndex) => {
    const branchContext = normalizeWorkflowContext(baseContext);
    const branchSteps = Array.isArray(branch?.steps) ? branch.steps : Array.isArray(branch) ? branch : [];
    const branchName = branch?.name || `branch_${branchIndex + 1}`;
    const branchTimeline = [];

    for (let nestedIndex = 0; nestedIndex < branchSteps.length; nestedIndex += 1) {
      const nestedStep = branchSteps[nestedIndex];
      const startedAt = new Date().toISOString();
      const output = await executeBuilderAtomicStep(nestedStep, workflowId, branchContext);
      const outputKey = nestedStep.outputKey || `${branchName}_step_${nestedIndex + 1}`;
      branchContext.variables = { ...branchContext.variables, [outputKey]: output };
      const timelineEntry = {
        index: branchLabel(stepIndex, branchIndex, nestedIndex),
        branch: branchName,
        type: nestedStep.type,
        status: 'completed',
        startedAt,
        finishedAt: new Date().toISOString(),
        outputKey,
        preview: typeof output === 'string' ? output.slice(0, 160) : output
      };
      branchTimeline.push(timelineEntry);
      branchContext.timeline = [...branchContext.timeline, timelineEntry];
    }

    return {
      branchName,
      variables: branchContext.variables,
      files: branchContext.files || [],
      dbQueries: branchContext.dbQueries || [],
      sharedDocs: branchContext.sharedDocs || [],
      references: branchContext.references || [],
      metadata: branchContext.metadata || {},
      timeline: branchTimeline
    };
  });

  const branchResults = await Promise.all(branchRuns);
  const mergedVariables = { ...context.variables };

  for (const result of branchResults) {
    Object.entries(result.variables || {}).forEach(([key, value]) => {
      if (key !== 'input') mergedVariables[key] = value;
    });
  }

  context.variables = mergedVariables;
  context.files = [...(context.files || []), ...branchResults.flatMap((result) => result.files || [])];
  context.dbQueries = [...(context.dbQueries || []), ...branchResults.flatMap((result) => result.dbQueries || [])];
  context.sharedDocs = [...(context.sharedDocs || []), ...branchResults.flatMap((result) => result.sharedDocs || [])];
  context.references = [...(context.references || []), ...branchResults.flatMap((result) => result.references || [])];
  context.metadata = branchResults.reduce((acc, result) => ({ ...acc, ...(result.metadata || {}) }), { ...(context.metadata || {}) });

  return {
    branches: branchResults.map((result) => ({
      name: result.branchName,
      timeline: result.timeline,
      outputs: Object.fromEntries(Object.entries(result.variables || {}).filter(([key]) => key !== 'input'))
    }))
  };
}

async function runBuilderChain(workflowId) {
  builderRuns.set(workflowId, { status: 'running', startedAt: new Date().toISOString() });
  let workflow = await runtime.getWorkflow(workflowId);
  let context = normalizeWorkflowContext(workflow.context_json);
  let timeline = context.timeline;
  for (let index = 0; index < context.steps.length; index += 1) {
    const step = context.steps[index];
    const startedAt = new Date().toISOString();
    let output = null;

    if (step.type === 'delay.wait') {
      const ms = Number(step.ms || 500);
      await new Promise((resolve) => setTimeout(resolve, Math.min(ms, 2500)));
      timeline.push({ index, type: step.type, status: 'completed', startedAt, finishedAt: new Date().toISOString(), ms });
      context.timeline = timeline;
      await appendBuilderStep(workflowId, `Completed wait step ${index + 1}`, context, [{ path: 'context.timeline', op: 'set', value: timeline }], EVENT_TYPES.CHAIN_STEP, { step, index });
      workflow = await runtime.getWorkflow(workflowId);
      context = normalizeWorkflowContext(workflow.context_json);
      timeline = context.timeline;
      continue;
    }

    if (step.type === 'parallel.group') {
      output = await executeParallelGroup({ workflowId, context, step, stepIndex: index });
    } else {
      output = await executeBuilderAtomicStep(step, workflowId, context);
    }

    const outputKey = step.outputKey || `step_${index + 1}`;
    context.variables = { ...(context.variables || {}), [outputKey]: output };
    timeline.push({ index, type: step.type, status: 'completed', startedAt, finishedAt: new Date().toISOString(), outputKey, preview: typeof output === 'string' ? output.slice(0, 160) : output });
    context.timeline = timeline;
    await appendBuilderStep(workflowId, `Completed ${step.type}`, context, [{ path: `context.variables.${outputKey}`, op: 'set', value: output }], EVENT_TYPES.CHAIN_STEP, { step, index, outputKey });
    workflow = await runtime.getWorkflow(workflowId);
    context = normalizeWorkflowContext(workflow.context_json);
    timeline = context.timeline;
  }
  await withTransaction(async (client) => {
    const version = (await client.query(`SELECT COALESCE(MAX(version),0)+1 AS next FROM artifacts WHERE workflow_id=$1 AND type='builder.summary'`, [workflowId])).rows[0].next;
    await client.query(`INSERT INTO artifacts (id, workflow_id, type, version, payload_json) VALUES ($1,$2,'builder.summary',$3,$4)`, [uuid(), workflowId, version, JSON.stringify({ workflowId, name: context.name, timeline: context.timeline, output: context.output, files: context.files || [] })]);
    await client.query(`INSERT INTO events (workflow_id, type, payload_json) VALUES ($1,$2,$3)`, [workflowId, EVENT_TYPES.CHAIN_COMPLETED, JSON.stringify({ workflowId, output: context.output, files: context.files || [] })]);
  });
  const current = await runtime.getWorkflow(workflowId);
  await runtime.commitWorkflowUpdate({ workflowId, parentHeadId: current.current_head_id, committedBy: 'workflow-builder', status: WORKFLOW_STATUS.COMPLETED, summary: 'Workflow chain completed', context, changes: [{ path: 'context.output', op: 'set', value: context.output }], eventType: EVENT_TYPES.CHAIN_COMPLETED, eventPayload: { workflowId, output: context.output, files: context.files || [] } });
  builderRuns.set(workflowId, { status: 'completed', completedAt: new Date().toISOString() });
}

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
    idempotencyKey: `note:${id}:${uuid()}`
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
    idempotencyKey: `approve:${id}:${uuid()}`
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
    idempotencyKey: `reject:${id}:${uuid()}`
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
        id: 'ai-note-to-file', name: 'AI note to file', input: 'Review this transaction and prepare a concise note.', steps: [
          { type: 'ai.mock', prompt: 'Summarize for ops: {{input}}', outputKey: 'summary' },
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
        id: 'db-read-with-context', name: 'Database read with context carry', input: 'Account summary needed', steps: [
          { type: 'db.read', query: 'SELECT COUNT(*) as total_accounts FROM accounts', outputKey: 'accountStats' },
          { type: 'transform.template', template: '{{input}}: {{accountStats.total_accounts}} accounts exist', outputKey: 'dbMessage' },
          { type: 'transform.conditional', condition: 'parseInt(step_3.total_accounts) > 0', ifTrue: 'DB has data', ifFalse: 'No accounts', outputKey: 'dbCheck' },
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
      }
    ]
  });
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
  runBuilderChain(workflow.workflowId).catch((error) => { console.error('builder chain failed', error); builderRuns.set(workflow.workflowId, { status: 'failed', error: error.message }); });
  res.status(202).json({ ...workflow, status: 'running' });
}));

app.get('/api/builder/workflows/:id', asyncHandler(async (req, res) => {
  const { id } = req.params;

  // Validate UUID format
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID format' });
  }

  const workflow = await runtime.getWorkflow(id);
  if (!workflow) return res.status(404).json({ error: 'Not found' });
  res.json({ workflow, run: builderRuns.get(id) || null });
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

app.listen(port, () => {
  console.log(`API listening on http://localhost:${port}`);
});
