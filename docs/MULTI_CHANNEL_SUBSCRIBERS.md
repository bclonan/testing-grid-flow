# Multi-Channel Subscriber Guide

Complete guide to Runtime Grid's multi-channel, scoped projection system for real-time collaborative workflows.

**Table of Contents:**
- [Architecture Overview](#architecture-overview)
- [Core Concepts](#core-concepts)
- [Subscription Types](#subscription-types)
- [Scoped Projections (workflow_view)](#scoped-projections-workflow_view)
- [Real-World Scenarios](#real-world-scenarios)
- [Implementation Guide](#implementation-guide)
- [Best Practices](#best-practices)
- [Troubleshooting](#troubleshooting)

---

## Architecture Overview

### The Multi-Channel Problem

**Traditional approach** (Point-to-point):
```
Workflow State → Customer View (dedicated channel)
             → Operations View (dedicated channel)
             → Audit View (dedicated channel)
             → Raw Analytics (dedicated channel)
```
Issues: Multiple data sources, sync challenges, high complexity

**Runtime Grid approach** (Single source with projections):
```
                ┌─→ Customer (scoped, minimal)
Workflow State ─┼─→ Operations (detailed, operational)
                ├─→ Audit (full log + context)
                └─→ Raw (everything)
```

Benefits:
- Single source of truth
- No duplication or sync issues
- Projections computed on-the-fly
- Event-driven, naturally scalable
- Perfect for collaborative systems

---

## Core Concepts

### 1. **Workflow Channel**

Every workflow is a channel where all stakeholders subscribe to the same underlying event stream.

```javascript
// One workflow, multiple subscribers
const workflow = {
  id: 'wf-123',
  type: 'transaction_approval',
  status: 'processing',
  context_json: {
    amount: 1000,
    customer: 'acme-corp',
    approvers: ['alice', 'bob'],
    notes: [...]
  }
};

// Same underlying data, different views:
// - Customer sees: { workflowId, status, customerMessage }
// - Operations sees: { workflowId, status, detail, timeline }
// - Audit sees: { workflowId, type, fullPayload }
// - Raw sees: Everything
```

### 2. **Scoped Projections**

Filter and transform events based on viewer role/context:

```javascript
function projectForView(view, event) {
  if (view === 'customer') {
    // Show only customer-friendly info
    return {
      workflowId: event.workflowId,
      status: event.status,
      message: event.customerMessage,
      eta: event.estimatedCompletion
    };
  }
  if (view === 'ops') {
    // Show operational detail
    return {
      workflowId: event.workflowId,
      status: event.status,
      assigned_to: event.assignee,
      priority: event.priority,
      timeline: event.timeline,
      notes: event.internalNotes
    };
  }
  if (view === 'audit') {
    // Show everything with provenance
    return {
      workflowId: event.workflowId,
      type: event.type,
      timestamp: event.timestamp,
      actor: event.actor,
      payload: event  // Full event
    };
  }
  return event;  // Raw view
}
```

### 3. **Event Stream Filtering**

Common events flow through the same channel:
- `head.updated` - State progression
- `chain.step` - Builder step completion
- `channel.message` - Explicit messages
- `note.added` - Annotations
- `intent.status` - Async work updates

Each view receives the same events but sees transformed data.

---

## Subscription Types

### 1. **FIREHOSE** - All Events

```bash
curl "http://localhost:3000/api/events/stream?subscriptionType=firehose"

Response:
{ type: 'head.updated', workflowId: 'wf-123', ... }
{ type: 'chain.step', workflowId: 'wf-456', ... }
{ type: 'note.added', workflowId: 'wf-123', ... }
```

**Use case:** Debugging, analytics, system monitoring

### 2. **WORKFLOW** - Single Workflow

```bash
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow&workflowId=wf-123"

Response:
{ type: 'head.updated', workflowId: 'wf-123', status: 'processing' }
{ type: 'chain.step', workflowId: 'wf-123', step: 0 }
{ type: 'note.added', workflowId: 'wf-123', note: 'Approved' }
```

**Use case:** Single workflow UI, real-time progress tracking

### 3. **EVENT_TYPE** - Filtered By Type

```bash
curl "http://localhost:3000/api/events/stream?subscriptionType=event_type&eventType=head.updated,note.added"

Response:
{ type: 'head.updated', workflowId: 'wf-123' }
{ type: 'note.added', workflowId: 'wf-456' }
{ type: 'head.updated', workflowId: 'wf-789' }
```

**Use case:** State changes, annotations, dashboards

### 4. **WORKFLOW_VIEW - Scoped Projection** ⭐

**The most powerful type.**

```bash
# Customer view
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=wf-123&view=customer"

# Operations view
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=wf-123&view=ops"

# Audit view
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=wf-123&view=audit"

# Raw view (no filtering)
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=wf-123&view=raw"
```

---

## Scoped Projections (workflow_view)

### View Descriptions

#### **RAW View**
Shows everything, unfiltered.

```javascript
{
  type: 'head.updated',
  workflowId: 'wf-txn-001',
  status: 'processing',
  summary: 'Transaction approved by alice',
  context_json: {
    amount: 1000,
    currency: 'USD',
    customer_id: 'cust-alice',
    approver: 'alice',
    notes: 'Large transaction, requires review',
    internal_notes: 'Suspicious IP, flagged for fraud check',
  }
}
```

#### **CUSTOMER View**
Minimal, user-friendly information.

```javascript
{
  workflowId: 'wf-txn-001',
  status: 'processing',
  message: 'Your transaction is being processed',
  eta: '2026-03-29T14:30:00Z'
}
```

**Hidden from customer:**
- Internal notes
- Fraud flags
- Approver names
- System details

#### **OPS View**
Detailed operational information.

```javascript
{
  workflowId: 'wf-txn-001',
  status: 'processing',
  assigned_to: 'alice',
  priority: 'high',
  timeline: [
    { step: 0, action: 'submitted', actor: 'system', at: '14:00Z' },
    { step: 1, action: 'fraud_checked', actor: 'system', at: '14:02Z' },
    { step: 2, action: 'assigned', actor: 'alice', at: '14:05Z' }
  ],
  detail: {
    amount: 1000,
    customer: 'acme-corp',
    flagged_for_review: true,
    internal_notes: 'Suspicious IP, 3x average transaction'
  }
}
```

**Visible to operations:**
- Assignment status
- Priority
- Timeline
- Internal notes
- Fraud flags

#### **AUDIT View**
Complete record with provenance.

```javascript
{
  workflowId: 'wf-txn-001',
  type: 'head.updated',
  timestamp: '2026-03-29T14:05:32.123Z',
  actor: 'alice',
  payload: {
    type: 'head.updated',
    workflowId: 'wf-txn-001',
    previousHeadId: 'head-123',
    newHeadId: 'head-124',
    status: 'processing',
    summary: 'Assigned to operator',
    context_json: { /* full context */ },
    changedFields: ['assigned_to', 'status']
  }
}
```

**Audit benefits:**
- Full event history
- Exact timestamps
- Actor identification
- Complete context
- Immutable log

---

## Real-World Scenarios

### Scenario 1: Bank Transaction Approval

**Workflow:** `transaction_approval_wf`

**Four concurrent subscribers:**

```bash
# Terminal 1: Customer (web portal)
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=wf-txn-001&view=customer"

# Terminal 2: Operations (bank staff)
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=wf-txn-001&view=ops"

# Terminal 3: Compliance (regulatory)
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=wf-txn-001&view=audit"

# Terminal 4: System (analytics)
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=wf-txn-001&view=raw"
```

**Event flow:**

```
Time    Customer sees         Ops sees                Audit sees           Raw sees
14:00   Processing...         Submitted, queued       event: submitted     Full event
14:02   Checking...           Fraud check triggered   event: fraud_check   Full event
14:05   In review             Assigned to Alice       event: assigned      Full event
14:30   Approved!             Confirmed, closed       event: approved      Full event

Same underlying events, different projections, no data duplication.
```

### Scenario 2: Code Analysis Collaboration

**Workflow:** `code_analysis_wf`

```bash
# Developer (wants implementation guidance)
curl "...?view=customer"
# Sees: "Task status, AI suggestions, next steps"

# Code reviewer (wants detailed analysis)
curl "...&view=ops"
# Sees: "Detailed metrics, complexity scores, test coverage, flagged issues"

# Compliance (wants audit trail)
curl "...&view=audit"
# Sees: "Who accessed what, when, exact changes, actor info"

# System (wants everything)
curl "...&view=raw"
# Sees: Complete unfiltered event
```

---

## Implementation Guide

### Step 1: Create Workflow

```bash
curl -X POST http://localhost:3000/api/workflows \
  -H "Content-Type: application/json" \
  -d '{
    "type": "transaction_approval",
    "accountId": "bank-001",
    "context": {
      "amount": 5000,
      "customer": "customer-abc",
      "internalNotes": "Monitor for unusual patterns"
    }
  }'
# Response: { id: "wf-123", ... }
```

### Step 2: Create Subscribers (Frontend)

**HTML + JavaScript:**
```html
<div id="dashboard">
  <div id="customer-view" style="flex: 1; border: 1px solid blue;">
    <h3>Customer</h3>
    <div id="customer-messages"></div>
  </div>
  <div id="ops-view" style="flex: 1; border: 1px solid green;">
    <h3>Operations</h3>
    <div id="ops-details"></div>
  </div>
  <div id="audit-view" style="flex: 1; border: 1px solid red;">
    <h3>Audit</h3>
    <div id="audit-events"></div>
  </div>
</div>

<script>
const workflowId = 'wf-123';

// Customer stream
const customerStream = new EventSource(
  `/api/events/stream?subscriptionType=workflow_view&workflowId=${workflowId}&view=customer`
);
customerStream.onmessage = (e) => {
  const data = JSON.parse(e.data);
  document.getElementById('customer-messages').innerHTML += 
    `<div>${data.message} (${data.status})</div>`;
};

// Ops stream
const opsStream = new EventSource(
  `/api/events/stream?subscriptionType=workflow_view&workflowId=${workflowId}&view=ops`
);
opsStream.onmessage = (e) => {
  const data = JSON.parse(e.data);
  document.getElementById('ops-details').innerHTML += 
    `<div>${data.assigned_to}: ${data.summary}</div>`;
};

// Audit stream
const auditStream = new EventSource(
  `/api/events/stream?subscriptionType=workflow_view&workflowId=${workflowId}&view=audit`
);
auditStream.onmessage = (e) => {
  const data = JSON.parse(e.data);
  document.getElementById('audit-events').innerHTML += 
    `<div>[${data.actor}@${data.timestamp}] ${data.type}</div>`;
};
</script>
```

### Step 3: Trigger Updates

```bash
# Update workflow (transitions all views)
curl -X POST http://localhost:3000/api/workflows/wf-123/update \
  -H "Content-Type: application/json" \
  -d '{"status": "approved", "summary": "Approved by operator"}'

# All four subscribers receive filtered versions of the same event
```

---

## Best Practices

### 1. **Choose the Right View**

| View | When to Use | Never Use For |
|------|------------ |---------------|
| **customer** | User-facing UI, mobile, low-bandwidth | Compliance, operations, debugging |
| **ops** | Operations dashboards, staff tools | Customer communication |
|**audit** | Compliance, legal holds, forensics | Real-time customer UI (too verbose) |
| **raw** | Analytics, debugging, pipeline testing | Production customer-facing |

### 2. **Performance Optimization**

```javascript
// ✅ GOOD: Per-view subscription
const customerStream = new EventSource(`...?view=customer`);
// Receives only customer-relevant events

// ❌ AVOID: Firehose filtering client-side
const firehose = new EventSource(`?subscriptionType=firehose`);
firehose.onmessage = (e) => {
  const data = JSON.parse(e.data);
  if (data.type === 'head.updated') {
    // Process only this type (wasting bandwidth on others)
  }
};
```

### 3. **Error Handling**

```javascript
const stream = new EventSource(`...?view=customer`);

stream.onerror = (e) => {
  if (e.eventPhase === EventSource.CLOSED) {
    console.log('Stream closed by server');
    // Reconnect with exponential backoff
  } else {
    console.error('Stream error:', e);
    // Retry connection
  }
};

stream.addEventListener('message', (e) => {
  try {
    const data = JSON.parse(e.data);
    // Process data
  } catch (err) {
    console.error('Invalid JSON:', e.data);
    stream.close();
  }
});
```

### 4. **Memory Management**

```javascript
// Unsubscribe when leaving page
window.addEventListener('unload', () => {
  customerStream.close();
  opsStream.close();
  auditStream.close();
  console.log('Streams closed');
});

// Limit stored messages
const maxMessages = 100;
function addMessage(container, msg) {
  container.appendChild(createMessageElement(msg));
  if (container.children.length > maxMessages) {
    container.removeChild(container.firstChild);
  }
}
```

### 5. **Graceful Degradation**

```javascript
// If streaming unavailable, poll instead
async function pollWorkflow(workflowId, view) {
  const response = await fetch(
    `/api/workflows/${workflowId}?view=${view}`
  );
  return response.json();
}

// Try streaming first, fallback to polling
let useStreaming = true;
try {
  const stream = new EventSource(`...`);
  stream.onerror = () => {
    useStreaming = false;
    // Switch to polling
    setInterval(() => pollWorkflow(...), 5000);
  };
} catch (e) {
  useStreaming = false;
  // Use polling from start
}
```

---

## Troubleshooting

### Problem: Events Not Received

```bash
# Verify workflow exists
curl http://localhost:3000/api/workflows/wf-123

# Check subscription parameters
curl -v "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=wf-123&view=customer"

# Look for errors
# Response: "invalid view, must be raw/customer/ops/audit"
```

### Problem: Wrong Data in View

```bash
# Verify the view projection function
# File: apps/api/src/index.js, function: projectForView

# Test with raw view first
curl "...?view=raw"  # Should show everything
# Then test specific view
curl "...?view=customer"  # Should be filtered

# If difference is unexpected, check projection logic
```

### Problem: Stream Closes

```javascript
// Add disconnect handling
stream.addEventListener('error', (e) => {
  console.log('Stream error code:', e.eventPhase);
  // 0 = CONNECTING, 1 = OPEN, 2 = CLOSED
});

// Check server logs for errors
// docker logs runtime-grid-api | grep StreamError
```

### Problem: High Latency

```bash
# Check subscription type (workflow_view should be fastest)
# Check filtering

# Monitor API performance
curl http://localhost:3000/metrics | grep stream_latency

# If slow: Check database connection, increase pool size
DB_POOL_MAX=50  # Increase if many concurrent subscribers
```

---

## Advanced: Custom Projections

**Extend projectForView for domain-specific views:**

```javascript
// Add to apps/api/src/index.js

function projectForView(view, payload) {
  // ... existing cases ...
  
  // Custom views
  if (view === 'summary') {
    // Executive summary: only key metrics
    return {
      workflowId: payload.workflowId,
      status: payload.status,
      completionPercent: calculateMetric(payload),
      timeline: payload.timeline?.length || 0
    };
  }
  
  if (view === 'debug') {
    // Developer debugging view
    return {
      ...payload,
      _metadata: {
        processingTime: payload.processingTime,
        poolSize: payload.poolSize,
        cacheHits: payload.cacheHits
      }
    };
  }
  
  if (view === 'compliance_report') {
    // Compliance-specific
    return {
      workflowId: payload.workflowId,
      type: 'compliance_record',
      timestamp: payload.timestamp,
      actor: payload.actor,
      action: payload.summary,
      status: payload.status,
      changedFields: payload.changedFields || [],
      payload: payload  // Full record for archival
    };
  }
  
  return payload;
}
```

Then use:
```bash
curl "...?view=summary"  # Executive view
curl "...?view=debug"    # Developer view
curl "...?view=compliance_report"  # Regulatory view
```

---

## Performance Characteristics

| Metric | Value | Notes |
|--------|-------|-------|
| Event latency | < 50ms | Per subscriber |
| Max concurrent subscribers | 100+ | Per workflow |
| Projection overhead | < 5ms | Per event |
| Memory per subscriber | ~100KB | Buffering |
| Throughput | 1000s events/sec | System-wide |

---

**Last Updated:** March 28, 2026
