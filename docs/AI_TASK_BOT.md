# AI Task Bot

The AI Task Bot lives at:

- `http://localhost:3003/ai-task-bot.html`

It is a browser UI for launching builder workflows through the Runtime Grid API.

## What it does now

The bot is no longer limited to selecting a few AI helper checkboxes. It can launch chains that include:

- a workflow name
- task type and priority
- a task description
- a primary prompt or seed input
- initial variables
- references
- shared docs
- custom chain steps
- parallel branches

The UI submits runs to:

```text
POST /api/builder/run
```

That call creates the workflow and queues a `chain.run` intent. The background worker performs the actual chain execution.

## Main inputs

### Workflow Name

Human-friendly label for the run.

### Task Type and Priority

Convenience metadata added into the workflow context.

### Primary Prompt or Seed Input

The initial `input` value for the chain.

### Helper Presets

These are optional shortcuts. They can generate a starter chain, but they are not the source of truth for execution.

### Initial Variables

JSON object merged into the workflow’s starting `variables`.

### References

JSON array of references that should travel with the workflow context.

### Shared Docs

JSON array of context docs/notes that downstream steps can extend.

### Chain Steps

JSON array of builder steps. This is the authoritative execution plan.

## Supported chain features exposed by the bot

- `ai.mock`
- `db.read`
- `transform.template`
- `transform.uppercase`
- `transform.concat`
- `transform.regex`
- `transform.math`
- `transform.conditional`
- `json.extract`
- `file.write_text`
- `delay.wait`
- `context.merge`
- `parallel.group`
- `artifact.emit`

## Parallel orchestration

`parallel.group` lets you run multiple branches against the same base context. Each branch can produce outputs that are merged back into the parent workflow context after completion.

That means the bot can now model flows like:

1. start with a prompt and variables
2. read supporting records from the DB
3. branch into analysis and reporting work
4. merge notes or docs back into shared context
5. emit a final artifact

## Streaming and observability

The UI can subscribe to the workflow event stream using:

```text
GET /api/events/stream?subscriptionType=workflow_view&workflowId=...&view=raw
```

It also supports live stream views for:

- raw
- customer
- ops
- audit
- firehose

## Typical usage

1. Start the local stack with [`START.ps1`](../START.ps1) or Docker Compose.
2. Open `http://localhost:3003/ai-task-bot.html`.
3. Fill in the workflow name, description, and input.
4. Add variables, references, and shared docs if needed.
5. Edit the JSON chain steps.
6. Launch the run.
7. Watch progress, steps, metrics, and event stream updates.

## Notes for extension

If you add a new step type to the builder runtime:

1. update [`apps/api/src/index.js`](../apps/api/src/index.js)
2. update [`scripts/api-smoke-test.js`](../scripts/api-smoke-test.js)
3. update [`BUILDER_TRANSFORMS.md`](./BUILDER_TRANSFORMS.md)
4. update the bot help text if the new step should be discoverable in the UI

## Related docs

- [Local setup and extension guide](./LOCAL_SETUP_AND_EXTENSION.md)
- [Builder transforms](./BUILDER_TRANSFORMS.md)
- [API reference](./API_REFERENCE.md)
- [Troubleshooting](./TROUBLESHOOTING.md)
