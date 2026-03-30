import fs from 'node:fs/promises';
import path from 'node:path';
import { v4 as uuid } from 'uuid';
import { EVENT_TYPES, WORKFLOW_STATUS } from '@runtime-grid/contracts';
import { getPool, withTransaction } from './db.js';

const unsafeEvalEnabled = process.env.BUILDER_UNSAFE_EVAL_ENABLED === 'true';
const dbReadEnabled = process.env.BUILDER_DB_READ_ENABLED === 'true';

function renderTemplate(template, variables) {
  return String(template || '').replace(/{{\s*([\w.]+)\s*}}/g, (_, key) => {
    const value = key.split('.').reduce((acc, part) => acc?.[part], variables);
    return value == null ? '' : String(value);
  });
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

async function appendBuilderStep(runtime, workflowId, summary, context, changes, eventType = EVENT_TYPES.CHAIN_STEP, eventPayload = {}) {
  const current = await runtime.getWorkflow(workflowId);
  await runtime.commitWorkflowUpdate({
    workflowId,
    parentHeadId: current.current_head_id,
    committedBy: 'workflow-builder',
    status: WORKFLOW_STATUS.PROCESSING,
    summary,
    context,
    changes,
    eventType,
    eventPayload
  });
}

async function executeBuilderAtomicStep(step, workflowId, context, outputsDir) {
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
      await fs.mkdir(outputsDir, { recursive: true });
      const content = String(vars[step.sourceKey || 'input'] || '');
      const fileName = step.fileName || `${workflowId}-${Date.now()}.txt`;
      const filePath = path.join(outputsDir, path.basename(fileName));
      await fs.writeFile(filePath, content, 'utf8');
      output = { fileName: path.basename(fileName), bytes: Buffer.byteLength(content, 'utf8') };
      context.files = [...(context.files || []), output];
      break;
    }
    case 'db.read': {
      if (!dbReadEnabled) {
        output = { error: 'db.read is disabled. Set BUILDER_DB_READ_ENABLED=true for trusted environments.' };
        break;
      }
      try {
        const query = renderTemplate(step.query || 'SELECT * FROM accounts LIMIT 1', vars);
        const result = await getPool().query(query);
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
      if (!unsafeEvalEnabled) {
        output = { error: 'transform.math is disabled. Set BUILDER_UNSAFE_EVAL_ENABLED=true for trusted environments.' };
        break;
      }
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
      if (!unsafeEvalEnabled) {
        output = { error: 'transform.conditional is disabled. Set BUILDER_UNSAFE_EVAL_ENABLED=true for trusted environments.' };
        break;
      }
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

async function executeParallelGroup(runtime, workflowId, context, step, stepIndex, outputsDir) {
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
      const output = await executeBuilderAtomicStep(nestedStep, workflowId, branchContext, outputsDir);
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

export async function runBuilderChain(runtime, workflowId, options = {}) {
  const outputsDir = options.outputsDir || path.resolve(process.cwd(), 'runtime-data/outputs');
  let workflow = await runtime.getWorkflow(workflowId);
  let context = normalizeWorkflowContext(workflow.context_json);
  let timeline = context.timeline;

  try {
    for (let index = 0; index < context.steps.length; index += 1) {
      const step = context.steps[index];
      const startedAt = new Date().toISOString();
      let output = null;

      if (step.type === 'delay.wait') {
        const ms = Number(step.ms || 500);
        await new Promise((resolve) => setTimeout(resolve, Math.min(ms, 2500)));
        timeline.push({ index, type: step.type, status: 'completed', startedAt, finishedAt: new Date().toISOString(), ms });
        context.timeline = timeline;
        await appendBuilderStep(runtime, workflowId, `Completed wait step ${index + 1}`, context, [{ path: 'context.timeline', op: 'set', value: timeline }], EVENT_TYPES.CHAIN_STEP, { step, index });
        workflow = await runtime.getWorkflow(workflowId);
        context = normalizeWorkflowContext(workflow.context_json);
        timeline = context.timeline;
        continue;
      }

      if (step.type === 'parallel.group') {
        output = await executeParallelGroup(runtime, workflowId, context, step, index, outputsDir);
      } else {
        output = await executeBuilderAtomicStep(step, workflowId, context, outputsDir);
      }

      const outputKey = step.outputKey || `step_${index + 1}`;
      context.variables = { ...(context.variables || {}), [outputKey]: output };
      timeline.push({ index, type: step.type, status: 'completed', startedAt, finishedAt: new Date().toISOString(), outputKey, preview: typeof output === 'string' ? output.slice(0, 160) : output });
      context.timeline = timeline;
      await appendBuilderStep(runtime, workflowId, `Completed ${step.type}`, context, [{ path: `context.variables.${outputKey}`, op: 'set', value: output }], EVENT_TYPES.CHAIN_STEP, { step, index, outputKey });
      workflow = await runtime.getWorkflow(workflowId);
      context = normalizeWorkflowContext(workflow.context_json);
      timeline = context.timeline;
    }

    await withTransaction(async (client) => {
      const version = (await client.query(`SELECT COALESCE(MAX(version),0)+1 AS next FROM artifacts WHERE workflow_id=$1 AND type='builder.summary'`, [workflowId])).rows[0].next;
      await client.query(
        `INSERT INTO artifacts (id, workflow_id, type, version, payload_json) VALUES ($1,$2,'builder.summary',$3,$4)`,
        [uuid(), workflowId, version, JSON.stringify({ workflowId, name: context.name, timeline: context.timeline, output: context.output, files: context.files || [] })]
      );
    });

    const current = await runtime.getWorkflow(workflowId);
    await runtime.commitWorkflowUpdate({
      workflowId,
      parentHeadId: current.current_head_id,
      committedBy: 'workflow-builder',
      status: WORKFLOW_STATUS.COMPLETED,
      summary: 'Workflow chain completed',
      context,
      changes: [{ path: 'context.output', op: 'set', value: context.output }],
      eventType: EVENT_TYPES.CHAIN_COMPLETED,
      eventPayload: { workflowId, output: context.output, files: context.files || [] }
    });
  } catch (error) {
    const latest = await runtime.getWorkflow(workflowId);
    const failedContext = normalizeWorkflowContext(latest?.context_json || context);
    failedContext.metadata = { ...(failedContext.metadata || {}), lastError: error.message };
    await runtime.commitWorkflowUpdate({
      workflowId,
      parentHeadId: latest?.current_head_id || workflow.current_head_id,
      committedBy: 'workflow-builder',
      status: WORKFLOW_STATUS.FAILED,
      summary: `Workflow chain failed: ${error.message}`,
      context: failedContext,
      changes: [{ path: 'context.metadata.lastError', op: 'set', value: error.message }],
      eventType: EVENT_TYPES.CHAIN_COMPLETED,
      eventPayload: { workflowId, error: error.message }
    });
    throw error;
  }
}
