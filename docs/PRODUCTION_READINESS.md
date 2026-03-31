# Production Readiness

Runtime Grid is now in a much better state for structured local and controlled-environment use, but it is not yet fully production ready by default.

## What is already in place

- durable workflow state in PostgreSQL
- intent claiming and worker-based execution
- event streaming and scoped workflow projections
- builder runs executed through the worker instead of the API process
- deterministic idempotency defaults on several write paths
- worker overlap protection
- smoke coverage for core runtime paths

## What is still not enough for production by itself

### 1. Authentication and authorization

The API is open and the browser apps assume trusted local access.

Before production:

- add auth for all write APIs
- add role-based access for customer, ops, admin, and audit views
- restrict who can launch workflows, publish channel messages, or add notes

### 2. Unsafe builder features

The builder supports powerful features that are intentionally risky:

- `db.read`
- `transform.math`
- `transform.conditional`

These are now gated by environment variables:

```text
BUILDER_DB_READ_ENABLED
BUILDER_UNSAFE_EVAL_ENABLED
```

For local trusted use, the Docker stack enables them in:

- [`infra/.env`](../infra/.env)

For production, leave them disabled unless the environment is trusted and you have added stronger controls.

Note:

- `transform.math` and `transform.conditional` now support a safer deterministic expression subset by default
- the remaining risk is the unsafe fallback path, which should stay disabled outside trusted environments

### 3. No external secret management

The stack does not yet integrate with a secrets manager or production-grade configuration controls.

Before production:

- move secrets out of plain env files
- use per-environment configuration
- rotate credentials

### 4. Transient run tracking and operational durability

Benchmarks are now persisted as workflow-backed `benchmark_run` records and executed through the worker, which is a meaningful improvement. Even so, the broader production rule still stands: user-visible execution state should never depend on one process instance.

Before production:

- keep removing process-local maps for any user-visible execution state
- add retention/cleanup rules for long-lived run history
- add restart and resume tests for operational flows

### 5. Builder policy layer

The builder should eventually support:

- allowed-step whitelists
- per-role step permissions
- query allowlists or adapters instead of raw arbitrary SQL
- safer expression evaluation instead of runtime code execution

## Recommended production checklist

1. Add authentication and role-based authorization
2. Disable unsafe builder features unless explicitly needed
3. Put secrets and config behind a real environment strategy
4. Persist all user-visible run state
5. Add rate limiting and request logging
6. Add audit retention rules
7. Add structured metrics and alerting
8. Add backup/restore and migration discipline
9. Add integration tests for auth and permission boundaries
10. Add deployment docs and environment promotion rules

## Current honest status

Current status:

- working and coherent for local/demo/internal trusted use
- structurally moving toward production shape
- not yet a secure production deployment by default

## Related docs

- [README](../README.md)
- [Local setup and extension](./LOCAL_SETUP_AND_EXTENSION.md)
- [AI Task Bot](./AI_TASK_BOT.md)
- [Builder transforms](./BUILDER_TRANSFORMS.md)
- [Troubleshooting](./TROUBLESHOOTING.md)
