import fs from 'node:fs/promises';
import path from 'node:path';
import { v4 as uuid } from 'uuid';
import { EVENT_TYPES, WORKFLOW_STATUS } from '@runtime-grid/contracts';
import { getPool, withTransaction } from './db.js';

const unsafeEvalEnabled = process.env.BUILDER_UNSAFE_EVAL_ENABLED === 'true';
const dbReadEnabled = process.env.BUILDER_DB_READ_ENABLED === 'true';
const arbitraryFileAccessEnabled = process.env.BUILDER_ARBITRARY_FILE_IO_ENABLED === 'true';
const SAFE_FUNCTIONS = {
  parseInt: (value, radix) => Number.parseInt(value, radix == null ? 10 : radix),
  parseFloat: (value) => Number.parseFloat(value),
  Number: (value) => Number(value),
  String: (value) => String(value),
  Boolean: (value) => Boolean(value),
  'Math.round': Math.round,
  'Math.floor': Math.floor,
  'Math.ceil': Math.ceil,
  'Math.abs': Math.abs,
  'Math.max': Math.max,
  'Math.min': Math.min
};

export function renderTemplate(template, variables) {
  return String(template || '').replace(/{{\s*([\w.]+)\s*}}|{([\w.]+)}/g, (_, doubleKey, singleKey) => {
    const key = doubleKey || singleKey;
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
    sessionRecords: Array.isArray(context.sessionRecords) ? context.sessionRecords.slice() : [],
    metadata: context.metadata && typeof context.metadata === 'object' ? { ...context.metadata } : {}
  };
}

function resolveBaseDir(baseDir, outputsDir) {
  if (baseDir === 'workspace') return process.cwd();
  return outputsDir;
}

function ensureAllowedPath(filePath, baseDir) {
  if (arbitraryFileAccessEnabled) return filePath;
  const resolvedBase = path.resolve(baseDir);
  const resolvedPath = path.resolve(filePath);
  if (resolvedPath === resolvedBase || resolvedPath.startsWith(`${resolvedBase}${path.sep}`)) return resolvedPath;
  throw new Error(`Path ${resolvedPath} is outside ${resolvedBase}. Set BUILDER_ARBITRARY_FILE_IO_ENABLED=true for trusted environments.`);
}

function resolveBuilderFilePath(step, outputsDir, fallbackName) {
  const baseDir = resolveBaseDir(step.baseDir, outputsDir);
  const requestedPath = step.path || step.filePath || step.fileName || fallbackName;
  const absolutePath = path.isAbsolute(requestedPath)
    ? requestedPath
    : path.resolve(baseDir, requestedPath);
  return ensureAllowedPath(absolutePath, baseDir);
}

function parseJsonIfNeeded(value) {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

async function parseFetchResponse(response, responseType) {
  if (responseType === 'json') return response.json();
  if (responseType === 'text') return response.text();
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return response.json();
  return response.text();
}

function getValueAtPath(value, sourcePath) {
  if (!sourcePath) return value;
  return String(sourcePath)
    .split('.')
    .filter(Boolean)
    .reduce((acc, segment) => {
      if (acc == null) return acc;
      if (/^\d+$/.test(segment) && Array.isArray(acc)) return acc[Number(segment)];
      return acc[segment];
    }, value);
}

function tokenizeExpression(source) {
  const tokens = [];
  const text = String(source || '');
  let index = 0;

  while (index < text.length) {
    const char = text[index];

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    const matchedMulti = ['===', '!==', '>=', '<=', '&&', '||', '==', '!='].find((op) => text.startsWith(op, index));
    if (matchedMulti) {
      tokens.push({ type: 'operator', value: matchedMulti });
      index += matchedMulti.length;
      continue;
    }

    if (['+', '-', '*', '/', '%', '>', '<', '!', '(', ')', ','].includes(char)) {
      tokens.push({ type: ['(', ')', ','].includes(char) ? char : 'operator', value: char });
      index += 1;
      continue;
    }

    if (char === '"' || char === "'") {
      const quote = char;
      let value = '';
      index += 1;
      while (index < text.length && text[index] !== quote) {
        if (text[index] === '\\' && index + 1 < text.length) {
          value += text[index + 1];
          index += 2;
          continue;
        }
        value += text[index];
        index += 1;
      }
      if (text[index] !== quote) throw new Error('Unterminated string literal');
      index += 1;
      tokens.push({ type: 'string', value });
      continue;
    }

    if (/[0-9]/.test(char) || (char === '.' && /[0-9]/.test(text[index + 1] || ''))) {
      let end = index + 1;
      while (end < text.length && /[0-9.]/.test(text[end])) end += 1;
      tokens.push({ type: 'number', value: text.slice(index, end) });
      index = end;
      continue;
    }

    if (/[A-Za-z_]/.test(char)) {
      let end = index + 1;
      while (end < text.length && /[A-Za-z0-9_.]/.test(text[end])) end += 1;
      tokens.push({ type: 'identifier', value: text.slice(index, end) });
      index = end;
      continue;
    }

    throw new Error(`Unexpected token "${char}"`);
  }

  return tokens;
}

function coerceScalar(value) {
  if (value === 'true') return true;
  if (value === 'false') return false;
  if (value === 'null') return null;
  if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) return Number(value);
  return value;
}

function resolveIdentifierValue(identifier, vars) {
  if (identifier === 'true') return true;
  if (identifier === 'false') return false;
  if (identifier === 'null') return null;
  return coerceScalar(getValueAtPath(vars, identifier));
}

function resolveSafeFunction(name) {
  const fn = SAFE_FUNCTIONS[name];
  if (!fn) throw new Error(`Unsupported function "${name}"`);
  return fn;
}

function evaluateSafeExpression(expression, vars = {}) {
  const tokens = tokenizeExpression(expression);
  let cursor = 0;

  function peek() {
    return tokens[cursor] || null;
  }

  function consume(expectedType, expectedValue = null) {
    const token = tokens[cursor];
    if (!token) throw new Error('Unexpected end of expression');
    if (expectedType && token.type !== expectedType) throw new Error(`Expected ${expectedType} but found ${token.type}`);
    if (expectedValue != null && token.value !== expectedValue) throw new Error(`Expected "${expectedValue}" but found "${token.value}"`);
    cursor += 1;
    return token;
  }

  function parsePrimary() {
    const token = peek();
    if (!token) throw new Error('Unexpected end of expression');

    if (token.type === 'number') {
      consume('number');
      return Number(token.value);
    }
    if (token.type === 'string') {
      consume('string');
      return token.value;
    }
    if (token.type === '(') {
      consume('(');
      const value = parseOr();
      consume(')');
      return value;
    }
    if (token.type === 'identifier') {
      const identifier = consume('identifier').value;
      if (peek()?.type === '(') {
        consume('(');
        const args = [];
        while (peek() && peek().type !== ')') {
          args.push(parseOr());
          if (peek()?.type === ',') consume(',');
        }
        consume(')');
        return resolveSafeFunction(identifier)(...args);
      }
      return resolveIdentifierValue(identifier, vars);
    }
    throw new Error(`Unexpected token "${token.value}"`);
  }

  function parseUnary() {
    const token = peek();
    if (token?.type === 'operator' && ['!', '-'].includes(token.value)) {
      consume('operator');
      const value = parseUnary();
      return token.value === '!' ? !value : -Number(value || 0);
    }
    return parsePrimary();
  }

  function applyArithmetic(left, operator, right) {
    if (operator === '+') {
      const leftNumber = Number(left);
      const rightNumber = Number(right);
      if (!Number.isNaN(leftNumber) && !Number.isNaN(rightNumber)) return leftNumber + rightNumber;
      return `${left == null ? '' : left}${right == null ? '' : right}`;
    }
    if (operator === '-') return Number(left || 0) - Number(right || 0);
    if (operator === '*') return Number(left || 0) * Number(right || 0);
    if (operator === '/') return Number(left || 0) / Number(right || 0);
    if (operator === '%') return Number(left || 0) % Number(right || 0);
    throw new Error(`Unsupported arithmetic operator "${operator}"`);
  }

  function parseMultiplicative() {
    let value = parseUnary();
    while (peek()?.type === 'operator' && ['*', '/', '%'].includes(peek().value)) {
      const operator = consume('operator').value;
      value = applyArithmetic(value, operator, parseUnary());
    }
    return value;
  }

  function parseAdditive() {
    let value = parseMultiplicative();
    while (peek()?.type === 'operator' && ['+', '-'].includes(peek().value)) {
      const operator = consume('operator').value;
      value = applyArithmetic(value, operator, parseMultiplicative());
    }
    return value;
  }

  function parseComparison() {
    let value = parseAdditive();
    while (peek()?.type === 'operator' && ['>', '<', '>=', '<='].includes(peek().value)) {
      const operator = consume('operator').value;
      const right = parseAdditive();
      if (operator === '>') value = value > right;
      if (operator === '<') value = value < right;
      if (operator === '>=') value = value >= right;
      if (operator === '<=') value = value <= right;
    }
    return value;
  }

  function parseEquality() {
    let value = parseComparison();
    while (peek()?.type === 'operator' && ['===', '==', '!==', '!='].includes(peek().value)) {
      const operator = consume('operator').value;
      const right = parseComparison();
      if (operator === '===') value = value === right;
      if (operator === '==') value = value == right; // eslint-disable-line eqeqeq
      if (operator === '!==') value = value !== right;
      if (operator === '!=') value = value != right; // eslint-disable-line eqeqeq
    }
    return value;
  }

  function parseAnd() {
    let value = parseEquality();
    while (peek()?.type === 'operator' && peek().value === '&&') {
      consume('operator', '&&');
      const right = parseEquality();
      value = Boolean(value) && Boolean(right);
    }
    return value;
  }

  function parseOr() {
    let value = parseAnd();
    while (peek()?.type === 'operator' && peek().value === '||') {
      consume('operator', '||');
      const right = parseAnd();
      value = Boolean(value) || Boolean(right);
    }
    return value;
  }

  const result = parseOr();
  if (cursor < tokens.length) throw new Error(`Unexpected trailing token "${tokens[cursor].value}"`);
  return result;
}

export function evaluateBuilderExpression(expression, vars = {}) {
  try {
    return evaluateSafeExpression(expression, vars);
  } catch (safeError) {
    if (!unsafeEvalEnabled) throw safeError;
    const varNames = Object.keys(vars);
    const varValues = varNames.map((key) => vars[key]);
    const func = new Function(...varNames, `"use strict"; return (${expression})`);
    return func(...varValues);
  }
}

async function executeApiCall(step, vars) {
  const method = String(step.method || 'GET').toUpperCase();
  const renderedHeaders = renderStructuredValue(step.headers || {}, vars);
  const renderedQuery = renderStructuredValue(step.query || {}, vars);
  const baseUrl = renderTemplate(step.url || step.endpoint || '', vars);
  if (!baseUrl) throw new Error('api.call requires url or endpoint');

  const url = new URL(baseUrl);
  Object.entries(renderedQuery || {}).forEach(([key, value]) => {
    if (value == null) return;
    if (Array.isArray(value)) {
      value.forEach((item) => url.searchParams.append(key, String(item)));
      return;
    }
    url.searchParams.set(key, String(value));
  });

  const init = { method, headers: { ...renderedHeaders } };
  const sourceValue = step.sourceKey ? vars[step.sourceKey] : undefined;
  const payload = step.body != null ? renderStructuredValue(step.body, vars) : sourceValue;

  if (!['GET', 'HEAD'].includes(method) && payload != null) {
    const bodyType = step.bodyType || (typeof payload === 'string' ? 'text' : 'json');
    if (bodyType === 'json') {
      if (!init.headers['Content-Type'] && !init.headers['content-type']) {
        init.headers['Content-Type'] = 'application/json';
      }
      init.body = JSON.stringify(payload);
    } else {
      init.body = String(payload);
    }
  }

  const response = await fetch(url, init);
  const body = await parseFetchResponse(response, step.responseType || 'auto');

  if (!response.ok && step.failOnStatus !== false) {
    throw new Error(`${method} ${url} failed with ${response.status}`);
  }

  if (step.includeMeta === false) return body;

  return {
    ok: response.ok,
    status: response.status,
    statusText: response.statusText,
    url: response.url,
    headers: Object.fromEntries(response.headers.entries()),
    body
  };
}

async function executeWebSearch(step, vars) {
  const query = renderTemplate(step.query || `{{${step.sourceKey || 'input'}}}`, vars);
  const provider = step.provider || 'duckduckgo';

  if (provider === 'duckduckgo') {
    const url = new URL('https://api.duckduckgo.com/');
    url.searchParams.set('q', query);
    url.searchParams.set('format', 'json');
    url.searchParams.set('no_redirect', '1');
    url.searchParams.set('no_html', '1');
    const response = await fetch(url);
    const data = await response.json();
    const relatedTopics = Array.isArray(data.RelatedTopics)
      ? data.RelatedTopics.flatMap((item) => item.Topics || item).filter(Boolean).slice(0, 5)
      : [];
    return {
      provider,
      query,
      heading: data.Heading || '',
      abstract: data.AbstractText || '',
      abstractUrl: data.AbstractURL || '',
      relatedTopics: relatedTopics.map((item) => ({
        text: item.Text || '',
        url: item.FirstURL || ''
      }))
    };
  }

  return executeApiCall({
    ...step,
    type: 'api.call',
    url: step.endpoint || step.url,
    query: {
      ...(step.query || {}),
      [step.queryParam || 'q']: query
    }
  }, vars);
}

async function executePromptProvider(step, vars) {
  const endpoint = renderTemplate(step.endpoint || step.url || 'https://api.openai.com/v1/chat/completions', vars);
  const model = renderTemplate(step.model || '{{model}}', vars);
  const apiKey = renderTemplate(step.apiKey || `{{${step.apiKeySourceKey || 'apiKey'}}}`, vars);
  const prompt = renderTemplate(step.prompt || `{{${step.sourceKey || 'input'}}}`, vars);
  const response = await executeApiCall({
    type: 'api.call',
    method: 'POST',
    url: endpoint,
    responseType: 'json',
    includeMeta: true,
    headers: {
      Authorization: apiKey ? `Bearer ${apiKey}` : undefined,
      'Content-Type': 'application/json'
    },
    body: {
      model,
      messages: Array.isArray(step.messages)
        ? renderStructuredValue(step.messages, vars)
        : [{ role: 'user', content: prompt }]
    }
  }, vars);
  return getValueAtPath(response, step.responsePath || 'body.choices.0.message.content');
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
    case 'prompt.generate':
      output = `[AI:${step.model || 'demo'}] ${renderTemplate(step.prompt || '{{input}}', vars)}`;
      break;
    case 'prompt.provider':
      output = await executePromptProvider(step, vars);
      break;
    case 'api.call':
      output = await executeApiCall(step, vars);
      break;
    case 'web.search':
      output = await executeWebSearch(step, vars);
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
      const filePath = resolveBuilderFilePath(step, outputsDir, `${workflowId}-${Date.now()}.txt`);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const content = String(vars[step.sourceKey || 'input'] || '');
      await fs.writeFile(filePath, content, 'utf8');
      output = { fileName: path.basename(filePath), path: filePath, bytes: Buffer.byteLength(content, 'utf8') };
      context.files = [...(context.files || []), output];
      break;
    }
    case 'file.write_json': {
      const filePath = resolveBuilderFilePath(step, outputsDir, `${workflowId}-${Date.now()}.json`);
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      const source = step.sourceKey ? vars[step.sourceKey] : step.value;
      const payload = renderStructuredValue(source, vars);
      const json = JSON.stringify(payload, null, Number(step.spacing || 2));
      await fs.writeFile(filePath, json, 'utf8');
      output = { fileName: path.basename(filePath), path: filePath, bytes: Buffer.byteLength(json, 'utf8') };
      context.files = [...(context.files || []), output];
      break;
    }
    case 'file.read_text': {
      const filePath = resolveBuilderFilePath(step, outputsDir, `${workflowId}.txt`);
      const content = await fs.readFile(filePath, 'utf8');
      output = step.parseJson ? parseJsonIfNeeded(content) : content;
      if (step.includeMeta) {
        output = {
          fileName: path.basename(filePath),
          path: filePath,
          content: output
        };
      }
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
    case 'db.test_connection': {
      if (!dbReadEnabled) {
        output = { ok: false, error: 'db.test_connection is disabled. Set BUILDER_DB_READ_ENABLED=true for trusted environments.' };
        break;
      }
      try {
        const query = renderTemplate(step.query || 'SELECT 1 as ok', vars);
        const startedAt = Date.now();
        const result = await getPool().query(query);
        output = {
          ok: true,
          label: step.label || 'default',
          durationMs: Date.now() - startedAt,
          rowCount: result.rowCount,
          sample: result.rows[0] || null
        };
      } catch (err) {
        output = { ok: false, label: step.label || 'default', error: err.message };
      }
      break;
    }
    case 'db.execute': {
      if (!dbReadEnabled) {
        output = { error: 'db.execute is disabled. Set BUILDER_DB_READ_ENABLED=true for trusted environments.' };
        break;
      }
      try {
        const query = renderTemplate(step.query || step.statement || '', vars);
        const result = await getPool().query(query);
        output = {
          ok: true,
          command: result.command,
          rowCount: result.rowCount,
          rows: Array.isArray(result.rows) ? result.rows : []
        };
        context.dbQueries = [...(context.dbQueries || []), { query, mode: 'execute', timestamp: new Date().toISOString() }];
      } catch (err) {
        output = { ok: false, error: err.message };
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
        output = evaluateBuilderExpression(expression, vars);
      } catch (err) {
        output = { error: `Math error: ${err.message}${unsafeEvalEnabled ? '' : ' Use the safe expression subset or enable BUILDER_UNSAFE_EVAL_ENABLED=true for trusted environments.'}` };
      }
      break;
    }
    case 'transform.conditional': {
      try {
        const condition = renderTemplate(step.condition || 'true', vars);
        output = evaluateBuilderExpression(condition, vars)
          ? renderTemplate(step.ifTrue || '', vars)
          : renderTemplate(step.ifFalse || '', vars);
      } catch (err) {
        output = { error: `Conditional error: ${err.message}${unsafeEvalEnabled ? '' : ' Use the safe expression subset or enable BUILDER_UNSAFE_EVAL_ENABLED=true for trusted environments.'}` };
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
      } else if (target === 'sessionRecords') {
        const nextRecords = Array.isArray(payload) ? payload : [payload];
        context.sessionRecords = [...(context.sessionRecords || []), ...cloneValue(nextRecords).filter(Boolean)];
      } else if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
        context.metadata = { ...(context.metadata || {}), ...cloneValue(payload) };
      } else {
        context.metadata = { ...(context.metadata || {}), [step.metadataKey || step.outputKey || 'value']: payload };
      }
      output = payload;
      break;
    }
    case 'output.shape': {
      const shaped = step.shape != null
        ? renderStructuredValue(step.shape, vars)
        : step.sourceKey
          ? vars[step.sourceKey]
          : {};
      output = shaped;
      if (step.setAsOutput) context.output = shaped;
      break;
    }
    case 'session.record': {
      let record = step.value != null ? renderStructuredValue(step.value, vars) : null;
      if (record == null && step.sourceKey) record = vars[step.sourceKey];
      if (record == null && step.template) record = renderTemplate(step.template, vars);
      const nextRecord = {
        id: uuid(),
        kind: step.kind || 'generic',
        name: step.recordName || step.outputKey || 'record',
        createdAt: new Date().toISOString(),
        payload: cloneValue(record)
      };
      context.sessionRecords = [...(context.sessionRecords || []), nextRecord];
      output = nextRecord;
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
        contextUsed: nestedStep.sourceKey ? [nestedStep.sourceKey] : [],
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
      sessionRecords: branchContext.sessionRecords || [],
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
  context.sessionRecords = [...(context.sessionRecords || []), ...branchResults.flatMap((result) => result.sessionRecords || [])];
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
      timeline.push({
        index,
        type: step.type,
        status: 'completed',
        startedAt,
        finishedAt: new Date().toISOString(),
        outputKey,
        contextUsed: [
          ...(step.sourceKey ? [step.sourceKey] : []),
          ...(step.template ? ['template'] : []),
          ...(step.query ? ['query'] : []),
          ...(step.responsePath ? [step.responsePath] : [])
        ],
        preview: typeof output === 'string' ? output.slice(0, 160) : output
      });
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
