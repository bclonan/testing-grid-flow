import { SUBSCRIPTION_TYPES } from '@runtime-grid/contracts';

function trimSlashes(value) {
  return String(value || '').replace(/^\/+|\/+$/g, '');
}

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function buildQueryString(query = {}) {
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value == null || value === '') return;
    if (Array.isArray(value)) {
      value.forEach((item) => params.append(key, String(item)));
      return;
    }
    params.set(key, String(value));
  });
  const text = params.toString();
  return text ? `?${text}` : '';
}

export function joinRuntimePath(...segments) {
  return `/${segments.map(trimSlashes).filter(Boolean).join('/')}`;
}

export function resolveTemplatePath(template, values = {}) {
  return String(template || '').replace(/:([A-Za-z0-9_]+)/g, (_, key) => {
    const value = values[key];
    if (value == null || value === '') {
      throw new Error(`Missing route parameter ":${key}" for "${template}"`);
    }
    return encodeURIComponent(String(value));
  });
}

export function createRuntimeGridPlugin(definition = {}) {
  return {
    name: definition.name || 'runtime-grid-plugin',
    beforeRequest: definition.beforeRequest || null,
    afterResponse: definition.afterResponse || null,
    beforeConnect: definition.beforeConnect || null,
    onEvent: definition.onEvent || null,
    onStoreChange: definition.onStoreChange || null,
    extendClient: definition.extendClient || null
  };
}

export function createScopedSessionStore(initialState = {}) {
  const listeners = new Set();
  let state = {
    sessionId: initialState.sessionId || null,
    scopeKey: initialState.scopeKey || null,
    subscriptionType: initialState.subscriptionType || SUBSCRIPTION_TYPES.WORKFLOW_VIEW,
    view: initialState.view || 'raw',
    lastEventId: initialState.lastEventId || 0,
    ids: { ...(initialState.ids || {}) },
    refs: Array.isArray(initialState.refs) ? clone(initialState.refs) : [],
    hashes: { ...(initialState.hashes || {}) },
    metadata: { ...(initialState.metadata || {}) }
  };

  function notify() {
    const snapshot = clone(state);
    listeners.forEach((listener) => listener(snapshot));
  }

  return {
    getState() {
      return clone(state);
    },
    setState(nextState) {
      state = {
        ...state,
        ...clone(nextState),
        ids: { ...state.ids, ...(nextState.ids || {}) },
        hashes: { ...state.hashes, ...(nextState.hashes || {}) },
        metadata: { ...state.metadata, ...(nextState.metadata || {}) },
        refs: Array.isArray(nextState.refs) ? clone(nextState.refs) : state.refs
      };
      notify();
      return this.getState();
    },
    update(updater) {
      const next = updater(this.getState());
      return this.setState(next || {});
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setId(name, value) {
      state.ids[name] = value;
      notify();
      return this.getState();
    },
    setIds(values) {
      state.ids = { ...state.ids, ...clone(values) };
      notify();
      return this.getState();
    },
    getId(name) {
      return state.ids[name];
    },
    setView(view) {
      state.view = view;
      notify();
      return this.getState();
    },
    setLastEventId(lastEventId) {
      state.lastEventId = Number(lastEventId || 0);
      notify();
      return this.getState();
    },
    setHash(name, value) {
      state.hashes[name] = value;
      notify();
      return this.getState();
    },
    setRef(name, value) {
      const existingIndex = state.refs.findIndex((item) => item.name === name);
      const nextRef = { name, ...clone(value) };
      if (existingIndex === -1) state.refs.push(nextRef);
      else state.refs[existingIndex] = nextRef;
      notify();
      return this.getState();
    },
    removeRef(name) {
      state.refs = state.refs.filter((item) => item.name !== name);
      notify();
      return this.getState();
    },
    resolvePath(template, overrides = {}) {
      return resolveTemplatePath(template, {
        ...state.ids,
        ...state.hashes,
        ...overrides
      });
    }
  };
}

async function parseResponseBody(response) {
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) return response.json();
  return response.text();
}

export class RuntimeGridConnector {
  constructor(options = {}) {
    this.baseUrl = String(options.baseUrl || 'http://localhost:3000').replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl || globalThis.fetch;
    this.EventSourceImpl = options.EventSourceImpl || globalThis.EventSource;
    this.store = options.store || createScopedSessionStore();
    this.plugins = Array.isArray(options.plugins) ? options.plugins : [];

    if (typeof this.fetchImpl !== 'function') {
      throw new Error('RuntimeGridConnector requires fetchImpl or global fetch');
    }

    this.plugins.forEach((plugin) => {
      if (typeof plugin.extendClient === 'function') plugin.extendClient(this);
      if (typeof plugin.onStoreChange === 'function') {
        this.store.subscribe((nextState) => plugin.onStoreChange(nextState, this));
      }
    });
  }

  resolvePath(template, overrides = {}) {
    return this.store.resolvePath(template, overrides);
  }

  url(pathname, query = {}) {
    if (pathname.startsWith('http://') || pathname.startsWith('https://')) {
      return `${pathname}${buildQueryString(query)}`;
    }
    return `${this.baseUrl}${pathname}${buildQueryString(query)}`;
  }

  async request(pathname, options = {}) {
    const requestOptions = {
      method: options.method || 'GET',
      headers: { ...(options.headers || {}) }
    };

    if (options.body !== undefined) {
      requestOptions.body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body);
      if (!requestOptions.headers['Content-Type'] && !requestOptions.headers['content-type']) {
        requestOptions.headers['Content-Type'] = 'application/json';
      }
    }

    const requestContext = {
      client: this,
      path: pathname,
      query: options.query || {},
      options: requestOptions,
      state: this.store.getState()
    };

    for (const plugin of this.plugins) {
      if (typeof plugin.beforeRequest === 'function') {
        const patch = await plugin.beforeRequest(requestContext);
        if (patch && typeof patch === 'object') {
          requestContext.path = patch.path || requestContext.path;
          requestContext.query = patch.query || requestContext.query;
          requestContext.options = patch.options || requestContext.options;
        }
      }
    }

    const response = await this.fetchImpl(this.url(requestContext.path, requestContext.query), requestContext.options);
    const data = await parseResponseBody(response);

    if (!response.ok) {
      throw new Error(typeof data === 'object' && data?.error ? data.error : `Request failed with ${response.status}`);
    }

    let nextData = data;
    for (const plugin of this.plugins) {
      if (typeof plugin.afterResponse === 'function') {
        const transformed = await plugin.afterResponse({
          client: this,
          response,
          data: nextData,
          path: requestContext.path,
          query: requestContext.query
        });
        if (transformed !== undefined) nextData = transformed;
      }
    }

    return nextData;
  }

  get(pathname, query) {
    return this.request(pathname, { method: 'GET', query });
  }

  post(pathname, body, options = {}) {
    return this.request(pathname, { ...options, method: 'POST', body });
  }

  put(pathname, body, options = {}) {
    return this.request(pathname, { ...options, method: 'PUT', body });
  }

  patch(pathname, body, options = {}) {
    return this.request(pathname, { ...options, method: 'PATCH', body });
  }

  listWorkflows() {
    return this.get('/api/workflows');
  }

  getWorkflow(workflowId) {
    return this.get(resolveTemplatePath('/api/workflows/:workflowId', { workflowId }));
  }

  listMachineTemplates() {
    return this.get('/api/machines/templates');
  }

  startMachineRun(payload) {
    return this.post('/api/machines/runs', payload);
  }

  getMachineRun(workflowId) {
    return this.get(resolveTemplatePath('/api/machines/runs/:workflowId', { workflowId }));
  }

  observeMachineRun(workflowId, query = {}) {
    return this.get(resolveTemplatePath('/api/machines/runs/:workflowId/observe', { workflowId }), query);
  }

  getMachineAffordances(workflowId, query = {}) {
    return this.get(resolveTemplatePath('/api/machines/runs/:workflowId/affordances', { workflowId }), query);
  }

  executeMachineIntent(workflowId, intentKey, body = {}) {
    return this.post(resolveTemplatePath('/api/machines/runs/:workflowId/intents/:intentKey', { workflowId, intentKey }), body);
  }

  runBuilderWorkflow(payload) {
    return this.post('/api/builder/run', payload);
  }

  getBuilderWorkflow(workflowId) {
    return this.get(resolveTemplatePath('/api/builder/workflows/:workflowId', { workflowId }));
  }

  publishChannelMessage(workflowId, body) {
    return this.post(resolveTemplatePath('/api/channel-demo/:workflowId/publish', { workflowId }), body);
  }

  getCodebaseFile(projectId, fileId) {
    return this.get(resolveTemplatePath('/api/codebase/:projectId/:fileId', { projectId, fileId }));
  }

  createScopedRef(name, payload = {}) {
    const scopedRef = {
      name,
      workflowId: payload.workflowId || this.store.getId('workflowId') || null,
      parentId: payload.parentId || this.store.getId('parentId') || null,
      childId: payload.childId || this.store.getId('childId') || null,
      hash: payload.hash || null,
      refId: payload.refId || null,
      note: payload.note || null,
      metadata: payload.metadata || {}
    };
    this.store.setRef(name, scopedRef);
    return scopedRef;
  }

  streamEvents(options = {}) {
    if (typeof this.EventSourceImpl !== 'function') {
      throw new Error('RuntimeGridConnector requires EventSourceImpl or global EventSource for streaming');
    }

    const state = this.store.getState();
    const query = {
      subscriptionType: options.subscriptionType || state.subscriptionType || SUBSCRIPTION_TYPES.WORKFLOW_VIEW,
      workflowId: options.workflowId || state.ids.workflowId || null,
      view: options.view || state.view || 'raw',
      types: options.types || undefined,
      lastId: options.lastId || state.lastEventId || 0
    };

    const connectionContext = {
      client: this,
      query,
      state
    };

    for (const plugin of this.plugins) {
      if (typeof plugin.beforeConnect === 'function') plugin.beforeConnect(connectionContext);
    }

    const eventSource = new this.EventSourceImpl(this.url('/api/events/stream', connectionContext.query));

    eventSource.onmessage = (event) => {
      if (event.lastEventId) this.store.setLastEventId(event.lastEventId);

      let payload = event.data;
      try {
        payload = JSON.parse(event.data);
      } catch {
        payload = event.data;
      }

      if (payload?.workflowId) this.store.setId('workflowId', payload.workflowId);

      for (const plugin of this.plugins) {
        if (typeof plugin.onEvent === 'function') plugin.onEvent(payload, this, event);
      }

      if (typeof options.onMessage === 'function') options.onMessage(payload, event);
    };

    if (typeof options.onError === 'function') eventSource.onerror = options.onError;
    return eventSource;
  }

  relative(relativeTemplate, overrides = {}) {
    const path = this.store.resolvePath(relativeTemplate, overrides);
    return {
      get: (query) => this.get(path, query),
      post: (body, options) => this.post(path, body, options),
      put: (body, options) => this.put(path, body, options),
      patch: (body, options) => this.patch(path, body, options)
    };
  }
}

export function createRuntimeGridConnector(options = {}) {
  return new RuntimeGridConnector(options);
}
