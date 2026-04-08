# Artifacts Guide

> Status: Secondary reference. Start with [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md) and [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md) first. Use this guide when you need deeper detail on artifact behavior specifically.

This guide explains how artifacts work in the Runtime Grid system, how to create them, and how frontends consume them.

## Table of Contents

1. [What are Artifacts?](#what-are-artifacts)
2. [Core Principle](#core-principle)
3. [Artifact Types](#artifact-types)
4. [Creating Artifacts](#creating-artifacts)
5. [Artifact Lifecycle](#artifact-lifecycle)
6. [Frontend Consumption](#frontend-consumption)
7. [Best Practices](#best-practices)
8. [Examples](#examples)

---

## What are Artifacts?

Artifacts are **processed, human-readable outputs** generated from workflow state. They bridge the gap between:

- **Complex internal state** (grid encodings, DAG structures, raw events)
- **Simple frontend needs** (UI data, decision trees, summaries)

### Key Characteristics

✅ **Pre-computed:** Generated once, stored, reused  
✅ **Cacheable:** Can be cached in frontend or CDN  
✅ **Versioned:** One artifact per HEAD state  
✅ **Type-specific:** Different formats for different use cases  
✅ **Immutable:** Never updated, new version creates new artifact  

---

## Core Principle

**Frontends consume artifacts and heads, not raw grid math** (ADR-002)

This principle ensures:
- Frontends don't need to understand grid semantics
- Artifacts provide the exact data shape frontends need
- Backend can evolve algorithms without breaking frontends
- Consistent outputs across multiple frontend implementations

---

## Artifact Types

### 1. **state_summary**

High-level workflow state snapshot.

**Purpose:** Frontends need quick status updates without full details.

**Schema:**
```json
{
  "workflow_id": "uuid",
  "head_id": "uuid",
  "status": "active|paused|completed|failed",
  "current_stage": "string",
  "completion_percentage": 0-100,
  "last_update": "ISO8601 timestamp",
  "actor_count": "integer",
  "pending_intents": "integer",
  "next_action": "string (optional)"
}
```

**Example:**
```json
{
  "workflow_id": "550e8400-e29b-41d4-a716-446655440000",
  "head_id": "650e8400-e29b-41d4-a716-446655440001",
  "status": "active",
  "current_stage": "approval",
  "completion_percentage": 45,
  "last_update": "2026-03-30T14:22:33Z",
  "actor_count": 3,
  "pending_intents": 2,
  "next_action": "Manager approval required"
}
```

**Use Cases:**
- Dashboard widgets
- List views showing workflow progress
- Quick status checks

---

### 2. **ui_state**

Complete UI state snapshot for rebuilding frontend UI.

**Purpose:** Frontends can rebuild entire UI from single artifact.

**Schema:**
```json
{
  "workflow_id": "uuid",
  "head_id": "uuid",
  "form_state": {
    "fields": [
      {
        "name": "string",
        "value": "any",
        "type": "string",
        "readonly": "boolean",
        "validation_errors": ["string"]
      }
    ],
    "is_valid": "boolean",
    "can_submit": "boolean"
  },
  "visible_sections": ["string array"],
  "disabled_actions": ["string array"],
  "metadata": {
    "version": "integer",
    "generated_at": "ISO8601 timestamp"
  }
}
```

**Example:**
```json
{
  "workflow_id": "550e8400-e29b-41d4-a716-446655440000",
  "head_id": "650e8400-e29b-41d4-a716-446655440001",
  "form_state": {
    "fields": [
      {
        "name": "vendor_name",
        "value": "Acme Corp",
        "type": "text",
        "readonly": true,
        "validation_errors": []
      },
      {
        "name": "amount",
        "value": "50000",
        "type": "number",
        "readonly": false,
        "validation_errors": []
      }
    ],
    "is_valid": true,
    "can_submit": true
  },
  "visible_sections": ["summary", "details", "approvals"],
  "disabled_actions": ["cancel", "revert"],
  "metadata": {
    "version": 3,
    "generated_at": "2026-03-30T14:22:33Z"
  }
}
```

**Use Cases:**
- Full-page workflow redraw
- Form state persistence
- Session recovery

---

### 3. **decision_tree**

Decision logic and branching paths.

**Purpose:** Show users available actions and predicted outcomes.

**Schema:**
```json
{
  "workflow_id": "uuid",
  "head_id": "uuid",
  "decisions": [
    {
      "id": "string",
      "type": "approval|reject|escalate|custom",
      "label": "string",
      "description": "string",
      "next_state": "string",
      "can_execute": "boolean",
      "warning": "string (optional)",
      "requires_input": [
        {
          "name": "string",
          "type": "string",
          "required": "boolean"
        }
      ]
    }
  ],
  "current_path": ["string array of decision IDs"],
  "alternative_paths": [["string array"], ["string array"]]
}
```

**Example:**
```json
{
  "workflow_id": "550e8400-e29b-41d4-a716-446655440000",
  "head_id": "650e8400-e29b-41d4-a716-446655440001",
  "decisions": [
    {
      "id": "approve",
      "type": "approval",
      "label": "Approve Payment",
      "description": "Approve and proceed to payment",
      "next_state": "payment_processing",
      "can_execute": true,
      "requires_input": []
    },
    {
      "id": "request_changes",
      "type": "custom",
      "label": "Request Changes",
      "description": "Request vendor to modify terms",
      "next_state": "vendor_revision",
      "can_execute": true,
      "requires_input": [
        {
          "name": "reason",
          "type": "text",
          "required": true
        }
      ]
    },
    {
      "id": "escalate",
      "type": "escalate",
      "label": "Escalate to CFO",
      "description": "Escalate for executive review",
      "next_state": "executive_review",
      "can_execute": false,
      "warning": "Can only escalate if amount > $100,000",
      "requires_input": []
    }
  ],
  "current_path": ["approve"],
  "alternative_paths": [["request_changes"], ["escalate"]]
}
```

**Use Cases:**
- Decision flow UI
- Next action suggestions
- Step-by-step workflows

---

### 4. **audit_trail**

Historical record of state changes and actions.

**Purpose:** Compliance, debugging, user accountability.

**Schema:**
```json
{
  "workflow_id": "uuid",
  "events": [
    {
      "timestamp": "ISO8601",
      "event_type": "string",
      "actor": "string (user ID or system)",
      "action": "string",
      "change": {
        "before": "any",
        "after": "any"
      },
      "notes": "string (optional)"
    }
  ],
  "summary": {
    "total_actions": "integer",
    "distinct_actors": "integer",
    "time_range": {
      "start": "ISO8601",
      "end": "ISO8601"
    }
  }
}
```

**Use Cases:**
- Audit screens
- Action history views
- Compliance reports

---

### 5. **performance_metrics**

System performance data for runtime analysis.

**Purpose:** Monitor workflow efficiency, identify bottlenecks.

**Schema:**
```json
{
  "workflow_id": "uuid",
  "metrics": {
    "processing_time_ms": "integer",
    "head_chain_depth": "integer",
    "event_count": "integer",
    "state_transitions": "integer",
    "average_decision_time_ms": "number",
    "backlog_size": "integer"
  },
  "benchmarks": {
    "p50_ms": "number",
    "p95_ms": "number",
    "p99_ms": "number"
  },
  "generated_at": "ISO8601 timestamp"
}
```

---

### 6. **overlays**

Grid visualization overlays for spatial/semantic analysis.

**Purpose:** Visualize grid state, regions, decisions spatially.

**Schema:**
```json
{
  "workflow_id": "uuid",
  "head_id": "uuid",
  "overlay_type": "heatmap|regions|decisions|path",
  "grid_dimensions": {
    "width": "integer",
    "height": "integer",
    "depth": "integer (optional)"
  },
  "layers": [
    {
      "name": "string",
      "type": "heatmap|polygon|markers",
      "data": "encoded grid data",
      "color_scheme": "string (optional)"
    }
  ],
  "metadata": {
    "scope": "string",
    "resolution": "string"
  }
}
```

---

### 7. **custom_type**

Application-specific artifact type.

**Purpose:** Support domain-specific outputs.

**Schema:** Application-defined via `artifact_type` + `content`

**Example - "order_manifest":**
```json
{
  "order_id": "uuid",
  "items": [
    {
      "sku": "string",
      "quantity": "integer",
      "status": "string"
    }
  ],
  "shipping_address": "string",
  "estimated_delivery": "ISO8601"
}
```

---

## Creating Artifacts

### 1. Automatic Generation

Artifacts auto-generate during workflow state transitions:

```javascript
// When HEAD changes, system automatically:
// 1. Reads new HEAD state
// 2. Computes artifacts for HEAD-specific types
// 3. Stores in artifacts table
// 4. Notifies subscribers

async function onHeadCreated(newHeadId) {
  const headState = await runtime.getHeadState(newHeadId);
  const stateSummary = await generateStateSummary(headState);
  const uiState = await generateUiState(headState);
  
  // Store artifacts
  await db.artifacts.insert({
    head_id: newHeadId,
    artifact_type: 'state_summary',
    content: stateSummary
  });
  
  await db.artifacts.insert({
    head_id: newHeadId,
    artifact_type: 'ui_state',
    content: uiState
  });
}
```

### 2. Programmatic Generation

Compute artifacts on-demand:

```javascript
// Generate artifact for specific HEAD
async function generateArtifact(workflowId, headId, artifactType) {
  const head = await runtime.getHead(headId);
  
  let content;
  switch(artifactType) {
    case 'state_summary':
      content = await runtime.summarizeState(head);
      break;
    case 'decision_tree':
      content = await runtime.computeDecisions(head);
      break;
    case 'ui_state':
      content = await runtime.renderUiState(head);
      break;
    default:
      throw new Error(`Unknown artifact type: ${artifactType}`);
  }
  
  // Store in database
  await db.artifacts.insert({
    workflow_id: workflowId,
    head_id: headId,
    artifact_type: artifactType,
    content: content
  });
}
```

### 3. Custom Generation

Create domain-specific generators:

```javascript
// app/artifacts/generators/order-manifest.js
export async function generateOrderManifest(head) {
  const orders = await head.getRelatedOrders();
  
  return {
    order_id: head.workflow_id,
    items: orders.map(order => ({
      sku: order.sku,
      quantity: order.quantity,
      status: order.status
    })),
    shipping_address: head.getShippingAddress(),
    estimated_delivery: calculateDeliveryDate(orders)
  };
}

// Register generator
artifactRegistry.register('order_manifest', generateOrderManifest);
```

---

## Artifact Lifecycle

```
HEAD Created
    ↓
[Trigger] Auto-generation
    ↓
Compute artifact content
    ↓
Store in artifacts table
    ↓
Cache (optional)
    ↓
Notify subscribers
    ↓
Frontend receives update
    ↓
Frontend renders artifact
    ↓
User sees current state
```

### Versioning

Each HEAD has its own set of artifacts:

```
HEAD v1 → artifact_state_summary v1
HEAD v2 → artifact_state_summary v2
HEAD v3 → artifact_state_summary v3 (current)
```

Frontends can:
- Display current artifacts (HEAD v3)
- Compare with historical artifacts (HEAD v1 vs HEAD v2)
- Compute diffs between versions

---

## Frontend Consumption

### 1. Fetch Artifact

```javascript
// Fetch latest state_summary for workflow
async function getWorkflowStatus(workflowId) {
  const response = await fetch(
    `/api/workflows/${workflowId}/artifacts/state_summary`
  );
  return response.json();
}

// Response
{
  "workflow_id": "550e8400-e29b-41d4-a716-446655440000",
  "head_id": "650e8400-e29b-41d4-a716-446655440001",
  "status": "active",
  "completion_percentage": 45,
  ...
}
```

### 2. Subscribe to Updates

```javascript
// Use event stream to subscribe to artifact changes
const eventSource = new EventSource(
  `/api/events/stream?workflowId=${workflowId}&types=artifact_generated`
);

eventSource.onmessage = (event) => {
  const { artifact_type, artifact_id } = JSON.parse(event.data);
  
  // Fetch new artifact
  fetchArtifact(workflowId, artifact_type);
};
```

### 3. Render Artifact

```javascript
// React component example
export function WorkflowStatus({ workflowId }) {
  const [artifact, setArtifact] = useState(null);
  
  useEffect(() => {
    // Initial fetch
    fetch(`/api/workflows/${workflowId}/artifacts/state_summary`)
      .then(r => r.json())
      .then(setArtifact);
    
    // Subscribe
    const es = new EventSource(
      `/api/events/stream?workflowId=${workflowId}`
    );
    
    es.onmessage = async (e) => {
      const data = JSON.parse(e.data);
      if (data.event_type === 'artifact_generated') {
        const updated = await fetch(
          `/api/workflows/${workflowId}/artifacts/state_summary`
        ).then(r => r.json());
        setArtifact(updated);
      }
    };
    
    return () => es.close();
  }, [workflowId]);
  
  if (!artifact) return <div>Loading...</div>;
  
  return (
    <div className="status">
      <h2>{artifact.current_stage}</h2>
      <div className="progress">
        <div style={{width: `${artifact.completion_percentage}%`}}>
          {artifact.completion_percentage}%
        </div>
      </div>
      <p>Status: {artifact.status}</p>
    </div>
  );
}
```

---

## Best Practices

### ✅ DO

- ✅ Create artifacts for all common frontend screens
- ✅ Keep artifact schemas simple and flat (minimal nesting)
- ✅ Include metadata (generated_at, version numbers)
- ✅ Cache artifacts aggressively (they're immutable)
- ✅ Version artifact schemas as they evolve
- ✅ Document artifact schema with examples
- ✅ Validate artifact content matches schema

### ❌ DON'T

- ❌ Store raw grid encodings in artifacts (decode to readable format)
- ❌ Create per-user variants (artifacts are workflow-scoped)
- ❌ Update existing artifact (create new version with new HEAD)
- ❌ Include internal implementation details (encapsulate)
- ❌ Make artifacts larger than needed (strip unnecessary fields)
- ❌ Assume artifact schema won't change (version it)

---

## Examples

### Example 1: Payment Approval Flow

**Workflow:** Vendor payment approval

**States + Artifacts:**
```
HEAD 1: Payment submitted
├─ state_summary: submitted
├─ ui_state: readonly vendor details
└─ decision_tree: [approve, request_changes, escalate]

HEAD 2: Manager reviewed
├─ state_summary: in_review (manager)
├─ ui_state: show manager notes field
└─ decision_tree: [approve, reject_with_reason]

HEAD 3: Approved
├─ state_summary: approved
├─ ui_state: payment_processing
└─ decision_tree: [none - terminal state]
```

### Example 2: Insurance Claims

**Workflow:** Insurance claim processing

**Artifacts Generated:**
```
claim_submitted
├─ state_summary: pending_review
├─ ui_state: read-only claim form
├─ decision_tree: [approve, deny, request_more_info]
└─ audit_trail: [claim submitted at T0]

review_started
├─ state_summary: under_review
├─ ui_state: show reviewer notes field
├─ decision_tree: [approve_partial, approve_full, deny]
└─ audit_trail: [claim submitted, review started]

decision_made
├─ state_summary: decided
├─ ui_state: show decision and payout
└─ audit_trail: [submitted → review → decision complete]
```

---

## Related Documentation

- [DATA_MODELS.md](./DATA_MODELS.md) - artifacts table schema
- [EVENTS_SCENARIOS.md](./EVENTS_SCENARIOS.md) - artifact_generated event
- [SUBSCRIPTIONS_GUIDE.md](./SUBSCRIPTIONS_GUIDE.md) - Subscribe to artifact updates
- [API_REFERENCE.md](./API_REFERENCE.md) - GET /api/workflows/:id/artifacts

---

Last updated: March 30, 2026
