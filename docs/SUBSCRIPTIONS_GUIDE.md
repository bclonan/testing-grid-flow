# Subscriptions Guide

> Status: Secondary reference. Start with [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md), [SESSION_KERNEL_ARCHITECTURE.md](SESSION_KERNEL_ARCHITECTURE.md), and [OBSERVABILITY_AND_METRICS.md](OBSERVABILITY_AND_METRICS.md) first. Use this file for lower-level subscription detail.

This guide explains how to subscribe to workflow events and state changes in the Runtime Grid system.

## Table of Contents

1. [Subscription Overview](#subscription-overview)
2. [Subscription Types](#subscription-types)
3. [How Subscriptions Work](#how-subscriptions-work)
4. [Creating Subscriptions](#creating-subscriptions)
5. [Managing Subscriptions](#managing-subscriptions)
6. [Event Filtering](#event-filtering)
7. [Reconnection & Reliability](#reconnection--reliability)
8. [Performance Considerations](#performance-considerations)
9. [Examples](#examples)
10. [API Reference](#api-reference)

---

## Subscription Overview

Subscriptions are **filtered views over the event log**. Instead of polling for updates, subscribe to receive only the events you care about:

```
Event Log (all events)
    ↓
[Filter by workflow_id, event_type, etc]
    ↓
Event Stream (your filtered view)
    ↓
Your application receives events
```

**Benefits:**
✅ **Real-time:** Events delivered as they occur  
✅ **Efficient:** Only pay for events you need  
✅ **Filtered:** Customize what you receive  
✅ **Reliable:** Built-in reconnection handling  

---

## Subscription Types

### 1. **Workflow Subscription**

Subscribe to all events for a specific workflow.

```javascript
// Get updates for workflow "abc123"
subscribe({
  workflow_id: 'abc123'
});

// Receives: ALL events for workflow abc123
```

**Use Cases:**
- Dashboard monitoring specific workflow
- Real-time workflow UI updates
- Audit trail tracking

---

### 2. **Event Type Subscription**

Subscribe to specific event types across workflows.

```javascript
subscribe({
  event_types: ['artifact_generated', 'state_transition']
});

// Receives: artifact_generated and state_transition from ANY workflow
```

**Use Cases:**
- Alert system monitoring state transitions
- Artifact generation pipeline
- Performance monitoring

---

### 3. **Scoped Subscription**

Combine workflow + event type filtering.

```javascript
subscribe({
  workflow_id: 'abc123',
  event_types: ['intent_executed', 'intent_rejected']
});

// Receives: Only intent events for workflow abc123
```

**Use Cases:**
- Track intent lifecycle for specific workflow
- Monitor approvals/rejections
- Decision history

---

### 4. **User/Actor Subscription**

Subscribe to events triggered by specific users.

```javascript
subscribe({
  actor: 'user_12345',
  event_types: ['intent_executed', 'note_added']
});

// Receives: Actions performed by user_12345
```

**Use Cases:**
- Personal action history
- Audit by user
- Accountability tracking

---

### 5. **Time-based Subscription**

Stream events starting from specific time point.

```javascript
subscribe({
  workflow_id: 'abc123',
  start_time: '2026-03-30T14:00:00Z'
});

// Receives: Events for workflow since specified time
```

**Use Cases:**
- Real-time monitoring after restart
- Catch up on missed events
- Historical analysis

---

### 6. **Temporal Subscription**

Subscribe to time-series metric events.

```javascript
subscribe({
  event_types: ['performance_metrics', 'throughput_report'],
  interval: '5m' // Every 5 minutes
});

// Receives: Periodic system metrics
```

---

## How Subscriptions Work

### Architecture

```
Client App
    ↓
[Create Subscription Request]
    ↓
Subscription Service
    ├─ Allocate subscription ID
    ├─ Register filters in event stream
    └─ Create event queue
    ↓
Event Stream (MongoDB/PostgreSQL)
    ├─ New event arrives
    ├─ Match against all subscriptions
    ├─ Route to matching subscribers
    └─ Deliver to queue
    ↓
SSE / WebSocket / Polling
    ├─ Open connection
    ├─ Wait for events
    └─ Receive and process
    ↓
Client App [Receives Events]
```

### Lifecycle

```
1. Subscribe
   ├─ Subscribe request sent to server
   ├─ Subscription created with filters
   └─ Client ready to receive

2. Event Stream
   ├─ System generates events
   ├─ Events match subscription filters
   └─ Events delivered to client

3. Process
   ├─ Client receives event
   ├─ Event processed (update UI, trigger action)
   └─ Continue listening

4. Reconnect (if disconnected)
   ├─ Connection lost detected
   ├─ Reconnect request sent
   ├─ Resume from last received event
   └─ Back to step 2

5. Unsubscribe
   ├─ Unsubscribe request sent
   ├─ Subscription removed
   └─ Event stream stops
```

---

## Creating Subscriptions

### Method 1: Server-Sent Events (SSE)

Best for simple use cases, single subscription.

```javascript
// Client-side
const eventSource = new EventSource(
  `/api/events/stream?workflowId=abc123&eventTypes=artifact_generated`
);

eventSource.onmessage = (event) => {
  const data = JSON.parse(event.data);
  console.log('New artifact:', data);
};

eventSource.onerror = (error) => {
  console.error('Connection error:', error);
  // Auto-reconnect handled by browser
};
```

**Server Implementation:**
```javascript
// Express route
app.get('/api/events/stream', (req, res) => {
  const { workflowId, eventTypes } = req.query;
  
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  
  // Create subscription
  const subscription = runtime.events.subscribe({
    workflow_id: workflowId,
    event_types: eventTypes?.split(',')
  });
  
  // Send events to client
  subscription.on('event', (event) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  });
  
  // Handle disconnection
  req.on('close', () => {
    subscription.unsubscribe();
  });
});
```

---

### Method 2: WebSocket

Better for high-volume, bi-directional communication.

```javascript
// Client-side
const ws = new WebSocket('ws://localhost:3000/api/events/ws');

ws.onopen = () => {
  // Subscribe to workflow events
  ws.send(JSON.stringify({
    action: 'subscribe',
    payload: {
      workflow_id: 'abc123',
      event_types: ['intent_executed', 'state_transition']
    }
  }));
};

ws.onmessage = (event) => {
  const { type, data } = JSON.parse(event.data);
  
  if (type === 'event') {
    console.log('Received event:', data);
  } else if (type === 'subscribed') {
    console.log('Subscription confirmed:', data.subscription_id);
  }
};

ws.onerror = (error) => {
  console.error('WebSocket error:', error);
};
```

**Server Implementation:**
```javascript
// WebSocket handler
wss.on('connection', (ws) => {
  let subscription;
  
  ws.on('message', (message) => {
    const { action, payload } = JSON.parse(message);
    
    if (action === 'subscribe') {
      // Create subscription
      subscription = runtime.events.subscribe(payload);
      
      // Send confirmation
      ws.send(JSON.stringify({
        type: 'subscribed',
        data: { subscription_id: subscription.id }
      }));
      
      // Forward events
      subscription.on('event', (event) => {
        ws.send(JSON.stringify({
          type: 'event',
          data: event
        }));
      });
    } else if (action === 'unsubscribe') {
      subscription?.unsubscribe();
    }
  });
  
  ws.on('close', () => {
    subscription?.unsubscribe();
  });
});
```

---

### Method 3: Polling (Legacy)

For clients that can't support streaming.

```javascript
// Client-side
async function pollEvents(workflowId) {
  while (true) {
    try {
      const response = await fetch(
        `/api/events?workflowId=${workflowId}&since=${lastEventTime}`
      );
      const events = await response.json();
      
      for (const event of events) {
        processEvent(event);
        lastEventTime = event.created_at;
      }
      
      // Poll every 2 seconds
      await new Promise(resolve => setTimeout(resolve, 2000));
    } catch (error) {
      console.error('Poll error:', error);
      // Retry with backoff
      await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}
```

---

## Managing Subscriptions

### List Active Subscriptions

```javascript
// Get all active subscriptions for a user
const subscriptions = await runtime.subscriptions.list({
  user_id: 'user_123'
});

// Output
[
  {
    id: 'sub_abc123',
    workflow_id: 'wf_001',
    event_types: ['artifact_generated'],
    created_at: '2026-03-30T13:00:00Z',
    status: 'active'
  },
  {
    id: 'sub_def456',
    event_types: ['state_transition'],
    created_at: '2026-03-30T12:30:00Z',
    status: 'active'
  }
]
```

### Check Subscription Status

```javascript
const status = await runtime.subscriptions.getStatus('sub_abc123');

// Output
{
  subscription_id: 'sub_abc123',
  status: 'active',
  events_received: 1024,
  events_pending: 3,
  last_event_time: '2026-03-30T14:22:15Z',
  connection: 'sse',
  latency_ms: 45
}
```

### Update Subscription Filters

```javascript
// Modify filters for existing subscription
await runtime.subscriptions.update('sub_abc123', {
  event_types: ['artifact_generated', 'error_occurred']
});
```

### Unsubscribe

```javascript
// Method 1: Via subscription object
subscription.unsubscribe();

// Method 2: Via API
await runtime.subscriptions.delete('sub_abc123');

// Method 3: Close connection (SSE/WebSocket)
eventSource.close();
ws.close();
```

---

## Event Filtering

### Filter by Event Type

```javascript
subscribe({
  event_types: ['intent_executed', 'state_transition']
});

// Receives only these event types
```

### Filter by Time Range

```javascript
subscribe({
  workflow_id: 'abc123',
  start_time: '2026-03-30T10:00:00Z',
  end_time: '2026-03-30T18:00:00Z'
});

// Only events within time range
```

### Filter by Actor

```javascript
subscribe({
  actor: 'user_12345',
  actor_role: 'manager'
});

// Events triggered by manager users
```

### Filter by State

```javascript
subscribe({
  workflow_id: 'abc123',
  state_transitions_to: ['approved', 'rejected']
});

// Only state transition events ending in these states
```

### Complex Filters

```javascript
subscribe({
  workflow_id: 'abc123',
  event_types: ['intent_executed'],
  filters: {
    intent_type: 'approve',
    actor_role: ['manager', 'director', 'admin'],
    timestamp_gte: '2026-03-20T00:00:00Z'
  }
});

// Approval intents by managers/directors/admins since March 20
```

---

## Reconnection & Reliability

### Automatic Reconnection

SSE and WebSocket implement automatic reconnection:

```javascript
const eventSource = new EventSource('/api/events/stream?workflowId=abc123');

// Automatic reconnection on disconnect
eventSource.addEventListener('open', () => {
  console.log('Connected');
});

eventSource.addEventListener('error', () => {
  console.log('Reconnecting...');
  // Browser handles exponential backoff
});
```

### Manual Reconnection with Catch-up

```javascript
class RobustSubscription {
  constructor(config) {
    this.config = config;
    this.lastEventTime = config.start_time;
    this.connect();
  }
  
  connect() {
    this.es = new EventSource(
      `/api/events/stream?workflowId=${this.config.workflow_id}&since=${this.lastEventTime}`
    );
    
    this.es.onmessage = (event) => {
      const data = JSON.parse(event.data);
      this.lastEventTime = data.created_at;
      this.onEvent(data);
    };
    
    this.es.onerror = () => {
      this.es.close();
      // Reconnect after 5 seconds
      setTimeout(() => this.connect(), 5000);
    };
  }
  
  onEvent(event) {
    // Process event
  }
  
  close() {
    this.es.close();
  }
}

// Usage
const subscription = new RobustSubscription({
  workflow_id: 'abc123',
  start_time: new Date().toISOString()
});
```

### Heartbeat for Connection Health

```javascript
// Server sends heartbeat every 30s
app.get('/api/events/stream', (req, res) => {
  // ... setup ...
  
  const heartbeat = setInterval(() => {
    res.write(':heartbeat\n\n');
  }, 30000);
  
  req.on('close', () => {
    clearInterval(heartbeat);
  });
});

// Client detects heartbeat
eventSource.addEventListener('message', (event) => {
  if (!event.data) {
    console.log('Heartbeat received - connection alive');
  }
});
```

---

## Performance Considerations

### 1. Filter Aggressively

❌ DON'T:
```javascript
subscribe({}); // All events from all workflows
```

✅ DO:
```javascript
subscribe({
  workflow_id: 'abc123',
  event_types: ['state_transition']
}); // Specific workflow, specific events
```

### 2. Batch Process

❌ DON'T:
```javascript
eventSource.onmessage = (event) => {
  // Process immediately
  updateUI(JSON.parse(event.data));
  saveToDatabase(JSON.parse(event.data));
};
```

✅ DO:
```javascript
const eventQueue = [];

eventSource.onmessage = (event) => {
  eventQueue.push(JSON.parse(event.data));
};

// Process in batches every 100ms
setInterval(() => {
  if (eventQueue.length > 0) {
    processBatch(eventQueue.splice(0));
  }
}, 100);
```

### 3. Limit Active Subscriptions

Each subscription consumes resources:

✅ Consolidate subscriptions when possible:
```javascript
// Instead of 3 subscriptions:
subscribe({ event_types: ['intent_executed'] });
subscribe({ event_types: ['state_transition'] });
subscribe({ event_types: ['artifact_generated'] });

// Use 1 subscription:
subscribe({
  event_types: ['intent_executed', 'state_transition', 'artifact_generated']
});
```

### 4. Use Appropriate Delivery Method

| Method | Best For | Latency | Throughput |
|--------|----------|---------|-----------|
| SSE | Real-time UI | 50-200ms | 1-100 events/sec |
| WebSocket | High volume | 10-50ms | 100-1000 events/sec |
| Polling | Legacy clients | 2-5sec | 1-10 events/sec |

---

## Examples

### Example 1: Real-time Dashboard

```javascript
export function WorkflowDashboard({ workflowId }) {
  const [status, setStatus] = useState(null);
  
  useEffect(() => {
    // Fetch initial state
    fetch(`/api/workflows/${workflowId}/artifacts/state_summary`)
      .then(r => r.json())
      .then(setStatus);
    
    // Subscribe to updates
    const es = new EventSource(
      `/api/events/stream?workflowId=${workflowId}&eventTypes=artifact_generated,state_transition`
    );
    
    es.onmessage = async (event) => {
      const { event_type } = JSON.parse(event.data);
      
      // Refetch status on state changes
      if (event_type === 'state_transition') {
        const updated = await fetch(
          `/api/workflows/${workflowId}/artifacts/state_summary`
        ).then(r => r.json());
        setStatus(updated);
      }
    };
    
    return () => es.close();
  }, [workflowId]);
  
  if (!status) return <div>Loading...</div>;
  
  return (
    <div className="dashboard">
      <h1>{status.current_stage}</h1>
      <p>Status: {status.status}</p>
      <div className="progress" style={{width: `${status.completion_percentage}%`}}></div>
    </div>
  );
}
```

### Example 2: Approval Monitor

```javascript
export function ApprovalMonitor() {
  const [approvals, setApprovals] = useState([]);
  
  useEffect(() => {
    // Subscribe to all approve intents
    const es = new EventSource(
      `/api/events/stream?eventTypes=intent_executed&filters=${encodeURIComponent(JSON.stringify({intent_type: 'approve'}))}`
    );
    
    es.onmessage = (event) => {
      const approval = JSON.parse(event.data);
      setApprovals(prev => [approval, ...prev].slice(0, 100));
    };
    
    return () => es.close();
  }, []);
  
  return (
    <div className="monitor">
      <h2>Recent Approvals</h2>
      <ul>
        {approvals.map(a => (
          <li key={a.id}>
            {a.workflow_id} approved by {a.actor} at {a.timestamp}
          </li>
        ))}
      </ul>
    </div>
  );
}
```

### Example 3: Audit Trail

```javascript
export function AuditTrail({ workflowId }) {
  const [events, setEvents] = useState([]);
  
  useEffect(() => {
    // Fetch historical events
    fetch(`/api/workflows/${workflowId}/events`)
      .then(r => r.json())
      .then(historical => setEvents(historical));
    
    // Subscribe for new events
    const es = new EventSource(
      `/api/events/stream?workflowId=${workflowId}&since=${new Date().toISOString()}`
    );
    
    es.onmessage = (event) => {
      const newEvent = JSON.parse(event.data);
      setEvents(prev => [...prev, newEvent]);
    };
    
    return () => es.close();
  }, [workflowId]);
  
  return (
    <div className="audit-trail">
      {events.map(e => (
        <div key={e.id} className="audit-entry">
          <span className="time">{new Date(e.created_at).toLocaleTimeString()}</span>
          <span className="event">{e.event_type}</span>
          <span className="actor">{e.actor}</span>
        </div>
      ))}
    </div>
  );
}
```

---

## API Reference

### GET `/api/events/stream`

Subscribe to event stream via Server-Sent Events.

**Query Parameters:**
- `workflowId` (optional) - Workflow ID to subscribe to
- `eventTypes` (optional) - Comma-separated event types
- `since` (optional) - ISO8601 timestamp to start from
- `actor` (optional) - Actor ID filter
- `state` (optional) - State filter

**Example:**
```
GET /api/events/stream?workflowId=abc123&eventTypes=artifact_generated,state_transition
```

### WS `/api/events/ws`

WebSocket endpoint for subscriptions.

**Messages:**
```javascript
// Subscribe
{ "action": "subscribe", "payload": { "workflow_id": "...", "event_types": [...] } }

// Unsubscribe
{ "action": "unsubscribe", "payload": { "subscription_id": "..." } }
```

### GET `/api/subscriptions`

List active subscriptions.

### GET `/api/subscriptions/:id`

Get subscription details and status.

### DELETE `/api/subscriptions/:id`

Delete/unsubscribe.

---

## Related Documentation

- [EVENTS_SCENARIOS.md](./EVENTS_SCENARIOS.md) - Event types and scenarios
- [DATA_MODELS.md](./DATA_MODELS.md) - Event log schema
- [API_REFERENCE.md](./API_REFERENCE.md) - API endpoints
- [ADR-003-subscriptions.md](./architecture/decisions/ADR-003-subscriptions.md) - Architecture decision

---

Last updated: March 30, 2026
