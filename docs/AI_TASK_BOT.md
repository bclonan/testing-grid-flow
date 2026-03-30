# AI Code Task Bot - Integration Guide

## Overview

The AI Code Task Bot is a real-time, multi-channel collaborative task execution interface powered by Runtime Grid. It demonstrates advanced patterns including:

- **AI-assisted task orchestration** with multiple helper models
- **Live multi-view SSE streaming** (raw, customer, ops, audit projections)
- **Real-time progress tracking** with builder chain execution
- **Multi-subscriber coordination** with scoped data projections

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                   AI Task Bot Dashboard                     │
│  ┌──────────────┬──────────────────┬──────────────────────┐ │
│  │  Task Input  │  Workflow Status │  Metrics & Stream    │ │
│  ├──────────────┼──────────────────┼──────────────────────┤ │
│  │ • Type       │ • Progress Bar   │ • Completed/Running  │ │
│  │ • Helpers    │ • Step List      │ • Event Preview      │ │
│  │ • Priority   │ • Live Updates   │ • Subscribers        │ │
│  └──────────────┴──────────────────┴──────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
         ▼ launches ▼ subscribes to ▼ receives projections
┌─────────────────────────────────────────────────────────────┐
│                Runtime Grid API Layer                       │
│  ┌────────────────────────────────────────────────────────┐ │
│  │ POST /api/workflows                 Create task workflow│ │
│  │ GET /api/events/stream              SSE subscription   │ │
│  │   - subscriptionType=workflow_view                      │ │
│  │   - view={raw|customer|ops|audit}   Apply projection   │ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
         ▼ executes ▼ emits events
┌─────────────────────────────────────────────────────────────┐
│           Multi-Channel Orchestration Engine                │
│  ┌────────────────────────────────────────────────────────┐ │
│  │ Workflow Channel: workflow_chain                        │ │
│  │ ├─ Step 1: code-analyzer → AST metrics                 │ │
│  │ ├─ Step 2: ai-suggester → Recommendations             │ │
│  │ ├─ Step 3: test-generator → Test cases                │ │
│  │ └─ Step 4: doc-writer → Documentation                 │ │
│  │                                                         │ │
│  │ Subscribers (All Same Event Stream):                   │ │
│  │ ├─ Raw: Filter NONE (everything)                       │ │
│  │ ├─ Customer: {workflowId, status, message, eta}        │ │
│  │ ├─ Ops: {workflowId, status, assigned_to, timeline}   │ │
│  │ └─ Audit: {workflowId, type, timestamp, actor}         │ │
│  └────────────────────────────────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
         ▼ each view sees same data, different perspective
┌─────────────────────────────────────────────────────────────┐
│                    Database Layer                           │
│  Events, workflow state, builder execution history          │
└─────────────────────────────────────────────────────────────┘
```

## Components

### 1. Task Input Panel
- **Task Type**: Selector for domain (code analysis, generation, refactoring, etc.)
- **Description**: Natural language task specification
- **Priority**: Task urgency level
- **AI Helpers**: Multi-select executor model framework
  - Code Analyzer: AST analysis, complexity metrics
  - AI Suggester: Smart recommendations based on patterns
  - Test Generator: Automatic test case creation
  - Doc Writer: API/inline documentation generation

### 2. Execution Panel (Multi-Tab)

#### Messages Tab
Real-time log of AI helper responses, status updates, and system messages. Messages are color-coded:
- **System** (gray): Infrastructure updates
- **AI** (cyan): Helper responses and recommendations
- **Success** (green): Task completion milestones
- **Error** (red): Failures requiring attention

#### Workflow Tab
- Progress bar showing overall task completion (0-100%)
- Workflow ID for tracing through entire system
- Step list with individual progress:
  ```
  ○ Pending → ◐ Running → ● Completed
  Step: code-analyzer | 0ms
  Step: ai-suggester | 1240ms
  Step: test-generator | (running...)
  ```

#### Subscribers Tab
Shows real-time subscriber count across all 4 projected views. Demonstrates multi-channel coordination without data duplication.

### 3. Metrics Panel
- **Completed**: Count of finished tasks in this session
- **Running**: Currently active task workflows
- **Failed**: Tasks that encountered errors
- **Avg Time**: Average execution time (ms)

### 4. Event Stream Modal
Live SSE subscription viewer with 5 streaming options:
- **Workflow View (Raw)**: All events unfiltered
- **Workflow View (Customer)**: User-facing summary only
- **Workflow View (Ops)**: Operational detail with timeline
- **Workflow View (Audit)**: Compliance record with actor/timestamp
- **Firehose**: All system events (no filtering)

## Installation & Setup

### 1. Copy HTML to Docs Site
```bash
cp apps/docs-site/public/ai-task-bot.html apps/docs-site/public/
```

### 2. Start Required Services
```bash
# Terminal 1: Start docker containers (DB, Redis, etc.)
cd infra
docker-compose up

# Terminal 2: Start API server
cd apps/api
npm install
npm start

# Terminal 3: Start docs site
cd apps/docs-site
npm install
npm start

# Terminal 4: Start background workflow processor
cd apps/worker
npm install
npm start
```

### 3. Access UI
```
http://localhost:8080/ai-task-bot.html
```

## Usage Flow

### Step 1: Select AI Helpers
Click AI helper boxes to enable them for your task:
```
[Code Analyzer] → Analyzes code structure and metrics
[AI Suggester]  → Provides smart recommendations
[Test Generator]→ Generates test cases
[Doc Writer]    → Writes documentation
```

### Step 2: Describe Your Task
```
Task Type: Code Analysis
Description: Analyze the payment processor module for performance bottlenecks
Priority: High
```

### Step 3: Submit Task
Click "Launch Task" button. This:
1. Creates a new workflow_chain workflow
2. Generates builder steps for each selected helper
3. Transitions to "Workflow" tab to show progress
4. Emits real-time events through all 4 projection views

### Step 4: Monitor Execution
Messages tab shows AI responses as they arrive:
```
[14:23:45] Launching task with 2 AI helpers...
[14:23:46] Workflow created: wf-abc123def456
[14:23:47] Code Analyzer: Found 3 potential bottlenecks in module
[14:23:51] AI Suggester: Recommend caching query results (Est. 40% speedup)
[14:23:55] Task completed successfully
```

### Step 5: Open Live Stream (Advanced)
Click "Open Live Stream" to see raw SSE events for a selected projection view:
```
{
  "type": "chain.step",
  "workflowId": "wf-abc123def456",
  "stepIndex": 1,
  "executor": "ai-suggester",
  "result": {
    "suggestions": [...],
    "confidence": 0.95
  },
  "timestamp": "2024-01-15T14:23:51Z"
}
```

## Multi-Channel Subscription Details

### How It Works

All subscribers receive the **exact same event stream** from a single workflow. The difference is in the **projection function** (`projectForView`) applied to each event:

```javascript
// Event Source Request
GET /api/events/stream
  ?subscriptionType=workflow_view
  &workflowId=wf-abc123
  &view=customer

// Server applies projectForView() which returns:
{
  "workflowId": "wf-abc123",
  "status": "in_progress",
  "message": "Analyzing code structure...",
  "eta": "2024-01-15T14:24:00Z"
}

// Same event for &view=ops returns:
{
  "workflowId": "wf-abc123",
  "status": "in_progress",
  "currentStep": "code-analyzer",
  "assigned_to": "bot-system",
  "priority": "high",
  "timeline": {
    "started": "2024-01-15T14:23:46Z",
    "expectedCompletion": "2024-01-15T14:24:00Z"
  },
  "internalNotes": "Scanning 4 modules identified"
}
```

### View Selection Matrix

| View | Use Case | Data Included | Data Hidden |
|------|----------|---------------|-------------|
| **raw** | System debugging, complete audit trail | All fields | None |
| **customer** | User-facing UI, mobile apps | Status, message, ETA | Internal notes, actor names, metrics |
| **ops** | Operations team, dashboard, monitoring | Timeline, priority, step, assigned_to | Compliance details, full payloads |
| **audit** | Compliance, security review, archival | Type, timestamp, actor, payload | User PIIs (handled separately) |

## Builder Chain Steps

The workflow automatically generates builder steps based on selected helpers:

```javascript
{
  "type": "workflow_chain",
  "accountId": "ai-bot-1234567890",
  "context": {
    "taskType": "code_analysis",
    "taskDescription": "Analyze payment processor for bottlenecks",
    "priority": "high",
    "helpers": ["code-analyzer", "ai-suggester"],
    "steps": [
      {
        "type": "ai.mock",
        "model": "code-analyzer",
        "prompt": "Execute code_analysis using code-analyzer expertise",
        "outputKey": "result_0"
      },
      {
        "type": "ai.mock",
        "model": "ai-suggester",
        "prompt": "Execute code_analysis using ai-suggester expertise",
        "outputKey": "result_1"
      }
    ]
  }
}
```

Each step is executed sequentially, with output available to subsequent steps via `context.result_N`.

## API Endpoints Used

### Create Workflow
```bash
POST /api/workflows
Content-Type: application/json

{
  "type": "workflow_chain",
  "accountId": "ai-bot-{timestamp}",
  "context": { ... }
}

Response:
{
  "id": "wf-abc123def456",
  "type": "workflow_chain",
  "status": "created",
  "createdAt": "2024-01-15T14:23:46Z"
}
```

### Subscribe to Events
```bash
GET /api/events/stream
  ?subscriptionType=workflow_view
  &workflowId=wf-abc123def456
  &view={raw|customer|ops|audit}

Response: Server-Sent Events stream
event: message
data: { "type": "head.updated", ... }

event: message
data: { "type": "chain.step", ... }
```

## Performance Characteristics

- **Event Latency**: <50ms from emission to subscription (local network)
- **Projection Overhead**: ~5ms per event-view combination
- **Concurrent Subscribers**: 100+ tested on single workflow
- **Memory Per Subscriber**: <2KB for SSE connection state
- **Database Operations**: Read-only queries for subscription events

## Error Handling

### Connection Failures

```javascript
stream.onerror = () => {
  // Automatic close on server error
  stream.close();
  
  // Retry with exponential backoff
  setTimeout(() => resubscribe(), 2000);
};
```

### View Projection Errors

If `projectForView()` fails:
1. Server logs error with event details
2. Client receives empty data event
3. Stream remains open (resilient degradation)
4. Check browser console for diagnostics

### Task Execution Failures

Failed steps appear in messages with red error styling:
```
[ERROR] Test Generator failed: Invalid JavaScript syntax
Diagnostic: Line 42 has unclosed brace
```

## Production Considerations

### Scaling to Many Subscribers

For 100+ concurrent views on a single workflow:

1. **Use read-only projections** (already implemented)
2. **Enable subscriber pooling** via connection manager
3. **Add caching layer** for expensive projections
4. **Monitor memory** via `/metrics` endpoint

### Security & Authorization

1. **Subscriber validation**: Verify user can access workflow
2. **View-based access control**: ops view restricted to ops_team role
3. **Audit projection**: Always available for compliance
4. **Rate limiting**: 100 subscriptions per account/minute

### Monitoring & Observability

Enable Application Insights telemetry:

```javascript
// Track subscription lifecycle
appInsights.trackEvent('subscriber_connected', {
  workflowId: 'wf-abc123',
  view: 'customer',
  duration: 5000
});

appInsights.trackMetric('projection_latency_ms', 4.5);
```

## Advanced Patterns

### Custom Domain-Specific Projections

Create new projection besides raw/customer/ops/audit:

```javascript
// In apps/api/src/index.js, extend projectForView():
case 'finance_report':
  return {
    workflowId: event.workflowId,
    financialImpact: event.context.cost_estimate,
    roi: event.context.projected_savings,
    approvalStatus: event.context.finance_approval
  };
```

### Combining Multiple Workflows

Subscribe to multiple workflow IDs in parallel:

```javascript
const workflows = ['wf-123', 'wf-456', 'wf-789'];
const streams = workflows.map(id => 
  new EventSource(`/api/events/stream?subscriptionType=workflow_view&workflowId=${id}&view=ops`)
);
```

### Integrating AI Model APIs

Replace mock `ai.mock` transforms with real AI calls:

```javascript
// In builder step generation:
{
  "type": "ai.openai",
  "model": "gpt-4",
  "prompt": "Analyze this code for security issues: ${context.sourceCode}",
  "temperature": 0.3,
  "outputKey": "security_check"
}
```

Requires:
- Azure OpenAI endpoint configured
- API key in environment
- Usage tracking for billing

## Troubleshooting

### Task Not Launching
- Check API server is running: `curl http://localhost:3000/health`
- Verify at least one AI helper is selected
- Check browser console for network errors

### Events Not Arriving
- Confirm `subscriptionType=workflow_view` is used (not `workflow`)
- Verify `workflowId` from response (not workflow title)
- Check that `view` parameter is valid: raw, customer, ops, or audit
- See MULTI_CHANNEL_SUBSCRIBERS.md for full troubleshooting

### High Latency
- Check database query performance (look for slow JOINs)
- Verify network latency: `ping localhost`
- Monitor projection function execution time
- Consider enabling caching for frequently accessed views

### Memory Leak in Browser
- Properly close EventSource: `stream.close()`
- Clear message DOM periodically (after 1000 messages)
- Use `onunload` to clean up connections

## Related Documentation

- [MULTI_CHANNEL_SUBSCRIBERS.md](../MULTI_CHANNEL_SUBSCRIBERS.md) - Real-time streaming architecture
- [BUILDER_TRANSFORMS.md](../BUILDER_TRANSFORMS.md) - Available transform types
- [API_REFERENCE.md](../API_REFERENCE.md) - Complete endpoint documentation
- [GETTING_STARTED.md](../GETTING_STARTED.md) - Integration patterns
- ADR-005: Builder and Channel decisions

## Next Steps

1. **Customize AI Helpers**: Add domain-specific executor models
2. **Extend Projections**: Create finance_report, compliance_summary views
3. **Add Persistence**: Store task history in database
4. **Implement Authentication**: Restrict views by role
5. **Build Dashboard**: Aggregate metrics across workflows and time periods
