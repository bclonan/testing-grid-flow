# Scoped Sessions Guide

> Status: Secondary reference. Start with [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md) and [SESSION_KERNEL_ARCHITECTURE.md](SESSION_KERNEL_ARCHITECTURE.md) first. This guide reflects an older scoped-session framing that is now superseded by the fuller session-kernel documentation.

This guide explains session management in the Runtime Grid system, including how sessions are scoped, user context isolation, and multi-user workflows.

## Table of Contents

1. [Session Overview](#session-overview)
2. [Session Architecture](#session-architecture)
3. [Session Scopes](#session-scopes)
4. [Creating Sessions](#creating-sessions)
5. [Context Isolation](#context-isolation)
6. [User State Management](#user-state-management)
7. [Multi-user Workflows](#multi-user-workflows)
8. [Session Lifecycle](#session-lifecycle)
9. [Examples](#examples)

---

## Session Overview

A **session** represents a user's interaction context with the system. Sessions are:

- **Scoped to workflows** - Each user has independent context per workflow
- **State-isolated** - User actions don't interfere with other users
- **Time-bounded** - Sessions expire after inactivity
- **Auditable** - All session actions recorded

---

## Session Architecture

### Session Components

```
Session
├─ session_id (UUID)
├─ user_id (UUID)
├─ workflow_id (UUID)
├─ account_id (UUID)
├─ context (application state)
├─ permissions (role-based)
├─ created_at (timestamp)
├─ last_activity_at (timestamp)
├─ expires_at (timestamp)
└─ metadata (custom data)
```

### Session Storage

```
// In-memory store (fast, volatile)
SessionStore {
  [session_id]: {
    user_id,
    workflow_id,
    context: {...},
    created_at,
    last_activity_at
  }
}

// Persistent store (Redis/Database)
sessions:
 session_abc123:
   user_id: user_123
   workflow_id: wf_001
   context: {...}
   created_at: 2026-03-30T14:00:00Z
   last_activity_at: 2026-03-30T14:22:15Z
   expires_at: 2026-03-30T15:00:00Z
```

### Session Flow

```
1. User Login
   └─ Request: POST /api/auth/login
   
2. Session Created
   ├─ Generate session_id
   ├─ Store in SessionStore
   ├─ Set HTTP-only cookie / JWT
   └─ Return session_id
   
3. Request with Session
   ├─ Request: GET /api/workflows/abc123
   ├─ Extract session_id from cookie/header
   ├─ Load session context
   ├─ Verify permissions
   └─ Process request
   
4. Update Activity
   ├─ On each request
   ├─ Update last_activity_at
   ├─ Extend expiration
   └─ Continue
   
5. Session Expires
   ├─ Timeout reached
   ├─ Cleanup resources
   ├─ Revoke session_id
   └─ User must re-login
```

---

## Session Scopes

### Scope 1: User Scope

Session tied to logged-in user.

```javascript
// User logs in
const session = {
  session_id: 'sess_abc123',
  user_id: 'user_789',
  user_role: 'manager',
  permissions: ['read:workflows', 'write:intents', 'approve'],
  created_at: '2026-03-30T14:00:00Z',
  expires_at: '2026-03-30T18:00:00Z'
};

// Available across all requests
if (session.permissions.includes('approve')) {
  // User can approve
}
```

### Scope 2: Workflow Scope

Session context specific to workflow.

```javascript
// User opens workflow abc123
const workflowSession = {
  session_id: 'sess_abc123',
  user_id: 'user_789',
  workflow_id: 'wf_abc123', // ← Scoped to workflow
  workflow_role: 'reviewer', // ← Workflow-specific role
  workflow_permissions: ['read', 'comment', 'approve'],
  context: {
    current_step: 'approval',
    form_state: {...},
    selected_artifacts: ['state_summary', 'decision_tree']
  }
};
```

### Scope 3: Team Scope

Share context within a team.

```javascript
// Team session - shared context
const teamSession = {
  session_id: 'sess_team_123',
  team_id: 'team_acme',
  members: ['user_1', 'user_2', 'user_3'],
  shared_context: {
    viewing_workflow: 'wf_abc123',
    shared_notes: [...],
    team_decisions: [...]
  }
};

// Each member gets scoped view
const memberContext = {
  user_id: 'user_1',
  team_id: 'team_acme',
  role_in_team: 'admin',
  editable: true
};
```

### Scope 4: Device Scope

Different contexts per device.

```javascript
// Desktop session
const desktopSession = {
  session_id: 'sess_desktop_123',
  user_id: 'user_789',
  device_type: 'desktop',
  device_id: 'device_abc123',
  permissions: ['read', 'write', 'approve'],
  created_at: '2026-03-30T09:00:00Z'
};

// Mobile session (same user, different context)
const mobileSession = {
  session_id: 'sess_mobile_456',
  user_id: 'user_789', // ← Same user
  device_type: 'mobile',
  device_id: 'device_def456',
  permissions: ['read', 'comment'], // ← Restricted
  created_at: '2026-03-30T14:00:00Z'
};

// Sessions are separate but same user
// Mobile can't approve (permissions), Desktop can
```

---

## Creating Sessions

### Server-side Session Creation

```javascript
// src/session-manager.js

export class SessionManager {
  constructor(store) {
    this.store = store; // Redis or in-memory
  }
  
  async createSession(user, workflow = null) {
    const session = {
      session_id: generateUUID(),
      user_id: user.id,
      workflow_id: workflow?.id,
      account_id: user.account_id,
      user_role: user.role,
      permissions: this.calculatePermissions(user, workflow),
      context: {
        form_state: {},
        filters: {},
        selections: []
      },
      created_at: new Date().toISOString(),
      last_activity_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 4 * 60 * 60 * 1000), // 4h
      metadata: {
        user_agent: user.user_agent,
        ip_address: user.ip_address
      }
    };
    
    // Store session
    await this.store.set(
      `session:${session.session_id}`,
      session,
      session.expires_at
    );
    
    return session;
  }
  
  calculatePermissions(user, workflow) {
    const perms = [];
    
    // Base permissions by role
    if (user.role === 'admin') {
      perms.push('*'); // All permissions
    } else if (user.role === 'manager') {
      perms.push('read', 'write', 'approve', 'comment');
    } else if (user.role === 'user') {
      perms.push('read', 'comment');
    }
    
    // Workflow-specific restrictions
    if (workflow) {
      if (!user.canApproveWorkflow(workflow)) {
        perms.splice(perms.indexOf('approve'), 1);
      }
    }
    
    return perms;
  }
  
  async getSession(sessionId) {
    return this.store.get(`session:${sessionId}`);
  }
  
  async updateSessionActivity(sessionId) {
    const session = await this.getSession(sessionId);
    if (session) {
      session.last_activity_at = new Date().toISOString();
      session.expires_at = new Date(Date.now() + 4 * 60 * 60 * 1000);
      await this.store.set(`session:${sessionId}`, session, session.expires_at);
    }
    return session;
  }
  
  async destroySession(sessionId) {
    await this.store.delete(`session:${sessionId}`);
  }
  
  async cleanupExpiredSessions() {
    // Clean up expired sessions (automatic with TTL)
  }
}
```

### API Endpoint for Login

```javascript
// POST /api/auth/login

app.post('/api/auth/login', asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  
  // Authenticate user
  const user = await runtime.auth.authenticate(email, password);
  if (!user) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  
  // Create session
  const session = await sessionManager.createSession(user);
  
  // Set HTTP-only cookie
  res.cookie('session_id', session.session_id, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 4 * 60 * 60 * 1000 // 4 hours
  });
  
  res.json({
    success: true,
    session_id: session.session_id,
    user: {
      id: user.id,
      email: user.email,
      role: user.role
    }
  });
}));
```

---

## Context Isolation

### Request Middleware

```javascript
// src/middleware/session.js

export function sessionMiddleware(sessionManager) {
  return async (req, res, next) => {
    // Extract session ID from cookie or header
    const sessionId = req.cookies.session_id || 
                      req.headers.authorization?.split(' ')[1];
    
    if (!sessionId) {
      return res.status(401).json({ error: 'No session' });
    }
    
    // Load session
    const session = await sessionManager.getSession(sessionId);
    if (!session) {
      return res.status(401).json({ error: 'Session expired' });
    }
    
    // Check permissions
    if (req.path.startsWith('/api/workflows/')) {
      const workflowId = req.path.split('/')[3];
      
      // Verify user has access to this workflow
      const hasAccess = await runtime.workflows.canAccess(
        session.user_id,
        workflowId
      );
      
      if (!hasAccess) {
        return res.status(403).json({ error: 'Access denied' });
      }
    }
    
    // Attach session to request
    req.session = session;
    
    // Update activity
    await sessionManager.updateSessionActivity(sessionId);
    
    next();
  };
}
```

### Request Handler with Session Context

```javascript
// GET /api/workflows/:id/status

app.get('/api/workflows/:id/status', 
  sessionMiddleware,
  asyncHandler(async (req, res) => {
    const { session } = req;
    const { id } = req.params;
    
    // Context: Request made by user_789 in session sess_abc123
    console.log(`User ${session.user_id} accessing workflow ${id}`);
    
    // Get workflow (respecting user's permissions)
    const workflow = await runtime.getWorkflow(id, {
      user_id: session.user_id,
      permissions: session.permissions
    });
    
    // Apply filters based on session context
    const artifacts = await workflow.getArtifacts({
      for_user: session.user_id,
      visible_to_role: session.user_role
    });
    
    res.json({
      workflow_id: workflow.id,
      user_id: session.user_id,
      artifacts: artifacts
    });
  })
);
```

---

## User State Management

### Form State in Session

```javascript
// User fills form in workflow

// 1. Update session form_state
POST /api/workflows/{id}/form-state
{
  "form_data": {
    "vendor_name": "Acme Corp",
    "amount": "50000",
    "notes": "Q2 contract renewal"
  }
}

// Server updates session
const session = await sessionManager.getSession(sessionId);
session.context.form_state = {
  vendor_name: "Acme Corp",
  amount: "50000",
  notes: "Q2 contract renewal"
};
await sessionManager.updateSession(sessionId, session);

// 2. User closes browser
// 3. User reopens browser and logs back in
// 4. Session is gone (expired after 4h inactivity)
// 5. BUT: Form data persisted to workflow (via draft artifact)

// 6. User can resume by fetching draft artifact
GET /api/workflows/{id}/artifacts/form_draft
{
  "form_data": {
    "vendor_name": "Acme Corp",
    "amount": "50000",
    "notes": "Q2 contract renewal"
  }
}
```

### Session-based Selections

```javascript
// User selects multiple items (items remain selected in session)

POST /api/sessions/{session_id}/selections
{
  "action": "add",
  "item_id": "artifact_123",
  "item_type": "artifact"
}

// Session updated
{
  context: {
    selections: [
      { item_id: "artifact_123", item_type: "artifact" },
      { item_id: "note_456", item_type: "note" }
    ]
  }
}

// Get selected items
GET /api/sessions/{session_id}/selections
→ Returns all selected items for this session

// Clear selections
DELETE /api/sessions/{session_id}/selections
```

---

## Multi-user Workflows

### Concurrent User Access

```javascript
// Workflow abc123 is being worked on by multiple users

// User 1 (Manager) - Session sess_1
{
  session_id: 'sess_1',
  user_id: 'user_1',
  workflow_id: 'wf_abc123',
  workflow_role: 'approver',
  permissions: ['read', 'approve', 'comment']
}

// User 2 (Vendor) - Session sess_2
{
  session_id: 'sess_2',
  user_id: 'user_2',
  workflow_id: 'wf_abc123',
  workflow_role: 'vendor',
  permissions: ['read', 'comment', 'revise_submission']
}

// User 3 (Accountant) - Session sess_3
{
  session_id: 'sess_3',
  user_id: 'user_3',
  workflow_id: 'wf_abc123',
  workflow_role: 'accountant',
  permissions: ['read', 'comment', 'process_payment']
}

// Each user sees different UI based on role
// Each session is independent
// Changes by one user visible to others (via events)
```

### Presence Tracking

```javascript
// Track who's currently viewing workflow

async function trackPresence(workflowId, session) {
  await runtime.presence.set(
    `workflow:${workflowId}:users`,
    {
      user_id: session.user_id,
      session_id: session.session_id,
      user_role: session.workflow_role,
      viewing_since: new Date().toISOString(),
      ttl: 5 * 60 * 1000 // 5 minute heartbeat
    }
  );
}

// Get current viewers
GET /api/workflows/{id}/presence
{
  "viewers": [
    {
      "user_id": "user_1",
      "user_role": "approver",
      "viewing_since": "2026-03-30T14:00:00Z"
    },
    {
      "user_id": "user_3",
      "user_role": "accountant",
      "viewing_since": "2026-03-30T14:10:00Z"
    }
  ]
}
```

---

## Session Lifecycle

```
T+0s: User logs in
     └─ Session created: sess_123
        expires_at: T+4h

T+30m: User active (reading workflow)
       └─ last_activity_at updated
       └─ expires_at extended: T+4h30m

T+2h: User goes to lunch (no activity)
      └─ last_activity_at: T+2h (unchanged)
      └─ expires_at: T+6h

T+4h30m: User returns, tries to access API
         └─ Session still valid (within 4h of creation)
         └─ last_activity_at: T+4h30m
         └─ expires_at: T+8h30m

T+8h: User manually logs out
      └─ DELETE /api/auth/logout
      └─ Session destroyed: sess_123
      └─ Cookies cleared

OR

T+8h30m: Session automatically expires
         └─ Session cleanup job removes: sess_123
         └─ User must re-login
```

---

## Examples

### Example 1: Payment Workflow with Multi-user Sessions

```
Scenario: Invoice approval workflow

T+0s: Vendor (user_2) logs in
     └─ Session sess_vendor_1
     └─ Uploads invoice, enters payment details
     └─ Form state saved in session
     └─ Submits for approval: intent_submitted

T+15m: Manager (user_1) logs in
       └─ Session sess_manager_1
       └─ Sees pending invoice
       └─ Reviews attachment, reads vendor notes
       └─ Session context: {"viewing": "invoice", "decisions": []}

T+30m: Manager clicks "review details"
       └─ Session updated: {"viewing": "line_items", "decisions": []}
       └─ Form state preserved

T+35m: Manager approves
       └─ intent_executed: approve
       └─ Vendor notified (via subscription)

T+40m: Accountant (user_3) logs in
       └─ Session sess_accountant_1
       └─ Sees approved invoice
       └─ Processes payment
       └─ Creates new HEAD

T+45m: Vendor logs back in (after lunch)
       └─ Old session (sess_vendor_1) expired
       └─ Creates new session: sess_vendor_2
       └─ Subscription catches up: sees payment processed
       └─ Updated form state from artifacts (not session)

T+300s (5m later): All 3 users still viewing workflow
                   └─ Presence tracking shows all 3
                   └─ Workflow complete
```

---

## Related Documentation

- [DATA_MODELS.md](./DATA_MODELS.md) - Heads and artifacts tables
- [SUBSCRIPTIONS_GUIDE.md](./SUBSCRIPTIONS_GUIDE.md) - Multi-session events
- API: [/api/auth/login](./API_REFERENCE.md#post-apiauth-login)

---

Last updated: March 30, 2026
