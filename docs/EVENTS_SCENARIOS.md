# Events and Scenarios Guide

> Status: Secondary reference. Start with [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md) and [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md) first. Use this guide for event-pattern detail and historical scenario examples.

This guide documents event types, workflows through scenarios, and how events drive state changes in the Runtime Grid system.

## Table of Contents

1. [Event Architecture](#event-architecture)
2. [Event Types](#event-types)
3. [Event Scenarios](#event-scenarios)
4. [State Transitions](#state-transitions)
5. [Event Patterns](#event-patterns)
6. [Error Events](#error-events)

---

## Event Architecture

The event log is immutable (ADR-001). Every state change is recorded as an event:

```
Event Log (append-only, ordered by sequence_number)
├─ Event 1: workflow_created
├─ Event 2: head_created
├─ Event 3: intent_submitted
├─ Event 4: artifact_generated
├─ Event 5: state_transition
├─ Event 6: intent_executed
├─ Event 7: head_created (new state)
├─ Event 8: artifact_generated
└─ Event N: ...
```

**Key Properties:**
- ✅ **Immutable:** Events never change or delete
- ✅ **Ordered:** `sequence_number` ensures consistent ordering
- ✅ **Complete:** All state changes are events
- ✅ **Queryable:** Filter by type, date, workflow
- ✅ **Reproducible:** Replay events to reconstruct any historical state

---

## Event Types

### Workflow Lifecycle Events

#### `workflow_created`
New workflow instance created.

```json
{
  "event_type": "workflow_created",
  "workflow_id": "uuid",
  "account_id": "uuid",
  "name": "string",
  "description": "string"
}
```

#### `workflow_paused`
Workflow temporarily suspended.

```json
{
  "event_type": "workflow_paused",
  "workflow_id": "uuid",
  "reason": "string",
  "paused_by": "user_id"
}
```

#### `workflow_resumed`
Paused workflow resumed.

```json
{
  "event_type": "workflow_resumed",
  "workflow_id": "uuid",
  "resumed_by": "user_id"
}
```

#### `workflow_completed`
Workflow reached terminal state (success).

```json
{
  "event_type": "workflow_completed",
  "workflow_id": "uuid",
  "final_state": "string",
  "duration_ms": "integer",
  "result_summary": "string"
}
```

#### `workflow_failed`
Workflow reached terminal state (failure).

```json
{
  "event_type": "workflow_failed",
  "workflow_id": "uuid",
  "error": "string",
  "failed_at_stage": "string",
  "remediation_available": "boolean"
}
```

---

### State Events

#### `head_created`
New HEAD (state node) created. This is the primary state transition event.

```json
{
  "event_type": "head_created",
  "workflow_id": "uuid",
  "head_id": "uuid",
  "parent_head_id": "uuid",
  "reason": "string (intent_executed | auto_transition | recovery)",
  "timestamp": "ISO8601"
}
```

#### `state_transition`
Explicit state transition occurred.

```json
{
  "event_type": "state_transition",
  "workflow_id": "uuid",
  "from_head_id": "uuid",
  "to_head_id": "uuid",
  "previous_stage": "string",
  "new_stage": "string",
  "transition_type": "string (approval | rejection | escalation | auto)"
}
```

---

### Intent Events

#### `intent_submitted`
User or system submits an intent (request to change state).

```json
{
  "event_type": "intent_submitted",
  "workflow_id": "uuid",
  "intent_id": "uuid",
  "head_id": "uuid",
  "intent_type": "string (approve | reject | modify | escalate | custom)",
  "submitted_by": "user_id | system",
  "payload": "object (intent-specific data)"
}
```

#### `intent_validated`
Intent passed validation checks.

```json
{
  "event_type": "intent_validated",
  "workflow_id": "uuid",
  "intent_id": "uuid",
  "validation_rules": ["string array"],
  "timestamp": "ISO8601"
}
```

#### `intent_rejected`
Intent failed validation or was explicitly rejected.

```json
{
  "event_type": "intent_rejected",
  "workflow_id": "uuid",
  "intent_id": "uuid",
  "rejection_reason": "string",
  "rejected_by": "user_id | validation_engine",
  "corrective_action": "string (optional)"
}
```

#### `intent_executed`
Intent accepted and applied to state.

```json
{
  "event_type": "intent_executed",
  "workflow_id": "uuid",
  "intent_id": "uuid",
  "new_head_id": "uuid",
  "execution_time_ms": "integer"
}
```

---

### Artifact Events

#### `artifact_generated`
Artifact computed and stored for a HEAD.

```json
{
  "event_type": "artifact_generated",
  "workflow_id": "uuid",
  "artifact_id": "uuid",
  "head_id": "uuid",
  "artifact_type": "string",
  "generated_at": "ISO8601"
}
```

#### `artifact_invalidated`
Artifact became stale (new HEAD created).

```json
{
  "event_type": "artifact_invalidated",
  "workflow_id": "uuid",
  "artifact_id": "uuid",
  "reason": "string",
  "new_head_id": "uuid"
}
```

---

### Subscription Events

#### `subscription_created`
Subscribes to event stream.

```json
{
  "event_type": "subscription_created",
  "subscription_id": "uuid",
  "workflow_id": "uuid",
  "subscriber_id": "user_id",
  "event_types": ["string array"],
  "filters": "object (optional)"
}
```

#### `subscription_event_delivered`
Subscribed event delivered to subscriber.

```json
{
  "event_type": "subscription_event_delivered",
  "subscription_id": "uuid",
  "source_event_id": "uuid",
  "timestamp": "ISO8601"
}
```

---

### Grid Events

#### `grid_encoded`
Grid data encoded to semantic format.

```json
{
  "event_type": "grid_encoded",
  "workflow_id": "uuid",
  "grid_data": "object",
  "encoding_type": "string"
}
```

#### `grid_overlay_created`
Visualization overlay computed.

```json
{
  "event_type": "grid_overlay_created",
  "workflow_id": "uuid",
  "overlay_id": "uuid",
  "overlay_type": "string (heatmap | regions | decisions | path)",
  "head_id": "uuid"
}
```

---

### System Events

#### `schedule_triggered`
Scheduled action executed.

```json
{
  "event_type": "schedule_triggered",
  "workflow_id": "uuid",
  "schedule_id": "uuid",
  "action": "string",
  "triggered_at": "ISO8601"
}
```

#### `note_added`
User added a note to workflow.

```json
{
  "event_type": "note_added",
  "workflow_id": "uuid",
  "note_id": "uuid",
  "author": "user_id",
  "content": "string"
}
```

---

## Event Scenarios

### Scenario 1: Simple Approval Flow

**Process:** Submit payment → Manager approves → Payment processes

**Event Sequence:**

```
1. workflow_created
   └─ New payment workflow created
   
2. head_created (v1)
   └─ Initial state: awaiting_submission
   
3. intent_submitted (type: submit_payment)
   ├─ User submits payment details
   ├─ Payload: {vendor_id, amount, invoice_id}
   └─ Current HEAD: v1
   
4. intent_validated
   └─ Payment details pass validation
   
5. state_transition (v1 → v2)
   └─ New state: awaiting_approval
   
6. head_created (v2)
   ├─ Parent: v1
   └─ Ready for manager review
   
7. artifact_generated (state_summary)
   └─ Shows: status=awaiting_approval, assigned_to=manager
   
8. intent_submitted (type: approve)
   ├─ Manager approves payment
   ├─ Payload: {manager_id, approval_notes}
   └─ Current HEAD: v2
   
9. intent_executed (approval intent)
   └─ Creates new HEAD v3
   
10. state_transition (v2 → v3)
    └─ New state: approved
    
11. head_created (v3)
    └─ Payment approved, ready to process
    
12. artifact_generated (payment_receipt)
    └─ Shows: status=approved, approval_time
    
13. schedule_triggered (payment_processing)
    └─ Payment processor automatically triggered
    
14. state_transition (v3 → v4)
    └─ New state: payment_processing
    
15. workflow_completed
    └─ Payment successfully processed
```

**Timeline:**
```
T+0s: workflow_created → head_created(v1)
T+5s: Payment submitted, validated → head_created(v2)
T+30s: Manager approves → head_created(v3)
T+35s: Payment processing triggered → head_created(v4)
T+120s: Payment complete → workflow_completed
```

---

### Scenario 2: Approval with Rejection & Retry

**Process:** Submit → Reject → Revise → Resubmit → Approve

**Event Sequence:**

```
1. workflow_created
   └─ Claim workflow started
   
2. head_created (v1)
   └─ Initial empty state
   
3-4. [Same as Scenario 1, steps 3-7]
   └─ Claim submitted, validated → awaiting_approval
   
5. intent_submitted (type: reject)
   ├─ Manager rejects with reason
   ├─ Payload: {reason: "Missing documentation"}
   └─ Current HEAD: v2
   
6. intent_executed (rejection)
   └─ Creates new HEAD v3
   
7. state_transition (v2 → v3)
   └─ New state: returned_for_revision
   
8. head_created (v3)
   └─ Claimant notified to revise
   
9. artifact_generated (revision_guide)
   └─ Shows: what_to_fix, deadline
   
10. intent_submitted (type: revise_and_resubmit)
    ├─ Claimant submits revised claim
    ├─ Payload: {revised_claim_data, attachments}
    └─ Current HEAD: v3
    
11. state_transition (v3 → v4)
    └─ New state: awaiting_approval (resubmission)
    
12. head_created (v4)
    └─ Ready for second review
    
13. artifact_generated (state_summary)
    └─ Shows: resubmission_count=1, status=awaiting_approval
    
14-15. [Manager approves again]
    └─ intent_submitted, intent_executed
    
16. state_transition (v4 → v5)
    └─ New state: approved
    
17. workflow_completed
    └─ Claim approved after revision cycle
```

**Timeline:**
```
T+0s: workflow_created
T+10s: Claim submitted → v2 (awaiting_approval)
T+40s: Manager rejects → v3 (returned_for_revision)
T+300s: Claimant revises → v4 (awaiting_approval)
T+330s: Manager approves → v5 (approved)
T+400s: workflow_completed
```

---

### Scenario 3: Escalation Flow

**Process:** Initial decision → Escalate → Higher authority → Resolves

**Event Sequence:**

```
1-8. [Initial submission and first review]
   └─ Manager receives intent for review
   
9. intent_submitted (type: escalate)
   ├─ Manager escalates to CFO (out of authority)
   ├─ Payload: {reason: "Amount exceeds my authority"}
   └─ Current HEAD: v2
   
10. state_transition (v2 → v3)
    └─ New state: escalated_to_cfo
    
11. head_created (v3)
    └─ Waiting for CFO decision
    
12. artifact_generated (escalation_notice)
    └─ Shows: escalated_to=CFO, escalation_reason
    
13. schedule_triggered (escalation_reminder)
    └─ Reminder sent to CFO if no action after 24h
    
14. intent_submitted (type: approve_with_conditions)
    ├─ CFO reviews and approves with conditions
    ├─ Payload: {approval, conditions: ["must_get_legal_review"]}
    └─ Current HEAD: v3
    
15. state_transition (v3 → v4)
    └─ New state: approved_with_conditions
    
16. head_created (v4)
    └─ Requires additional step
    
17. schedule_triggered (legal_review_required)
    └─ Legal department auto-assigned for review
    
18-20. [Legal reviews and approves]
    └─ intent_submitted, intent_executed
    
21. state_transition (v4 → v5)
    └─ New state: ready_for_execution
    
22. workflow_completed
    └─ All approvals and conditions met
```

---

### Scenario 4: Time-based Auto-transitions

**Process:** Create → Wait 24h → Auto-escalate → Wait 48h → Auto-complete

**Event Sequence:**

```
1-2. workflow_created → head_created(v1)
   └─ Initial state
   
3. schedule_triggered (24h_escalation)
   └─ Timer 1 fires: escalate if no action
   
4. intent_submitted (type: auto_escalate)
   ├─ System auto-escalates after 24h
   ├─ Payload: {reason: "timeout", urgency: "high"}
   └─ Current HEAD: v2
   
5. state_transition (v2 → v3)
   └─ New state: escalated
   
6. head_created (v3)
   └─ Escalated to higher authority
   
7. schedule_triggered (48h_auto_complete)
   └─ Timer 2 fires: auto-complete if no action
   
8. intent_submitted (type: auto_complete)
   ├─ System auto-completes after 48h total
   ├─ Payload: {reason: "timeout", approval: "default"}
   └─ Current HEAD: v3
   
9. state_transition (v3 → v4)
   └─ New state: auto_completed
   
10. workflow_completed
    └─ Auto-completed after timeout chain
```

---

## State Transitions

### Valid Transitions

```
awaiting_submission → awaiting_approval (on submit)
awaiting_approval → approved (on approve)
awaiting_approval → returned_for_revision (on reject)
awaiting_approval → escalated (on escalate)
returned_for_revision → awaiting_approval (on resubmit)
escalated → approved (on higher_approval)
escalated → rejected (on higher_rejection)
approved → payment_processing (auto or manual)
payment_processing → completed (on success)
payment_processing → failed (on error)
cancelled → terminal (on user cancel)
```

### Invalid Transitions

❌ `completed → *` (terminal state)  
❌ `failed → *` (terminal state)  
❌ `awaiting_submission → approved` (missing approval stage)  
❌ `awaiting_approval → payment_processing` (must be approved first)  

---

## Event Patterns

### Pattern 1: Event Sourcing

Reconstruct workflow state by replaying events:

```javascript
let state = initialState;

for (const event of workflow.events) {
  state = applyEvent(state, event);
}

// Final state === current workflow state
```

### Pattern 2: Event Filtering (Subscriptions)

Subscribe to specific event types:

```javascript
// Get all intent_executed events for workflow
const intents = events.filter(
  e => e.workflow_id === wfId && 
       e.event_type === 'intent_executed'
);

// Get approval events in last 24 hours
const recentApprovals = events.filter(
  e => e.workflow_id === wfId &&
       e.event_type === 'intent_executed' &&
       e.intent_type === 'approve' &&
       e.timestamp > now() - 24h
);
```

### Pattern 3: Event Correlation

Link related events together:

```javascript
// Find decision sequence for an intent
function getIntentJourney(intentId) {
  return events.filter(
    e => e.intent_id === intentId
  ).sort((a, b) => a.sequence_number - b.sequence_number);
}

// Output:
// 1. intent_submitted
// 2. intent_validated
// 3. intent_executed
// 4. state_transition
// 5. head_created
```

---

## Error Events

### Error Handling

When operations fail, system records error events:

#### `error_occurred`
General error during workflow processing.

```json
{
  "event_type": "error_occurred",
  "workflow_id": "uuid",
  "error_code": "string",
  "error_message": "string",
  "failed_operation": "string",
  "timestamp": "ISO8601",
  "recovery_possible": "boolean"
}
```

#### `intent_validation_failed`
Intent rejected during validation.

```json
{
  "event_type": "intent_validation_failed",
  "workflow_id": "uuid",
  "intent_id": "uuid",
  "validation_errors": [
    {
      "field": "string",
      "error": "string"
    }
  ]
}
```

---

## Related Documentation

- [DATA_MODELS.md](./DATA_MODELS.md) - events table schema
- [SUBSCRIPTIONS_GUIDE.md](./SUBSCRIPTIONS_GUIDE.md) - How to subscribe to events
- [ARTIFACTS_GUIDE.md](./ARTIFACTS_GUIDE.md) - Artifact generation events
- [ADR-001-foundation.md](./architecture/decisions/ADR-001-foundation.md) - Event sourcing principle

---

Last updated: March 30, 2026
