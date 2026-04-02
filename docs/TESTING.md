# Testing And Validation

Runtime Grid now has three deliberate test layers:

1. Unit tests for repo-owned runtime code
2. Smoke tests for the live API/runtime stack
3. Playwright coverage for the docs site, builder, customer UI, ops UI, and production-style flows

The repo also now has a separate load-test entrypoint for exercising the runtime under sustained workflow creation pressure.

## Fast Commands

```powershell
npm test
npm run test:smoke
npm run test:e2e:chromium
npm run test:verify
npm run load:test
```

What each script does:

- `npm test`
  Runs the repo-scoped Jest unit suite under `tests/` only.
- `npm run test:smoke`
  Runs `scripts/api-smoke-test.js` against the live stack on `localhost`.
- `npm run test:e2e:chromium`
  Runs the current browser suite in Chromium for the fastest practical UI pass.
- `npm run test:verify`
  Runs unit + smoke + Chromium E2E in sequence.
- `npm run load:test`
  Runs the live benchmark-backed load-test flow and captures before/after runtime metrics.

## Why The Unit Harness Changed

The repo previously pointed `npm test` at raw Jest with no project config. In a workspace with `node_modules`, that makes it easy to accidentally collect dependency tests. The new harness fixes that by:

- restricting Jest to `tests/**/*.test.js`
- ignoring `node_modules`, `e2e`, `playwright-report`, and `test-results`
- collecting coverage only from repo-owned runtime packages

Configuration lives in:

- `jest.config.cjs`
- `package.json`

## Where To Add Tests

Use these locations:

- `tests/core/`
  Runtime behavior, intent surface logic, projection logic, pure orchestration helpers
- `tests/contracts/`
  Contract or DTO-level assertions if you add more exported shapes
- `e2e/`
  Browser and production-like integration flows
- `scripts/api-smoke-test.js`
  Cross-service validation for the live stack

## Writing Unit Tests

Prefer unit tests when:

- behavior is deterministic and does not require the database
- you are validating projection logic, intent resolution, or pure runtime behavior
- you want fast feedback while changing core abstractions

Example pattern:

```js
import { DeterministicIntentSurfaceRuntime } from '../../packages/core/src/intent-surface.js';

test('ops and customer see different affordances', async () => {
  // use a fake runtime with getWorkflow/createIntent
});
```

Current example:

- `tests/core/deterministic-intent-surface.test.js`

## Writing Smoke Coverage

Prefer smoke coverage when:

- the feature spans API + worker + database + projections
- you need to validate real orchestration behavior
- the feature should be part of local validation before shipping

Good smoke additions:

- new builder block types
- new observer/storage pages that should load from the docs site
- new workflow or session runtime flows
- new deterministic affordance endpoints

## Writing Playwright Coverage

Prefer Playwright when:

- a user interaction path matters
- copy, navigation, or affordance rendering needs verification
- a UI depends on backend-derived intent surfaces

Current UI coverage includes:

- docs homepage
- session kernel demo
- observer backend page
- workflow builder
- customer app
- bank ops app
- generic workflow API and production launch affordances

## Recommended Daily Flow

```powershell
.\START.ps1
npm test
npm run test:smoke
```

Then use Chromium E2E when you change UI or end-to-end flows:

```powershell
npm run test:e2e:chromium
```

Use the full browser matrix when making a broader release pass:

```powershell
npx playwright test
```

Use the load path when you want to watch DB growth, workflow fan-out, and benchmark durability under sustained creation pressure:

```powershell
npm run load:test
npm run load:test:heavy
```

## Operator Pages Worth Verifying

These pages are part of the real runtime surface and should stay green:

- `http://localhost:3003/`
- `http://localhost:3003/observer-backend.html`
- `http://localhost:3003/storage-manager.html`
- `http://localhost:3003/session-kernel.html`
- `http://localhost:3003/workflows.html`
- `http://localhost:3004/`
- `http://localhost:3003/grid-collapse-expansion.html`

## Load Testing

See:

- [LOAD_TESTING.md](LOAD_TESTING.md)

The load-test path uses the benchmark API and runtime metrics endpoint so it exercises the core orchestration loop, not just isolated helper functions.

## Notes

- Unit tests do not require the live stack.
- Smoke and Playwright tests do require the local services to be up.
- `npm run test:verify` is the best single command when you want confidence before a bigger change or handoff.
