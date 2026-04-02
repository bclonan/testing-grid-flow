# Load Testing

Runtime Grid now has a simple repeatable load-test entrypoint that exercises the live runtime through the public benchmark API rather than only through internal helpers.

## Goal

The purpose of load testing here is not just to produce a request-per-second number. It is to validate the whole core path:

```text
client
  -> benchmark API
  -> workflow creation
  -> worker claim and execution
  -> canonical writes to workflows/intents/events/artifacts
  -> runtime metrics and DB growth
```

## Commands

Fast local run:

```powershell
npm run load:test
```

Higher volume run:

```powershell
npm run load:test:heavy
```

Direct script usage:

```powershell
node scripts/load-test.js --count 100 --timeout-ms 180000 --poll-ms 1000
```

Optional parameters:

- `--api`
  Override the API base URL. Default is `http://localhost:3000`.
- `--count`
  Number of transaction workflows to create through the benchmark path.
- `--timeout-ms`
  Total time to wait for the benchmark workflow to complete.
- `--poll-ms`
  Poll interval for benchmark status.
- `--scenarios`
  Comma-separated scenario list such as `normal,low_credit,insufficient_funds`.

## What The Script Does

1. Reads `/api/runtime/metrics` before the run
2. Starts `POST /api/benchmarks/transaction`
3. Polls `/api/benchmarks/:id`
4. Reads `/api/runtime/metrics` after the run
5. Emits a structured report with:
   - benchmark result
   - throughput estimate
   - DB and runtime metric deltas
   - the core runtime path exercised

## Example Output Shape

```json
{
  "type": "runtime-grid-load-test",
  "api": "http://localhost:3000",
  "benchmark": {
    "status": "completed",
    "result": {
      "count": 50,
      "durationMs": 4300,
      "statusCounts": {
        "approved": 13,
        "needs_review": 25,
        "rejected": 12
      }
    }
  },
  "throughputPerSecond": 11.63,
  "metricsBefore": {
    "workflowCount": 240,
    "eventCount": 1192
  },
  "metricsAfter": {
    "workflowCount": 291,
    "eventCount": 1456
  },
  "metricDeltas": {
    "workflowCount": 51,
    "eventCount": 264
  }
}
```

## How To Read The Results

### Throughput

`throughputPerSecond` is a practical runtime number for the benchmark flow, not a general “all features” system limit.

### Workflow count delta

The workflow delta should roughly match:

- `+1` benchmark workflow
- `+N` transaction workflows

### Event and intent deltas

These numbers are usually more important than raw throughput because they show how much append-only pressure the run placed on the core tables.

### Session subscription delta

This should usually stay flat during benchmark-only runs. If it grows unexpectedly, some observer flow is attaching durable session rows during the test.

## Recommended Operator Pages During A Load Run

Open these while the load test runs:

- `http://localhost:3003/runtime-metrics.html`
- `http://localhost:3003/storage-manager.html`
- `http://localhost:3003/grid-collapse-expansion.html`

Use them to watch:

- active stream counts
- workflow fan-out
- DB growth
- canonical workflow vs expanded observer view

## Core Integrity Checks During Load

After a load run, confirm:

1. `/health` stays healthy
2. benchmark workflow reaches `completed`
3. transaction workflows land in valid statuses
4. runtime metrics remain readable
5. docs-site operator pages still load
6. smoke tests still pass

## Limits Of The Current Load Path

- This is a local/operator-grade load path, not a distributed performance harness
- It exercises benchmark and transaction flows most directly
- It does not simulate large SSE fleets or multi-node deployment behavior
- It is best used to catch regressions in worker throughput, DB growth, or benchmark durability

## Next Production-Level Enhancements

- add a mixed workload mode that includes builder runs and machine runs
- add CSV/JSON export of run histories
- add percentile timing summaries
- add Prometheus or OpenTelemetry export during benchmark runs
- add multi-process stream listener simulation
