# Frontend Connectors And Plugin Guide

This guide gives frontend teams and integration consumers one clean way to work with:

- session-scoped workflow IDs and nested IDs
- refs and hashes tied to the current user session
- relative routes like `/:projectId/:fileId`
- scoped workflow subscriptions
- reusable plugins for logging, auth, mapping, and UI state sync

The architectural flow this guide assumes is:

```text
UI or integration action -> intent
Intent -> observed by the runtime
Background orchestrator -> observes pending intents, executes work, and emits follow-up intents when needed
Execution -> writes to durable workflow destinations and optional scoped session stores
Subscribers and frontends -> observe scoped projections, refs, hashes, and local session state
```

The package for this lives in:

- [`packages/connectors/src/index.js`](../packages/connectors/src/index.js)

Use it when you want a frontend, plugin, or integration worker to keep one shared local session scope while talking to the Runtime Grid API.

## What Problem This Solves

Without a connector layer, each frontend has to manually manage:

- which workflow is currently selected
- which nested resource IDs belong to the active session
- which hashes or refs are relevant to the current screen
- how to reconnect SSE subscriptions
- how to resolve paths like `/api/codebase/:projectId/:fileId`
- how to keep event subscriptions aligned with the current scoped view

The connector package centralizes that into:

1. a scoped session store
2. a route resolver
3. a small API client
4. an SSE subscription helper
5. a plugin surface

It does not replace the runtime model. It is a frontend-side control layer for an intent-first, observer-driven system.

## Package

Import from:

```js
import {
  createScopedSessionStore,
  createRuntimeGridConnector,
  createRuntimeGridPlugin,
  joinRuntimePath,
  resolveTemplatePath
} from '@runtime-grid/connectors';
```

If your frontend uses a bundler such as Vite, Next.js, Webpack, or a shared app package, import the connector directly.

If your frontend is a plain static HTML page like some of the demo apps in this repo, wrap the connector in a small browser module first or continue using direct `fetch` and `EventSource` until that frontend is upgraded to a bundled setup.

## Core Concepts

### Session Scope

The scoped session store keeps the current frontend session's local context:

- `ids`
- `refs`
- `hashes`
- `view`
- `subscriptionType`
- `lastEventId`
- `metadata`

Typical `ids`:

- `workflowId`
- `accountId`
- `projectId`
- `fileId`
- `parentId`
- `childId`

Typical `refs`:

- selected file
- selected DB row
- selected channel message
- upstream artifact ref
- builder output file

Typical `hashes`:

- current content hash
- selected artifact state hash
- selected bundle hash

### Relative Routes

The connector can resolve route templates from the current session state:

```js
store.setIds({
  projectId: 'test-project',
  fileId: 'file-0'
});

const file = await connector.relative('/api/codebase/:projectId/:fileId').get();
```

This is the main answer to the "easy `/:id/:id` relative control" requirement. The frontend can keep the current active IDs in one store and resolve routes from that context instead of rebuilding URL logic on every screen.

### Scoped Views

The runtime already supports scoped workflow views such as:

- `raw`
- `customer`
- `ops`
- `audit`

The connector store keeps the current `view`, and the stream helper uses that automatically when subscribing to:

```js
subscriptionType: 'workflow_view'
```

That means the frontend is primarily an observer of workflow state and scoped projections, not the executor of workflow logic.

## Quick Start

### 1. Create a session store

```js
const store = createScopedSessionStore({
  sessionId: 'customer-session-1',
  view: 'customer',
  ids: {
    workflowId: 'workflow-123',
    accountId: 'account-456'
  },
  metadata: {
    surface: 'customer-web'
  }
});
```

### 2. Create the connector

```js
const connector = createRuntimeGridConnector({
  baseUrl: 'http://localhost:3000',
  store
});
```

### 3. Use API helpers

```js
const workflow = await connector.getWorkflow(store.getId('workflowId'));

const builderRun = await connector.runBuilderWorkflow({
  name: 'Frontend launched workflow',
  input: 'Summarize this request',
  variables: { priority: 'high' },
  steps: [
    { type: 'prompt.generate', prompt: 'Summarize: {{input}}', outputKey: 'summary' },
    { type: 'artifact.emit', sourceKey: 'summary', outputKey: 'final' }
  ]
});

store.setId('workflowId', builderRun.workflowId);
```

### 4. Subscribe to scoped workflow events

```js
const stream = connector.streamEvents({
  subscriptionType: 'workflow_view',
  onMessage(event) {
    console.log('Scoped event', event);
  },
  onError(error) {
    console.error(error);
  }
});
```

## Store API

### `createScopedSessionStore(initialState)`

Creates a local state store with subscribe/update helpers.

#### Initial state shape

```js
{
  sessionId: 'session-1',
  scopeKey: 'customer:workflow-123',
  subscriptionType: 'workflow_view',
  view: 'ops',
  lastEventId: 0,
  ids: {
    workflowId: 'workflow-123',
    projectId: 'test-project',
    fileId: 'file-0'
  },
  refs: [
    { name: 'selected-file', refId: 'file-0', hash: 'sha256:abc123' }
  ],
  hashes: {
    content: 'sha256:abc123'
  },
  metadata: {
    surface: 'workflow-builder-web'
  }
}
```

### Store methods

#### `getState()`

Returns a cloned snapshot of the current store state.

#### `setState(nextState)`

Merges a state patch into the store.

#### `update(updater)`

Lets you update from the previous snapshot.

#### `subscribe(listener)`

Listens for store changes.

#### `setId(name, value)` / `setIds(values)`

Sets one or more scoped IDs.

#### `getId(name)`

Gets a single scoped ID.

#### `setView(view)`

Sets the active scoped workflow view.

#### `setLastEventId(lastEventId)`

Tracks the last SSE event ID seen by the current session.

#### `setHash(name, value)`

Stores named hashes in the session scope.

#### `setRef(name, value)`

Stores or replaces a named ref object.

#### `removeRef(name)`

Removes a named ref.

#### `resolvePath(template, overrides)`

Builds a path from the current `ids` and `hashes`.

Example:

```js
store.setIds({ projectId: 'test-project', fileId: 'file-0' });
store.resolvePath('/api/codebase/:projectId/:fileId');
```

## Connector API

### `createRuntimeGridConnector(options)`

Creates a `RuntimeGridConnector` instance.

#### Options

- `baseUrl`
- `fetchImpl`
- `EventSourceImpl`
- `store`
- `plugins`

### Basic request helpers

#### `get(path, query)`
#### `post(path, body, options)`
#### `put(path, body, options)`
#### `patch(path, body, options)`

### Built-in runtime helpers

#### `listWorkflows()`
#### `getWorkflow(workflowId)`
#### `runBuilderWorkflow(payload)`
#### `getBuilderWorkflow(workflowId)`
#### `publishChannelMessage(workflowId, body)`
#### `getCodebaseFile(projectId, fileId)`

### Relative API helper

#### `relative(template, overrides)`

Returns small scoped request helpers:

```js
const nested = connector.relative('/api/codebase/:projectId/:fileId');
const file = await nested.get();
```

You can override one field while keeping the rest from the session:

```js
await connector.relative('/api/codebase/:projectId/:fileId', {
  fileId: 'file-2'
}).get();
```

### Scoped refs helper

#### `createScopedRef(name, payload)`

Creates a session-local ref record and stores it in the session store.

```js
connector.createScopedRef('selected-output-file', {
  workflowId: store.getId('workflowId'),
  refId: 'builder-output.txt',
  hash: 'sha256:feedbeef',
  note: 'Latest generated output file'
});
```

### Streaming helper

#### `streamEvents(options)`

Creates an SSE connection against `/api/events/stream`.

The helper automatically uses:

- `workflowId` from the store unless overridden
- `view` from the store unless overridden
- `lastEventId` from the store unless overridden

Example:

```js
const stream = connector.streamEvents({
  subscriptionType: 'workflow_view',
  onMessage(payload) {
    console.log(payload);
  }
});

window.addEventListener('beforeunload', () => stream.close());
```

## Plugin API

The package includes a lightweight plugin model so frontends and extension packages can add behavior without forking the connector.

### `createRuntimeGridPlugin(definition)`

Supported hooks:

- `beforeRequest`
- `afterResponse`
- `beforeConnect`
- `onEvent`
- `onStoreChange`
- `extendClient`

### Example: auth header plugin

```js
const authPlugin = createRuntimeGridPlugin({
  name: 'auth-header',
  beforeRequest({ options }) {
    return {
      options: {
        ...options,
        headers: {
          ...(options.headers || {}),
          Authorization: 'Bearer demo-token'
        }
      }
    };
  }
});
```

### Example: event logger plugin

```js
const loggerPlugin = createRuntimeGridPlugin({
  name: 'event-logger',
  onEvent(payload) {
    console.log('[runtime-grid:event]', payload);
  }
});
```

### Example: store sync plugin

```js
const workflowSyncPlugin = createRuntimeGridPlugin({
  name: 'workflow-sync',
  onEvent(payload, client) {
    if (payload?.workflowId) {
      client.store.setId('workflowId', payload.workflowId);
    }
  }
});
```

### Example: connector extension plugin

```js
const customEndpointsPlugin = createRuntimeGridPlugin({
  name: 'custom-endpoints',
  extendClient(client) {
    client.getChannelProjection = (workflowId) =>
      client.get(`/api/channel-demo/${workflowId}`);
  }
});
```

## Frontend Patterns

### Pattern 1: customer session

```js
const store = createScopedSessionStore({
  sessionId: 'customer-42',
  view: 'customer',
  ids: { workflowId: 'workflow-123', accountId: 'account-42' }
});

const connector = createRuntimeGridConnector({ baseUrl: 'http://localhost:3000', store });
connector.streamEvents({ subscriptionType: 'workflow_view' });
```

Use this when the UI should only display the customer projection for the active workflow.

### Pattern 2: ops console with nested IDs

```js
store.setIds({
  workflowId: 'workflow-123',
  projectId: 'test-project',
  fileId: 'file-0',
  parentId: 'batch-1',
  childId: 'item-7'
});

await connector.relative('/api/codebase/:projectId/:fileId').get();
```

Use this when the UI walks nested resources and should not rebuild URL paths in every component.

### Pattern 3: session-local refs and hashes

```js
store.setHash('selected-file', 'sha256:abc123');

connector.createScopedRef('selected-file', {
  refId: 'file-0',
  hash: 'sha256:abc123',
  note: 'Currently open file'
});
```

Use this when the frontend wants fast local control over selected references without mutating server-side workflow context.

## Recommended Rules

### Put these in workflow context

- IDs that other workers or subscribers need
- references that should survive page refresh or handoff
- shared docs and notes
- chain outputs and generated file refs

### Keep these in session scope

- current selected row
- expanded UI panel
- temporary nested resource ID
- current tab's selected file hash
- last seen event ID
- current subscriber view

### Good split

- runtime owns durable workflow state
- frontend store owns local session state
- plugin layer owns cross-cutting behavior

## Extending The Connector

If you need more endpoints, prefer one of these approaches:

### Option 1: project-local wrapper

```js
function createOpsConnector(baseConnector) {
  return {
    ...baseConnector,
    approve(workflowId, reason) {
      return baseConnector.post(`/api/workflows/${workflowId}/manual-approve`, { reason });
    }
  };
}
```

### Option 2: plugin extension

Use `extendClient` when you want a reusable plugin package.

### Option 3: package-level expansion

Add more named helpers directly in:

- [`packages/connectors/src/index.js`](../packages/connectors/src/index.js)

Do this when an endpoint is broadly useful across multiple frontends.

## Integration Notes

- The connector does not replace the runtime architecture.
- It is a frontend convenience layer over the existing API and SSE model.
- Frontends should prefer creating intents or workflow requests, then observing results rather than performing orchestration locally.
- Builder runs still create workflows and `chain.run` intents.
- Scoped workflow projections still come from the runtime event stream.
- The background orchestrator is the component that should observe pending intents, execute them, fan out follow-up intents, and write to durable destinations.
- Session refs and hashes are local by default unless you explicitly persist them into workflow context.

### Durable destinations

The orchestrator should be the writer for:

- workflow context
- artifacts
- runtime-managed files
- channel messages and projections
- durable references and docs
- optional scoped session databases when you choose to persist session-local state

The frontend session store should remain the lightweight local layer for current selection, active nested IDs, current hashes, and reconnect state.

## Recommended Next Steps

If you adopt this package in the existing apps, the natural next move is:

1. move each frontend to a shared connector instance
2. store active workflow/session IDs in the scoped session store
3. replace hand-built route strings with `relative(...)`
4. replace raw EventSource setup with `streamEvents(...)`
5. add one plugin for logging and one for auth

## Related Docs

- [Scoped Sessions](SCOPED_SESSIONS.md)
- [Subscriptions Guide](SUBSCRIPTIONS_GUIDE.md)
- [API Reference](API_REFERENCE.md)
- [Multi-Server And Arbitrary Sources](MULTI_SERVER_AND_SOURCE_WORKFLOWS.md)
- [Builder Transforms](BUILDER_TRANSFORMS.md)
