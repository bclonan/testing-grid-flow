# `@runtime-grid/connectors`

Frontend and service connector package for Runtime Grid.

Use this package when you want a thin client over the runtime without hand-building routes for:

- workflows
- machine runs
- builder chains
- scoped refs
- relative `/:id/:id` resource paths
- scoped event streaming

The intended split is:

```text
client -> submit workflow request or intent
client -> observe projection or scoped state
worker/orchestrator -> execute and write durable outputs
```

## Install

```js
import {
  createRuntimeGridConnector,
  createScopedSessionStore,
  createRuntimeGridPlugin
} from '@runtime-grid/connectors';
```

## Quick Start

```js
const store = createScopedSessionStore({
  ids: { workflowId: 'workflow-123', projectId: 'demo-project', fileId: 'file-0' },
  view: 'ops'
});

const client = createRuntimeGridConnector({
  baseUrl: 'http://localhost:3000',
  store
});

const workflow = await client.getWorkflow(store.getId('workflowId'));
const file = await client.relative('/api/codebase/:projectId/:fileId').get();
```

## Machine Run Example

```js
const client = createRuntimeGridConnector({ baseUrl: 'http://localhost:3000' });

const started = await client.startMachineRun({
  machineId: 'nightly-sync-machine',
  scopeKey: 'ops/nightly',
  templateId: 'api-file-session-broadcast',
  name: 'Nightly health sync',
  input: 'health check',
  idempotencyKey: 'machine-demo:nightly-sync:001'
});

const observe = await client.observeMachineRun(started.workflowId, {
  observerId: 'ops-panel',
  observerRole: 'machine'
});
```

## Main Pieces

### `createScopedSessionStore(initialState)`

Tracks current scoped client state:

- `sessionId`
- `scopeKey`
- `subscriptionType`
- `view`
- `lastEventId`
- `ids`
- `refs`
- `hashes`
- `metadata`

### `createRuntimeGridConnector(options)`

Creates a thin runtime client with:

- `get`, `post`, `put`, `patch`
- `listWorkflows()`
- `getWorkflow(workflowId)`
- `listMachineTemplates()`
- `startMachineRun(payload)`
- `getMachineRun(workflowId)`
- `observeMachineRun(workflowId, query)`
- `getMachineAffordances(workflowId, query)`
- `executeMachineIntent(workflowId, intentKey, body)`
- `runBuilderWorkflow(payload)`
- `getBuilderWorkflow(workflowId)`
- `publishChannelMessage(workflowId, body)`
- `getCodebaseFile(projectId, fileId)`
- `createScopedRef(name, payload)`
- `relative(template)`
- `streamEvents(options)`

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
const file = await client.relative('/api/codebase/:projectId/:fileId').get();
```

## Scoped Ref Example

```js
client.createScopedRef('selected-file', {
  refId: 'file-0',
  hash: 'sha256:abc123',
  note: 'Current code file in this UI session'
});
```

## Event Streaming Example

```js
const stream = client.streamEvents({
  subscriptionType: 'workflow_view',
  workflowId: store.getId('workflowId'),
  view: 'ops',
  onMessage(payload) {
    console.log(payload);
  }
});
```

## Docs

- [Frontend connectors and plugin guide](../../docs/FRONTEND_CONNECTORS_AND_PLUGIN.md)
- [API reference](../../docs/API_REFERENCE.md)
