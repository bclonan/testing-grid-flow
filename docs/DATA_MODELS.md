# Data Models Reference

This document provides a comprehensive reference for all data models and database tables in the Runtime Grid system.

## Table of Contents

1. [Core Tables](#core-tables)
2. [Data Relationships](#data-relationships)
3. [Field Descriptions](#field-descriptions)
4. [Event Log Architecture](#event-log-architecture)

## Core Tables

### 1. **accounts**
Represents workflow accounts/organizations.

```sql
CREATE TABLE accounts (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique account identifier |
| `name` | TEXT | Account display name |
| `created_at` | TIMESTAMP | Account creation time |

---

### 2. **workflows**
Main workflow execution records. Each workflow represents a logical business process instance.

```sql
CREATE TABLE workflows (
  id uuid PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES accounts(id),
  name text NOT NULL,
  description text,
  status text DEFAULT 'active',
  created_at timestamp DEFAULT now(),
  updated_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique workflow identifier |
| `account_id` | UUID | Parent account (foreign key) |
| `name` | TEXT | Workflow display name |
| `description` | TEXT | Human-readable workflow description |
| `status` | TEXT | Current workflow status (active, paused, completed, failed) |
| `created_at` | TIMESTAMP | Workflow creation time |
| `updated_at` | TIMESTAMP | Last modification time |

---

### 3. **heads**
Represents the current HEAD (latest commit-like state) for each workflow. This is the DAG node that represents the current state.

```sql
CREATE TABLE heads (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  parent_id uuid REFERENCES heads(id),
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique HEAD node identifier |
| `workflow_id` | UUID | Related workflow |
| `parent_id` | UUID | Previous HEAD (forms DAG chain) |
| `created_at` | TIMESTAMP | HEAD creation time |

**Note:** HEADs form a directed acyclic graph (DAG). Each HEAD points to its parent, allowing workflow history traversal.

---

### 4. **intents**
Represents user intentions/requests to change workflow state. Intents trigger state transitions via HEAD updates.

```sql
CREATE TABLE intents (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  head_id uuid NOT NULL REFERENCES heads(id),
  type text NOT NULL,
  payload jsonb,
  status text DEFAULT 'pending',
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique intent identifier |
| `workflow_id` | UUID | Related workflow |
| `head_id` | UUID | HEAD state this intent applies to |
| `type` | TEXT | Intent type (approve, reject, modify, etc.) |
| `payload` | JSONB | Intent-specific data (flexible JSON) |
| `status` | TEXT | Intent status (pending, approved, rejected, executed) |
| `created_at` | TIMESTAMP | Intent creation time |

---

### 5. **claims**
Represents claims/assertions about workflow state. Used for validation and state verification.

```sql
CREATE TABLE claims (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  head_id uuid NOT NULL REFERENCES heads(id),
  claim_type text NOT NULL,
  claim_data jsonb,
  verified boolean DEFAULT false,
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique claim identifier |
| `workflow_id` | UUID | Related workflow |
| `head_id` | UUID | HEAD state this claim verifies |
| `claim_type` | TEXT | Type of claim (data_integrity, authorization, etc.) |
| `claim_data` | JSONB | Claim-specific validation data |
| `verified` | BOOLEAN | Whether claim has been verified |
| `created_at` | TIMESTAMP | Claim creation time |

---

### 6. **artifacts**
Processed output artifacts generated from workflow state. Consumed by frontends (not raw grid data). See [ARTIFACTS_GUIDE.md](./ARTIFACTS_GUIDE.md) for usage patterns.

```sql
CREATE TABLE artifacts (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  head_id uuid NOT NULL REFERENCES heads(id),
  artifact_type text NOT NULL,
  content jsonb NOT NULL,
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique artifact identifier |
| `workflow_id` | UUID | Related workflow |
| `head_id` | UUID | HEAD state that produced this artifact |
| `artifact_type` | TEXT | Type of artifact (summary, ui_state, decision_tree, etc.) |
| `content` | JSONB | Artifact content (structure depends on type) |
| `created_at` | TIMESTAMP | Artifact creation time |

---

### 7. **patch_bundles** ⚠️ DEPRECATED
Legacy table for bundled patches. See [DEPRECATIONS.md](./DEPRECATIONS.md).

**Recommendation:** Use `events` table with filtering instead. This table remains for backward compatibility.

---

### 8. **events**
Immutable event log - the bedrock of the runtime store. Every state change is recorded as an event. See [EVENTS_SCENARIOS.md](./EVENTS_SCENARIOS.md) for event types and patterns.

```sql
CREATE TABLE events (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  event_type text NOT NULL,
  event_data jsonb NOT NULL,
  sequence_number bigint,
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique event identifier |
| `workflow_id` | UUID | Related workflow |
| `event_type` | TEXT | Type of event (head_created, intent_submitted, artifact_generated, etc.) |
| `event_data` | JSONB | Event-specific data payload |
| `sequence_number` | BIGINT | Order within workflow event stream |
| `created_at` | TIMESTAMP | Event creation time |

**Architecture Principle:** Events are append-only and immutable. They form the single source of truth for workflow state.

---

### 9. **notes**
Workflow annotations and comments. For audit trails and user feedback.

```sql
CREATE TABLE notes (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  head_id uuid NOT NULL REFERENCES heads(id),
  author text,
  content text NOT NULL,
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique note identifier |
| `workflow_id` | UUID | Related workflow |
| `head_id` | UUID | HEAD state this note references |
| `author` | TEXT | User who created note |
| `content` | TEXT | Note text |
| `created_at` | TIMESTAMP | Note creation time |

---

### 10. **schedules**
Scheduled state transitions and timed workflow actions.

```sql
CREATE TABLE schedules (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  scheduled_for timestamp NOT NULL,
  action text NOT NULL,
  action_data jsonb,
  status text DEFAULT 'pending',
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique schedule identifier |
| `workflow_id` | UUID | Related workflow |
| `scheduled_for` | TIMESTAMP | When action should execute |
| `action` | TEXT | Action type (transition, notify, escalate) |
| `action_data` | JSONB | Action parameters |
| `status` | TEXT | Schedule status (pending, executed, cancelled) |
| `created_at` | TIMESTAMP | Schedule creation time |

---

### 11. **schedule_runs**
Execution records for scheduled actions.

```sql
CREATE TABLE schedule_runs (
  id uuid PRIMARY KEY,
  schedule_id uuid NOT NULL REFERENCES schedules(id),
  executed_at timestamp,
  result text,
  error_message text,
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique run identifier |
| `schedule_id` | UUID | Related schedule |
| `executed_at` | TIMESTAMP | When the action actually executed |
| `result` | TEXT | Execution result (success, failure, retry) |
| `error_message` | TEXT | Error details if execution failed |
| `created_at` | TIMESTAMP | Record creation time |

---

### 12. **grid_dictionary** ⚠️ EXPLORATORY
Semantic grid encoding dictionary. Used by grid engine for encoding/decoding.

```sql
CREATE TABLE grid_dictionary (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  key text NOT NULL,
  encoding text NOT NULL,
  created_at timestamp DEFAULT now()
);
```

**Note:** Grid encoding is exploratory. For frontend consumption, use artifacts instead (see ADR-002).

---

### 13. **grid_regions**
Geographic or logical regions in semantic grid. Used for grid-based analysis.

```sql
CREATE TABLE grid_regions (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  region_key text NOT NULL,
  bounds jsonb,
  created_at timestamp DEFAULT now()
);
```

---

### 14. **grid_overlays**
Overlays applied to grid for visualization and analysis. See [ARTIFACTS_GUIDE.md](./ARTIFACTS_GUIDE.md#overlays) for overlay patterns.

```sql
CREATE TABLE grid_overlays (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  head_id uuid NOT NULL REFERENCES heads(id),
  overlay_type text NOT NULL,
  grid_data jsonb NOT NULL,
  created_at timestamp DEFAULT now()
);
```

| Field | Type | Purpose |
|-------|------|---------|
| `id` | UUID | Unique overlay identifier |
| `workflow_id` | UUID | Related workflow |
| `head_id` | UUID | HEAD state this overlay represents |
| `overlay_type` | TEXT | Overlay type (heatmap, regions, decisions, etc.) |
| `grid_data` | JSONB | Grid data in semantic encoding |
| `created_at` | TIMESTAMP | Overlay creation time |

---

### 15. **grid_projection_manifests**
Metadata for grid projections and transformations.

```sql
CREATE TABLE grid_projection_manifests (
  id uuid PRIMARY KEY,
  workflow_id uuid NOT NULL REFERENCES workflows(id),
  manifest_type text NOT NULL,
  manifest_data jsonb,
  created_at timestamp DEFAULT now()
);
```

---

## Data Relationships

```
accounts (1) ──→ (many) workflows
                    ↓
                   heads (DAG chain)
                    ↓
workflows (1) ──→ (many) intents
workflows (1) ──→ (many) claims
workflows (1) ──→ (many) artifacts
workflows (1) ──→ (many) events (immutable log)
workflows (1) ──→ (many) notes
workflows (1) ──→ (many) schedules ──→ schedule_runs
workflows (1) ──→ (many) grid_*
```

---

## Field Descriptions

### Common Fields

| Field | Type | Description |
|-------|------|-------------|
| `id` | UUID | Primary key - uniquely identifies record across all instances |
| `*_id` | UUID | Foreign key reference to parent record |
| `created_at` | TIMESTAMP | Record creation timestamp (set once, never updated) |
| `updated_at` | TIMESTAMP | Last modification timestamp (can be updated) |
| `status` | TEXT | State field tracking record lifecycle |
| `*_data` | JSONB | Flexible JSON payload for type-specific data |

### JSONB Fields

The system extensively uses PostgreSQL's JSONB type for flexible, structured data:

- **payload** - Intent-specific parameters
- **claim_data** - Validation criteria and results
- **content** - Artifact output (format varies by artifact_type)
- **event_data** - Event-specific details
- **action_data** - Schedule action parameters
- **bounds** - Geographic or logical bounds
- **grid_data** - Semantic grid encoding
- **manifest_data** - Grid projection metadata

---

## Event Log Architecture

The `events` table is the bedrock of the system (see ADR-001):

1. **Immutable:** Events are only written, never updated
2. **Ordered:** `sequence_number` ensures consistent ordering
3. **Complete:** All state changes recorded as events
4. **Queryable:** Events can be filtered by type, date, workflow

### Event Types

For comprehensive event type documentation, see [EVENTS_SCENARIOS.md](./EVENTS_SCENARIOS.md).

Common event types include:
- `head_created` - New HEAD state created
- `intent_submitted` - New intent received
- `artifact_generated` - Artifact created
- `state_transition` - Workflow state changed
- `schedule_triggered` - Scheduled action executed

---

## Subscriptions & Filtering

Events can be subscribed to and filtered. See [SUBSCRIPTIONS_GUIDE.md](./SUBSCRIPTIONS_GUIDE.md) for detailed subscription patterns.

---

## Related Documentation

- [ARTIFACTS_GUIDE.md](./ARTIFACTS_GUIDE.md) - How artifacts are structured and used
- [EVENTS_SCENARIOS.md](./EVENTS_SCENARIOS.md) - Event types and usage patterns
- [SUBSCRIPTIONS_GUIDE.md](./SUBSCRIPTIONS_GUIDE.md) - How to subscribe to events
- [CREATING_ACTIONS.md](./CREATING_ACTIONS.md) - How to create workflow actions
- [SCOPED_SESSIONS.md](./SCOPED_SESSIONS.md) - Session management
- [DEPRECATIONS.md](./DEPRECATIONS.md) - Deprecated patterns and areas to update

---

## Quick Reference

### Find a Workflow's Current State
```sql
SELECT h.*, a.content FROM heads h
JOIN artifacts a ON a.head_id = h.id
WHERE h.workflow_id = '...' AND a.artifact_type = 'state_summary'
ORDER BY h.created_at DESC LIMIT 1;
```

### Get Workflow Event History
```sql
SELECT * FROM events 
WHERE workflow_id = '...' 
ORDER BY sequence_number ASC;
```

### Find Recent Intent Submissions
```sql
SELECT * FROM intents
WHERE workflow_id = '...' AND created_at > now() - interval '1 hour'
ORDER BY created_at DESC;
```

### Check Artifact Generation Timeline
```sql
SELECT artifact_type, COUNT(*), MAX(created_at)
FROM artifacts
WHERE workflow_id = '...'
GROUP BY artifact_type;
```

---

Last updated: March 30, 2026
