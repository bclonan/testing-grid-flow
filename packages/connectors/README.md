# `@runtime-grid/connectors`

Small frontend and integration connector package for Runtime Grid.

Runtime Grid works best with this split:

```text
Frontend -> create intent or workflow request
Frontend -> observe workflow and scoped session state
Background orchestrator -> observe, execute, orchestrate follow-up intents, and write durable outputs
```

It provides:

- a session-scoped store for workflow IDs, parent/child IDs, refs, hashes, and current view
- path helpers for relative routes like `/:projectId/:fileId`
- a thin HTTP client for Runtime Grid endpoints
- SSE subscription helpers for scoped workflow views
- a small plugin surface for intercepting requests, responses, store changes, and events

## Install

```js
import {
  createRuntimeGridConnector,
  createScopedSessionStore,
  createRuntimeGridPlugin
} from '@runtime-grid/connectors';
```

Use this directly in bundled frontends and shared app packages. For plain static HTML pages, expose it through a browser module or use it from a server-rendered/frontend build step.

## Quick Example

```js
const store = createScopedSessionStore({
  ids: { workflowId: 'workflow-123', projectId: 'demo-project', fileId: 'file-0' },
  view: 'ops'
});

const connector = createRuntimeGridConnector({
  baseUrl: 'http://localhost:3000',
  store
});

const workflow = await connector.getWorkflow(store.getId('workflowId'));
const file = await connector.relative('/api/codebase/:projectId/:fileId').get();
const stream = connector.streamEvents({
  subscriptionType: 'workflow_view',
  onMessage(event) {
    console.log(event);
  }
});
```

## Main Pieces

### `createScopedSessionStore(initialState)`

Keeps the current frontend session scope in one place:

- `ids`
- `refs`
- `hashes`
- `view`
- `subscriptionType`
- `lastEventId`
- `metadata`

### `createRuntimeGridConnector(options)`

Creates a client with:

- `get`, `post`, `put`, `patch`
- `getWorkflow`
- `runBuilderWorkflow`
- `getBuilderWorkflow`
- `publishChannelMessage`
- `getCodebaseFile`
- `relative(template)`
- `streamEvents`

### `createRuntimeGridPlugin(definition)`

Creates plugins with optional hooks:

- `beforeRequest`
- `afterResponse`
- `beforeConnect`
- `onEvent`
- `onStoreChange`
- `extendClient`

## Relative Path Example

```js
store.setIds({ projectId: 'test-project', fileId: 'file-0' });
const file = await connector.relative('/api/codebase/:projectId/:fileId').get();
```

## Scoped Refs Example

```js
connector.createScopedRef('selected-file', {
  refId: 'file-0',
  hash: 'sha256:abc123',
  note: 'Current code file in this UI session'
});
```

## Full Docs

See [`../../docs/FRONTEND_CONNECTORS_AND_PLUGIN.md`](../../docs/FRONTEND_CONNECTORS_AND_PLUGIN.md).
