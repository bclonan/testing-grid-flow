# Creating Custom Actions

> Status: Secondary reference. Start with [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md), [ORCHESTRATION_ARCHITECTURE.md](ORCHESTRATION_ARCHITECTURE.md), and [BUILDER_TRANSFORMS.md](BUILDER_TRANSFORMS.md) first. Use this guide for additional action-extension detail.

This guide explains how to create custom workflow actions in the Runtime Grid system.

## Table of Contents

1. [What are Actions?](#what-are-actions)
2. [Action Architecture](#action-architecture)
3. [Built-in Action Types](#built-in-action-types)
4. [Creating Custom Actions](#creating-custom-actions)
5. [Action Lifecycle](#action-lifecycle)
6. [Error Handling](#error-handling)
7. [Testing Actions](#testing-actions)
8. [Examples](#examples)

---

## What are Actions?

Actions are **executable operations** that transform workflow state. When a user submits an intent, the action:

1. **Validates** intent payload
2. **Executes** business logic
3. **Generates** new HEAD state
4. **Creates** artifacts

```
User submits intent (approve, reject, modify)
    ↓
Action handler executes
    ├─ Validate payload
    ├─ Execute logic
    ├─ Create new HEAD
    ├─ Generate artifacts
    └─ Return result
    ↓
Workflow state updated
```

---

## Action Architecture

### Structure

```
src/
├─ actions/
│  ├─ index.js (action registry)
│  ├─ built-in/
│  │  ├─ approve.js
│  │  ├─ reject.js
│  │  └─ escalate.js
│  └─ custom/
│     ├─ process-payment.js
│     ├─ send-notification.js
│     └─ generate-report.js
├─ action-handlers.js (middleware)
└─ processors/
   ├─ approval-processor.js
   ├─ payment-processor.js
   └─ notification-processor.js
```

### Action Registry

```javascript
// src/actions/index.js
import { approveAction } from './built-in/approve.js';
import { rejectAction } from './built-in/reject.js';
import { processPaymentAction } from './custom/process-payment.js';

export class ActionRegistry {
  constructor() {
    this.actions = new Map();
    this.registerBuiltins();
  }
  
  registerBuiltins() {
    this.register('approve', approveAction);
    this.register('reject', rejectAction);
  }
  
  register(actionType, handler) {
    this.actions.set(actionType, handler);
  }
  
  async execute(actionType, context) {
    const handler = this.actions.get(actionType);
    if (!handler) throw new Error(`Unknown action: ${actionType}`);
    return handler(context);
  }
}

export const registry = new ActionRegistry();
```

---

## Built-in Action Types

### 1. **approve**
Mark workflow approved.

```javascript
// Built-in implementation
export async function approveAction(context) {
  const { workflow, head, payload } = context;
  
  // Validate approval payload
  if (!payload.approver_id) {
    throw new Error('approver_id required');
  }
  
  // Create new HEAD
  const newHead = await workflow.createHead({
    parent_id: head.id,
    state: 'approved',
    metadata: {
      approved_by: payload.approver_id,
      approval_notes: payload.notes,
      timestamp: new Date().toISOString()
    }
  });
  
  // Generate artifacts
  await generateStateSummary(workflow, newHead);
  await generateDecisionTree(workflow, newHead);
  
  return {
    success: true,
    head_id: newHead.id,
    new_state: 'approved'
  };
}
```

### 2. **reject**
Mark workflow rejected.

```javascript
export async function rejectAction(context) {
  const { workflow, head, payload } = context;
  
  if (!payload.reason) {
    throw new Error('reason required');
  }
  
  const newHead = await workflow.createHead({
    parent_id: head.id,
    state: 'rejected',
    metadata: {
      rejection_reason: payload.reason,
      rejected_by: payload.actor_id,
      timestamp: new Date().toISOString()
    }
  });
  
  await generateStateSummary(workflow, newHead);
  
  return {
    success: true,
    head_id: newHead.id,
    new_state: 'rejected'
  };
}
```

### 3. **escalate**
Escalate to higher authority.

```javascript
export async function escalateAction(context) {
  const { workflow, head, payload } = context;
  
  if (!payload.escalate_to_role) {
    throw new Error('escalate_to_role required');
  }
  
  const newHead = await workflow.createHead({
    parent_id: head.id,
    state: 'escalated',
    metadata: {
      escalated_to_role: payload.escalate_to_role,
      escalation_reason: payload.reason,
      escalated_by: payload.actor_id
    }
  });
  
  // Schedule reminder
  await workflow.scheduleAction({
    action: 'escalation_reminder',
    scheduled_for: new Date(Date.now() + 24 * 60 * 60 * 1000), // 24h
    head_id: newHead.id
  });
  
  return {
    success: true,
    head_id: newHead.id,
    new_state: 'escalated'
  };
}
```

---

## Creating Custom Actions

### Step 1: Define Action Logic

```javascript
// src/actions/custom/process-payment.js

export async function processPaymentAction(context) {
  const { workflow, head, payload, runtime } = context;
  
  // Extract and validate payload
  const { amount, payment_method, vendor_id } = payload;
  
  if (!amount || amount <= 0) {
    throw new Error('Invalid amount');
  }
  
  if (!['card', 'bank_transfer', 'check'].includes(payment_method)) {
    throw new Error('Unsupported payment method');
  }
  
  try {
    // Execute payment
    const receipt = await runtime.paymentGateway.charge({
      amount,
      method: payment_method,
      vendor_id
    });
    
    // Record payment metadata
    const metadata = {
      payment_method,
      amount,
      vendor_id,
      receipt_id: receipt.id,
      receipt_url: receipt.url,
      processed_at: new Date().toISOString()
    };
    
    // Create new HEAD with payment state
    const newHead = await workflow.createHead({
      parent_id: head.id,
      state: 'payment_processed',
      metadata
    });
    
    // Generate payment receipt artifact
    await generatePaymentReceipt(workflow, newHead, receipt);
    
    // Trigger notification
    await runtime.notifications.send({
      recipient: workflow.account_id,
      type: 'payment_processed',
      data: { amount, vendor_id, receipt_id: receipt.id }
    });
    
    return {
      success: true,
      head_id: newHead.id,
      receipt_id: receipt.id,
      new_state: 'payment_processed'
    };
    
  } catch (error) {
    if (error.code === 'insufficient_funds') {
      throw new Error('Payment declined: insufficient funds');
    } else if (error.code === 'gateway_unavailable') {
      throw new Error('Payment gateway temporarily unavailable. Retry later.');
    } else {
      throw new Error(`Payment processing failed: ${error.message}`);
    }
  }
}
```

### Step 2: Register Action

```javascript
// src/actions/index.js (updated)

import { processPaymentAction } from './custom/process-payment.js';

export class ActionRegistry {
  // ... existing code ...
  
  registerBuiltins() {
    this.register('approve', approveAction);
    this.register('reject', rejectAction);
    // Register custom actions
    this.register('process_payment', processPaymentAction);
  }
}
```

### Step 3: Invoke Action via API

```javascript
// POST /api/workflows/:id/apply-action

app.post('/api/workflows/:id/apply-action', asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { action_type, payload } = req.body;
  
  if (!validateUuid(id)) {
    return res.status(400).json({ error: 'Invalid workflow ID' });
  }
  
  try {
    // Load workflow and current HEAD
    const workflow = await runtime.getWorkflow(id);
    const head = await workflow.getCurrentHead();
    
    // Execute action
    const result = await registry.execute(action_type, {
      workflow,
      head,
      payload,
      runtime,
      actor_id: req.user?.id
    });
    
    res.json(result);
    
  } catch (error) {
    if (error.message.includes('Unknown action')) {
      return res.status(404).json({ error: error.message });
    }
    res.status(400).json({ error: error.message });
  }
}));
```

### Step 4: Invoke from Client

```javascript
// Client code (React example)

async function approveWorkflow(workflowId, notes) {
  const response = await fetch(
    `/api/workflows/${workflowId}/apply-action`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action_type: 'approve',
        payload: {
          approver_id: currentUser.id,
          notes
        }
      })
    }
  );
  
  if (!response.ok) {
    throw new Error(`Action failed: ${response.statusText}`);
  }
  
  const result = await response.json();
  console.log('Workflow approved:', result.head_id);
}
```

---

## Action Lifecycle

```
1. Intent Submitted
   ├─ action_type: 'process_payment'
   ├─ payload: {amount, method, vendor}
   └─ Current HEAD: v5

2. Route to Handler
   ├─ Action registry lookup
   ├─ Find processPaymentAction handler
   └─ Prepare context

3. Validate
   ├─ Check payload fields
   ├─ Verify permissions
   └─ Validate state

4. Execute Business Logic
   ├─ Call payment gateway
   ├─ Process payment
   └─ Handle errors

5. Create New HEAD
   ├─ Create HEAD v6
   ├─ Link parent: v5
   └─ Store metadata

6. Generate Artifacts
   ├─ Generate state_summary
   ├─ Generate payment_receipt
   └─ Store to database

7. Return Result
   ├─ Return {success: true, head_id: v6}
   └─ Client updates UI

8. Event Triggered
   ├─ Event: intent_executed
   ├─ Subscribers notified
   └─ Artifacts available
```

---

## Error Handling

### Validation Errors

```javascript
export async function customAction(context) {
  const { payload } = context;
  
  // A) Throw for invalid payload
  if (!payload.required_field) {
    throw new Error('required_field is required');
  }
  
  // B) Structured errors
  const errors = [];
  if (!payload.email || !isValidEmail(payload.email)) {
    errors.push({ field: 'email', message: 'Invalid email' });
  }
  if (payload.amount <= 0) {
    errors.push({ field: 'amount', message: 'Must be positive' });
  }
  
  if (errors.length > 0) {
    const error = new Error('Validation failed');
    error.code = 'validation_error';
    error.details = errors;
    throw error;
  }
}
```

### Business Logic Errors

```javascript
export async function processPaymentAction(context) {
  // ... validation ...
  
  try {
    const receipt = await runtime.paymentGateway.charge({...});
  } catch (error) {
    // Map external errors to actionable messages
    if (error.code === 'insufficient_funds') {
      const err = new Error('Account has insufficient funds');
      err.code = 'insufficient_funds';
      err.recoverable = true;
      throw err;
    } else if (error.code === 'duplicate_transaction') {
      const err = new Error('Duplicate payment detected');
      err.code = 'duplicate_transaction';
      err.recoverable = false;
      throw err;
    } else {
      throw error;
    }
  }
}
```

### Error Handling Middleware

```javascript
// src/action-handlers.js

export function createActionErrorHandler() {
  return async (error, req, res, next) => {
    const { id } = req.params;
    
    console.error('Action error:', error);
    
    // Record error event
    await runtime.events.record({
      event_type: 'action_error',
      workflow_id: id,
      error_code: error.code,
      error_message: error.message,
      timestamp: new Date().toISOString()
    });
    
    // Return appropriate status
    if (error.code === 'validation_error') {
      return res.status(400).json({
        error: error.message,
        details: error.details
      });
    } else if (error.code === 'permission_denied') {
      return res.status(403).json({
        error: 'Permission denied',
        message: error.message
      });
    } else if (error.recoverable) {
      return res.status(503).json({
        error: 'Temporary failure',
        message: error.message,
        retry_after: 30
      });
    } else {
      return res.status(500).json({
        error: 'Action failed',
        message: error.message
      });
    }
  };
}
```

---

## Testing Actions

### Unit Tests

```javascript
// src/actions/custom/process-payment.test.js

import { describe, it, expect, beforeEach, vi } from 'vitest';
import { processPaymentAction } from './process-payment.js';

describe('processPaymentAction', () => {
  let context;
  
  beforeEach(() => {
    context = {
      workflow: { createHead: vi.fn(), account_id: 'acc_123' },
      head: { id: 'head_v5' },
      payload: {},
      runtime: {
        paymentGateway: { charge: vi.fn() },
        notifications: { send: vi.fn() },
        events: { record: vi.fn() }
      }
    };
  });
  
  it('should process payment successfully', async () => {
    context.payload = {
      amount: 100,
      payment_method: 'card',
      vendor_id: 'vendor_123'
    };
    
    context.runtime.paymentGateway.charge.mockResolvedValue({
      id: 'receipt_123',
      url: 'https://...'
    });
    
    context.workflow.createHead.mockResolvedValue({
      id: 'head_v6'
    });
    
    const result = await processPaymentAction(context);
    
    expect(result.success).toBe(true);
    expect(result.head_id).toBe('head_v6');
    expect(context.runtime.paymentGateway.charge).toHaveBeenCalled();
  });
  
  it('should reject invalid amount', async () => {
    context.payload = {
      amount: -100,
      payment_method: 'card',
      vendor_id: 'vendor_123'
    };
    
    await expect(
      processPaymentAction(context)
    ).rejects.toThrow('Invalid amount');
  });
  
  it('should handle payment gateway errors', async () => {
    context.payload = {
      amount: 100,
      payment_method: 'card',
      vendor_id: 'vendor_123'
    };
    
    const error = new Error('Payment declined');
    error.code = 'insufficient_funds';
    context.runtime.paymentGateway.charge.mockRejectedValue(error);
    
    await expect(
      processPaymentAction(context)
    ).rejects.toThrow('insufficient funds');
  });
});
```

### Integration Tests

```javascript
// tests/actions/payment-integration.test.js

import { describe, it, expect, beforeEach } from 'vitest';
import { setupTestWorkflow } from '../setup.js';

describe('Payment action integration', () => {
  let workflow;
  
  beforeEach(async () => {
    workflow = await setupTestWorkflow('payment_workflow');
  });
  
  it('should complete full payment workflow', async () => {
    // Submit workflow
    const head1 = await workflow.createHead({
      state: 'awaiting_approval'
    });
    
    // Approve
    const approveResult = await workflow.applyAction('approve', {
      head_id: head1.id,
      approver_id: 'user_123'
    });
    
    // Process payment
    const paymentResult = await workflow.applyAction('process_payment', {
      head_id: approveResult.head_id,
      amount: 100,
      payment_method: 'card',
      vendor_id: 'vendor_123'
    });
    
    expect(paymentResult.success).toBe(true);
    
    // Verify artifact
    const artifact = await workflow.getArtifact(
      paymentResult.head_id,
      'payment_receipt'
    );
    expect(artifact).toBeDefined();
    expect(artifact.content.amount).toBe(100);
  });
});
```

---

## Examples

### Example 1: Notification Action

```javascript
// src/actions/custom/send-notification.js

export async function sendNotificationAction(context) {
  const { workflow, head, payload, runtime } = context;
  
  const { recipient_type, message, channel } = payload;
  
  // Validate
  if (!['email', 'sms', 'in_app'].includes(channel)) {
    throw new Error(`Unsupported channel: ${channel}`);
  }
  
  let recipients;
  if (recipient_type === 'assignees') {
    recipients = await workflow.getAssignees();
  } else if (recipient_type === 'account_admins') {
    recipients = await workflow.getAccountAdmins();
  } else {
    throw new Error(`Unsupported recipient_type: ${recipient_type}`);
  }
  
  // Send notifications
  const notificationIds = [];
  for (const recipient of recipients) {
    const notifId = await runtime.notifications.send({
      recipient: recipient.id,
      channel,
      message,
      metadata: {
        workflow_id: workflow.id,
        head_id: head.id,
        triggered_by_action: 'send_notification'
      }
    });
    notificationIds.push(notifId);
  }
  
  // Create new HEAD
  const newHead = await workflow.createHead({
    parent_id: head.id,
    state: head.state, // State unchanged
    metadata: {
      notification_sent: true,
      notification_count: notificationIds.length,
      channel,
      timestamp: new Date().toISOString()
    }
  });
  
  return {
    success: true,
    head_id: newHead.id,
    notifications_sent: notificationIds.length
  };
}
```

### Example 2: Report Generation Action

```javascript
// src/actions/custom/generate-report.js

export async function generateReportAction(context) {
  const { workflow, head, payload, runtime } = context;
  
  const { report_type, format } = payload;
  
  // Generate report
  const generator = runtime.reportGenerators.get(report_type);
  if (!generator) {
    throw new Error(`Unknown report type: ${report_type}`);
  }
  
  const reportData = await generator.generate({
    workflow_id: workflow.id,
    data: head.metadata
  });
  
  // Render to format
  let reportFile;
  if (format === 'pdf') {
    reportFile = await runtime.renderPDF(reportData);
  } else if (format === 'csv') {
    reportFile = await runtime.renderCSV(reportData);
  } else {
    throw new Error(`Unknown format: ${format}`);
  }
  
  // Upload to storage
  const url = await runtime.storage.upload(reportFile, {
    filename: `report-${workflow.id}-${Date.now()}.${format}`,
    workflow_id: workflow.id
  });
  
  // Create artifact
  const newHead = await workflow.createHead({
    parent_id: head.id,
    state: 'report_generated',
    metadata: {
      report_type,
      report_url: url,
      format,
      generated_at: new Date().toISOString()
    }
  });
  
  return {
    success: true,
    head_id: newHead.id,
    report_url: url
  };
}
```

---

## Related Documentation

- [EVENTS_SCENARIOS.md](./EVENTS_SCENARIOS.md) - Intent events
- [api/workflows/:id/apply-action](./API_REFERENCE.md#post-apiworkflowsidapply-action) - API endpoint

---

Last updated: March 30, 2026
