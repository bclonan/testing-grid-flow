# AI Task Bot - Quick Reference Card

## 🚀 30-Second Setup

```powershell
# Terminal 1: Database
cd infra
docker-compose up -d

# Terminal 2: API
cd apps/api
npm install
npm start

# Terminal 3: Docs Site  
cd apps/docs-site
npm install
npm start

# Then open: http://localhost:8080/ai-task-bot.html
```

---

## ✅ Verification Checklist

```bash
# API Server (should return status: ok)
curl http://localhost:3000/health

# Docs Site (should return HTML)
curl http://localhost:8080/

# Docker (should show 3 containers Up)
docker-compose ps
```

---

## 📋 First Task (2 minutes)

1. **Select AI Helpers**: Click 2-3 checkboxes
2. **Type Task Description**: "Analyze the payment module for bottlenecks"
3. **Click "Launch Task"**
4. **Watch Messages Tab**: Real-time AI responses appear
5. **Check Metrics**: Task count increases
6. **Open Live Stream**: See raw SSE events

---

## 🎯 UI Navigation

### Left Panel: Task Input
```
Task Type: [Code Analysis ▼]
Description: [Text area...]
Priority: [Medium ▼]
AI Helpers:
  ☐ Code Analyzer
  ☑ AI Suggester
  ☑ Test Generator
  ☐ Doc Writer
[Launch Task]
```

### Middle Panel: Execution (3 Tabs)

**Messages Tab** (DEFAULT)
- Real-time AI responses
- Color-coded by type
- Timestamps included
- Auto-scrolls to newest

**Workflow Tab**
- Progress bar 0-100%
- Workflow ID for tracing
- Step-by-step progress
- Time per step

**Subscribers Tab**
- Live subscriber count
- Explanation of 4 views
- Multi-channel status

### Right Panel: Metrics
```
┌─ Completed ──┬─ Running ────┐
│      0       │      1       │
├──────────────┼──────────────┤
│  Failed      │  Avg Time    │
│      0       │    0ms       │
└──────────────┴──────────────┘

Last Event (JSON):
[Event preview here]

[Open Live Stream]
```

---

## 📡 Multi-Channel Views (4 Types)

### What's Happening

One workflow emits ONE event stream that's received by 4 subscribers simultaneously:

```
BACKEND EVENT:
{ "type": "chain.step", "executor": "code-analyzer", ... }
         ↓
     PROJECTS TO:
    ↙   ↓   ↓    ↘
RAW  CUSTOMER OPS  AUDIT
```

### View Comparison

| View | Use Case | Shows | Hides |
|------|----------|-------|-------|
| **Raw** | Debugging | Everything | Nothing |
| **Customer** | Mobile app, users | Status, message, ETA | Internal notes, actors |
| **Ops** | Operations team | Timeline, step, priority | User details, compliance |
| **Audit** | Compliance | Full record + actor | --- |

### Example: Same Event in 4 Views

**Backend emits:**
```json
{
  "type": "chain.step",
  "workflowId": "wf-123",
  "executor": "code-analyzer",
  "result": { "complexity": 7.2, "issues": [...] }
}
```

**RAW view receives (100% unfiltered):**
```json
{
  "type": "chain.step",
  "workflowId": "wf-123",
  "executor": "code-analyzer",
  "result": { "complexity": 7.2, "issues": [...] }
}
```

**CUSTOMER view receives (simplified):**
```json
{
  "status": "running",
  "message": "Found complexity of 7.2",
  "eta": "2024-01-15T14:24:00Z"
}
```

**OPS view receives (operational):**
```json
{
  "currentStep": "code-analyzer",
  "timeline": { "started": "14:23:46Z", "duration": "5s" },
  "priority": "high"
}
```

**AUDIT view receives (compliance + actor):**
```json
{
  "type": "chain.step",
  "timestamp": "2024-01-15T14:23:51Z",
  "actor": "bot-system",
  "payload": { ...full original... }
}
```

---

## 🔧 API Endpoints (Quick Ref)

### Create a Task
```bash
POST http://localhost:3000/api/workflows
Content-Type: application/json

{
  "type": "workflow_chain",
  "accountId": "user-123",
  "context": {
    "taskType": "code_analysis",
    "priority": "high",
    "steps": [
      { "type": "ai.mock", "model": "code-analyzer" },
      { "type": "ai.mock", "model": "ai-suggester" }
    ]
  }
}
```

### Subscribe to Events (SSE)
```bash
GET http://localhost:3000/api/events/stream
  ?subscriptionType=workflow_view
  &workflowId=wf-abc123
  &view=raw|customer|ops|audit
```

---

## 🎨 Features At-a-Glance

### Task Types (6)
- ✅ Code Analysis
- ✅ Code Generation
- ✅ Code Refactor
- ✅ Test Generation
- ✅ Documentation
- ✅ Performance Check

### AI Helpers (4)
- ✅ Code Analyzer → Metrics + structure
- ✅ AI Suggester → Recommendations
- ✅ Test Generator → Test cases
- ✅ Doc Writer → Documentation

### Priority (4 Levels)
- ✅ Low, Medium, High, Critical

### Projection Views (4)
- 🔴 Raw (all events)
- 🟢 Customer (user-friendly)
- 🟡 Ops (operational)
- 🔵 Audit (compliance)

---

## ⏱️ Performance Targets

| Metric | Target | Status |
|--------|--------|--------|
| Task Launch | <200ms | ✅ |
| Event Arrival | <50ms | ✅ |
| Projection | <10ms | ✅ |
| UI Update | <33ms | ✅ |
| Concurrent Subs | 100+ | ✅ |
| Memory/Sub | <2KB | ✅ |

---

## 🐛 Quick Troubleshooting

### Task Won't Launch
```
❌ "Launching task with X helpers..." but nothing happens
✅ FIX: curl http://localhost:3000/health
   If failed, restart API: cd apps/api && npm start
```

### No Events in Live Stream
```
❌ Events not showing after 5 seconds
✅ FIX: Did you submit a task first?
   Check subscription type is "Workflow View (Raw)"
   Verify DevTools Network tab shows SSE stream
```

### High Latency (Events delayed)
```
❌ Events arriving after 1+ second delay
✅ FIX: Check CPU/Memory usage
   Ensure Docker has resources
   Reduce number of concurrent tasks
```

### Services Won't Start
```
❌ Port already in use / process failed
✅ FIX: Kill existing processes: pkill -f "node"
   Check Node version: node --version (need 16+)
   Restart Docker: docker-compose down && up
```

---

## 📚 Documentation Map

### Start Here
```
AI_TASK_BOT_QUICKSTART.md (15 min read)
    ↓
AI_TASK_BOT.md (30 min read)
    ↓
MULTI_CHANNEL_SUBSCRIBERS.md (45 min read)
```

### By Topic
```
Architecture:      ADR-005-builder-and-channel.md
Deployment:        VM_DEPLOYMENT.md
Operations:        OPERATIONS_RUNBOOK.md
API Endpoints:     API_REFERENCE.md
Builder Transforms: BUILDER_TRANSFORMS.md
AI Scenarios:      AI_SCENARIOS.md
```

---

## 🎬 Real-World Scenario

### Bank Transaction Processing

**Task:** Analyze transaction for fraud

**Submitted with:**
- Type: Code Analysis
- Helpers: Code Analyzer + AI Suggester
- Priority: High

**What Happens:**
1. Workflow created (wf-txn-20240115)
2. Step 1: Code Analyzer runs (1.2s)
   - Calculates fraud score: 0.2/1.0
   - Identifies 2 potential issues
3. Step 2: AI Suggester runs (0.8s)
   - Recommends: "Safe, low risk"
   - Confidence: 95%

**Events Received (By View):**

**🔴 RAW** (backend/compliance):
- Full step results with metrics
- Complete payload

**🟢 CUSTOMER** (mobile user):
- "✅ Transaction Approved"
- ETA shown as completed

**🟡 OPS** (operations team):
- Timeline: 2 seconds total
- Step breakdown with durations
- Assigned to: fraud-checker-bot

**🔵 AUDIT** (regulatory):
- Complete record
- Timestamp: 2024-01-15T14:23:51Z
- Actor: fraud-checker-bot
- Full payload archived

**Result:** Transaction processed safely, all stakeholders informed appropriately.

---

## ⌨️ Keyboard Shortcuts

```
F12               Open DevTools (browser)
Ctrl+Shift+B      Open AI Task Bot (if integration loaded)
Tab               Navigate fields
Enter             Submit form
Escape            Close modal
```

---

## 🚀 Next Level

### After First Task
1. Try different task types (6 available)
2. Select all 4 AI helpers
3. Open Live Stream modal
4. Try each of 4 projection views

### After Understanding Flow
1. Read MULTI_CHANNEL_SUBSCRIBERS.md
2. Study projectForView() function (line 28 of apps/api/src/index.js)
3. Understand how filtering works without data duplication

### After Deep Understanding
1. Plan custom projection for your domain
2. Study builder chain patterns
3. Replace ai.mock with real AI models

### Production Ready
1. Add authentication (OAuth 2.0)
2. Replace with real AI (OpenAI/Gemini/Claude)
3. Harden unsafe builder policies before exposing them outside trusted environments
4. Set up monitoring + alerting
5. Configure load balancing

---

## 📊 System Health Commands

```bash
# Check all services
curl http://localhost:3000/health
curl http://localhost:8080/
docker-compose ps

# View logs
docker-compose logs -f

# Database status
docker-compose ps | grep db

# Restart everything
docker-compose down
docker-compose up -d
npm start (in each app directory)

# Kill stuck processes
pkill -f "node"
```

---

## 🎓 Learning Paths

### For Users (30 min)
1. Launch first task ✅
2. Try different types
3. Explore Live Stream

### For Developers (2 hours)
1. Study ai-task-bot.html source
2. Read MULTI_CHANNEL_SUBSCRIBERS.md
3. Modify AI helper type
4. Test new behavior

### For Architects (3 hours)
1. Read architecture decisions (ADR-005)
2. Study runtime.js orchestration
3. Design custom projections
4. Plan production deployment

### For DevOps (1 hour)
1. Review VM_DEPLOYMENT.md
2. Set up monitoring
3. Configure scaling
4. Test failover

---

**Quick Access**: http://localhost:8080/ai-task-bot.html

**All Services Check**: See "System Health Commands" above

**Stuck?** See troubleshooting or read full docs at docs/AI_TASK_BOT_QUICKSTART.md
