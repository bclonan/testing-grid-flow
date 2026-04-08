# Deprecations and Areas to Update

> Status: Maintenance ledger. Start with [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md) and [PROJECT_AUDIT_AND_STATUS.md](PROJECT_AUDIT_AND_STATUS.md) first. Use this file to track deprecated or discouraged patterns, not as the main architectural description of the system.

This document tracks deprecated features, legacy patterns, and areas that need refactoring. Team members should reference this when implementing new features.

## Table of Contents

1. [Deprecated Tables](#deprecated-tables)
2. [Deprecated Patterns](#deprecated-patterns)
3. [Areas Requiring Updates](#areas-requiring-updates)
4. [Migration Guides](#migration-guides)
5. [Timeline](#timeline)

---

## Deprecated Tables

### ⚠️ `patch_bundles` - DEPRECATED

**Status:** Deprecated (ADR-001)  
**Severity:** Medium  
**Target Removal:** Q3 2026  
**Replacement:** Use `events` table with filtering

**Reason:**
- Original design bundled patches for efficiency
- Event sourcing (current design) provides better ordering, replay, and audit trail
- Single event log is source of truth

**What to Do:**
❌ **DON'T:**
```sql
INSERT INTO patch_bundles (workflow_id, patch_set) VALUES (...)
SELECT * FROM patch_bundles WHERE workflow_id = '...'
```

✅ **DO:**
```sql
-- Records already in events table
SELECT * FROM events 
WHERE workflow_id = '...' 
ORDER BY sequence_number ASC
```

**Migration:**
- [x] Events table created (Q1 2026)
- [ ] Data migration script (target Q2 2026)
- [ ] Remove patch_bundles table (target Q3 2026)

---

### ⚠️ `patch_bundles` - OLD Direct Grid Access - EXPLORATORY

**Status:** Exploratory (may be refactored)  
**Severity:** Low  
**Impact:** Grid visualization, analysis  

**Tables:**
- `grid_dictionary` - Semantic encoding dictionary
- `grid_regions` - Geographic/logical regions
- `grid_projection_manifests` - Projection metadata

**Why Exploratory:**
- Grid system was experimental proof-of-concept
- May have potential but not core to production workflow
- Current usage: optional visualization overlays

**Recommendation:**
- Continue if grid analysis adds real value
- Otherwise archive to separate system
- Document use cases clearly before expanding

---

## Deprecated Patterns

### ⚠️ Direct Grid Encoding in Frontend - DEPRECATED

**Status:** Deprecated (ADR-002)  
**Severity:** High  
**What:** Sending raw grid-encoded data to frontends  
**Why:** Frontends don't need grid math complexity

**Issue:**
```javascript
// ❌ OLD PATTERN
GET /api/workflows/:id/grid-state
→ Returns raw grid encoding (complex, math-heavy)

Frontend must:
- Understand grid semantics
- Decode grid dimensions
- Render grid visualization
- Handle encoding edge cases
```

**Solution:**
```javascript
// ✅ NEW PATTERN
GET /api/workflows/:id/artifacts/grid_overlay
→ Returns pre-computed overlay artifact

Frontend:
- Receives simple, UI-ready data
- Renders directly (no decoding)
- No grid knowledge required
```

**Migration:**
- Identify all frontend code using `grid-state` endpoint
- Switch to artifacts API
- Remove grid decoding libraries from frontend

---

### ⚠️ Polling for Workflow Updates - DISCOURAGED

**Status:** Discouraged (should use subscriptions)  
**Severity:** Medium  
**What:** Client repeatedly calling `GET /api/workflows/:id` to check for updates  
**Why:** Inefficient, high latency

**Issue:**
```javascript
// ❌ OLD PATTERN
setInterval(() => {
  fetch(`/api/workflows/${id}`)
    .then(r => r.json())
    .then(updateUI);
}, 2000); // Check every 2 seconds
```

Problems:
- High server load (1 request every 2s per user)
- High latency (2s delay before UI updates)
- Wasted requests (often no changes)

**Solution:**
```javascript
// ✅ NEW PATTERN - Use Event Subscriptions
const es = new EventSource(`/api/events/stream?workflowId=${id}`);
es.onmessage = (event) => {
  const data = JSON.parse(event.data);
  updateUI(data);
};
```

Benefits:
- Server push (instant updates)
- No wasted requests
- Reduced latency
- Better scalability

**Migration:**
- Review all clients using polling
- Switch to SSE or WebSocket subscriptions
- Deprecate polling-reliant code paths

---

### ⚠️ Manual State Management in Frontend - DISCOURAGED

**Status:** Discouraged (should use artifacts)  
**Severity:** Medium  
**What:** Frontend maintaining its own state instead of reading artifacts

**Issue:**
```javascript
// ❌ OLD PATTERN
const [workflowState, setWorkflowState] = useState({
  stage: 'pending',
  assignee: 'user_123',
  dueDate: '2026-04-15',
  // ... 50+ manual fields
});

// Manually update on each action
```

Problems:
- Duplicate state management
- Sync errors between frontend and backend
- Hard to debug
- Difficult to add new fields

**Solution:**
```javascript
// ✅ NEW PATTERN - Use Artifacts
const [artifact, setArtifact] = useState(null);

useEffect(() => {
  fetch(`/api/workflows/${id}/artifacts/ui_state`)
    .then(r => r.json())
    .then(setArtifact);
}, [id]);

// Render from artifact
render(artifact.form_state);
```

Benefits:
- Single source of truth (backend)
- Automatic consistency
- Easy to add fields (no frontend change)
- Better type safety

---

### ⚠️ Tight Coupling to Database IDs - DISCOURAGED

**Status:** Discouraged (use logical identifiers)  
**Severity:** Low  
**What:** Exposing internal database IDs directly to business logic

**Issue:**
```javascript
// ❌ OLD PATTERN
const approval = {
  id: '550e8400-e29b-41d4-a716-446655440000',
  workflow_id: '123e4567-e89b-12d3-a456-426614174000',
  // ...
};

// Business logic relies on specific UUID format
```

**Solution:**
```javascript
// ✅ NEW PATTERN - Use Logical Keys
const approval = {
  approval_key: 'PAYMENT-2026-Q2-001',
  workflow_id: 'wf_acme_payment_001',
  // ...
};

// Can refactor database IDs without breaking logic
```

---

## Areas Requiring Updates

### 🔧 Session Management - NEEDS IMPLEMENTATION

**Status:** Incomplete  
**Severity:** High  
**What:** Multi-user session support  
**Target:** Q2 2026  

**Current State:**
- Basic authentication exists
- No session scoping per workflow
- No presence tracking (who's viewing)
- No form state persistence

**What's Needed:**
- [ ] SessionManager class
- [ ] Session storage (Redis)
- [ ] Presence tracking
- [ ] Form state persistence to artifacts
- [ ] Multi-device session handling
- [ ] Tests and documentation

**See:** [SCOPED_SESSIONS.md](./SCOPED_SESSIONS.md)

---

### 🔧 Action System - PARTIALLY IMPLEMENTED

**Status:** Basic actions work, needs extension  
**Severity:** Medium  
**What:** Custom action framework  

**Current State:**
- ✅ Built-in actions: approve, reject, escalate
- ❌ No custom action registration
- ❌ No action chaining
- ❌ Limited error handling

**What's Needed:**
- [ ] Action registry system
- [ ] Custom action examples
- [ ] Action chaining (A → B → C)
- [ ] Async action handling
- [ ] Conditional actions
- [ ] Tests

**See:** [CREATING_ACTIONS.md](./CREATING_ACTIONS.md)

---

### 🔧 Grid System - EXPLORATORY / NEEDS DIRECTION

**Status:** Proof-of-concept, unclear future  
**Severity:** Low  
**What:** Semantic grid encoding system  

**Current State:**
- ✅ Grid encoding algorithm exists
- ✅ Generates overlays for visualization
- ❌ Uses exploratory implementation
- ❌ Unclear business value
- ❌ Not used in core workflow

**Decision Needed:**
- Is grid system core functionality? (then formalize it)
- Is it optional? (then archive to separate module)
- Should it be replaced? (redesign or delete)

**Recommendation:**
- Collect requirements from stakeholders
- Measure usage and performance
- Document use cases clearly
- Then make keep/replace/delete decision

---

### 🔧 Performance Metrics - NEEDS IMPLEMENTATION

**Status:** Not implemented  
**Severity:** Medium  
**What:** System performance tracking  

**Current State:**
- ❌ No built-in metrics collection
- ❌ No performance dashboard
- ❌ No alerts on slow operations

**What's Needed:**
- [ ] Metrics collection framework
- [ ] Latency tracking (event → artifact generation)
- [ ] Throughput monitoring
- [ ] Performance dashboard
- [ ] Alerting

**See:** [ARTIFACTS_GUIDE.md#performance_metrics](./ARTIFACTS_GUIDE.md#5-performance_metrics)

---

### 🔧 Webhook & External Integration - NEEDS IMPLEMENTATION

**Status:** Not implemented  
**Severity:** Medium  
**What:** Send events to external systems  

**Current State:**
- ✅ Event system exists
- ❌ No webhook delivery
- ❌ No external system integration

**What's Needed:**
- [ ] Webhook registration API
- [ ] Event delivery to webhooks
- [ ] Retry logic for failed deliveries
- [ ] Webhook testing tools
- [ ] Webhook signing for security

---

### 🔧 Audit & Compliance - PARTIALLY IMPLEMENTED

**Status:** Basic events recorded, needs audit features  
**Severity:** High (for regulated industries)  
**What:** Compliance audit trail  

**Current State:**
- ✅ Events recorded in immutable log
- ✅ Basic audit_trail artifact
- ❌ No export for compliance
- ❌ No retention policies
- ❌ No compliance schema validation

**What's Needed:**
- [ ] Audit export (JSON, CSV)
- [ ] Retention policies
- [ ] Digital signing
- [ ] Chain-of-custody tracking
- [ ] Compliance reports

---

## Migration Guides

### Migrating from `patch_bundles` to `events`

**Step 1: Identify Usage**
```bash
grep -r "patch_bundles" src/
grep -r "patch_bundles" tests/
```

**Step 2: Update Queries**
```javascript
// OLD
SELECT * FROM patch_bundles 
WHERE workflow_id = $1;

// NEW
SELECT * FROM events 
WHERE workflow_id = $1 
ORDER BY sequence_number ASC;
```

**Step 3: Test**
- Verify query results are equivalent
- Check ordering (events must be ordered)
- Validate sequence_number is present

**Step 4: Deploy**
1. Deploy code change with new query
2. Keep old query as fallback temporarily
3. Monitor for errors
4. Remove fallback after 1 week

---

### Migrating from Direct Grid Access to Artifacts

**Step 1: Identify Grid Consumers**
```bash
grep -r "grid-state\|grid_encoding\|grid_overlay" \
  frontend/ tests/
```

**Step 2: Create Overlay Artifacts**
```javascript
// In artifact generator
export async function generateGridOverlay(head) {
  const gridData = computeGridEncoding(head);
  return {
    overlay_type: 'grid',
    grid_data: gridData,
    // ... other fields
  };
}
```

**Step 3: Update Frontend**
```javascript
// OLD
const gridState = await fetch('/api/workflows/:id/grid-state').json();
renderGrid(gridState);

// NEW
const artifact = await fetch(
  '/api/workflows/:id/artifacts/grid_overlay'
).json();
renderOverlay(artifact);
```

**Step 4: Test & Deploy**
- Verify visualization still works
- Compare old vs new output
- Deploy with feature flag if possible

---

### Migrating from Polling to Subscriptions

**Step 1: Identify Polling Code**
```bash
grep -r "setInterval.*fetch\|setTimeout.*fetch" \
  frontend/
```

**Step 2: Create Subscription**
```javascript
// OLD
setInterval(() => {
  fetch(`/api/workflows/${id}`).then(updateUI);
}, 2000);

// NEW
const es = new EventSource(
  `/api/events/stream?workflowId=${id}`
);
es.onmessage = (e) => {
  updateUI(JSON.parse(e.data));
};
```

**Step 3: Test**
- Verify updates are received
- Check latency improvement
- Monitor server load reduction

**Step 4: Deploy**
- Deploy with both mechanisms initially
- Gradually disable polling
- Monitor for differences

---

## Timeline

### Q1 2026 (Past)
- ✅ Events table created
- ✅ Event sourcing implemented
- ✅ Basic subscriptions working

### Q2 2026 (Current)
- 📍 Documentation at production quality
- 📍 Session management implementation
- 📍 Action system extension
- 📍 Data migration script for patch_bundles

### Q3 2026 (Planned)
- 🔜 Grid system decision finalized
- 🔜 patch_bundles table removed
- 🔜 Performance metrics system
- 🔜 Webhook integration

### Q4 2026 (Future)
- 🔜 Audit/compliance features
- 🔜 External system integrations
- 🔜 Advanced workflow features

---

## Deprecation Process

### How to Mark Something Deprecated

1. **Document it here** - Add to appropriate section with:
   - Status (e.g., "⚠️ Deprecated")
   - Severity level
   - Replacement or alternative
   - Target removal date

2. **Add code comment** - Mark in source:
```javascript
/**
 * @deprecated Use newFunction() instead.
 * @see DEPRECATIONS.md#section
 * @removeDate 2026-06-30
 */
async function oldFunction() {
  console.warn('oldFunction is deprecated, use newFunction instead');
  return newFunction(...arguments);
}
```

3. **Update dependent docs** - Link from related files
4. **Create migration guide** - Help developers transition
5. **Set review reminders** - Periodically check status

### Removal Checklist

Before removing deprecated item:
- [ ] Documented in DEPRECATIONS.md
- [ ] Marked with @deprecated comment (3+ months)
- [ ] Migration guide exists
- [ ] All internal usage updated
- [ ] All tests passing
- [ ] Stakeholders notified
- [ ] Removal date passed

---

## Related Documentation

- [DATA_MODELS.md](./DATA_MODELS.md) - Database overview
- [EVENTS_SCENARIOS.md](./EVENTS_SCENARIOS.md) - Event architecture
- [ARTIFACTS_GUIDE.md](./ARTIFACTS_GUIDE.md) - Artifact system
- [SCOPED_SESSIONS.md](./SCOPED_SESSIONS.md) - Session management
- [CREATING_ACTIONS.md](./CREATING_ACTIONS.md) - Custom actions

---

Last updated: March 30, 2026
