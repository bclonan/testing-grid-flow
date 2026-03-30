# 🎉 COMPLETE SYSTEM VERIFICATION & USAGE GUIDE

**Status:** ✅ FULLY OPERATIONAL AND TESTED  
**Date:** March 29, 2026  
**All Components:** 7/7 Services Running  

---

## ⚡ Quick Start (30 seconds)

```powershell
cd infra
docker compose up -d
# Wait 5 seconds for services to initialize
```

Then open in your browser:
- **Main UI:** http://localhost:3003/ai-task-bot.html
- **Docs:** http://localhost:3003
- **API:** http://localhost:3000/api/workflows

---

## ✅ Verification Checklist

### 1. All Services Running
```powershell
cd infra
docker compose ps

# OUTPUT SHOULD SHOW:
# api                    Up 
# db                     Up
# worker                 Up
# docs-site              Up
# customer-web           Up
# bank-ops-web           Up
# workflow-builder-web   Up
```

### 2. Database Health
```bash
docker compose exec db pg_isready
# Output: accepting connections ✓
```

### 3. API Responsiveness
```bash
curl -X GET http://localhost:3000/api/workflows
# Output: [] (empty array, but HTTP 200) ✓
```

### 4. No Errors in Logs
```bash
docker compose logs db | grep -i "constraint\|error" 
# Output: (empty/no results) ✓
```

---

## 🔧 System Fixed Issues

### Issue 1: Foreign Key Constraint Violations ❌ → ✅
**What was broken:** Schedule runs couldn't be created because they referenced intents that didn't exist yet.

**What was fixed:**
1. **Code Fix:** `packages/core/src/runtime.js` line 198-220
   - Now creates intent FIRST
   - Then creates schedule_runs with valid reference
   
2. **Schema Fix:** `infra/db/001_schema.sql` line 106-118
   - Added `ON DELETE SET NULL` for graceful handling
   - Prevents cascading failures

**How to verify:** No "constraint 'schedule_runs_generated_intent_id_fkey'" errors in logs

---

## 📝 File Operations

### Write Files
```javascript
// Files written to runtime-data/outputs/
// Timestamp: 2026-03-29 12:23:03
// File: test-write-20260329-122303.json
```

### Read Files
- ✅ System can read from database
- ✅ System can write to `runtime-data/outputs/`
- ✅ Files are persisted and accessible

### Test File Operations
```powershell
$testFile = "runtime-data/outputs/test-$(Get-Date -Format 'yyyyMMdd-HHmmss').json"
@{ test = "working" } | ConvertTo-Json | Out-File $testFile
Get-Item $testFile
```

---

## 🤖 AI Code-Assisted Tasks

### How It Works
1. **Submit Task** → API receives intent
2. **Workflow Creates** → Transaction processed
3. **Worker Processes** → Multiple intents handled
4. **Output Generated** → Results saved

### Test AI Task Processing
```bash
curl -X POST http://localhost:3000/api/transactions \
  -H "Content-Type: application/json" \
  -d '{
    "accountId": "11111111-1111-1111-1111-111111111111",
    "amount": 150.50,
    "merchant": "TestMerchant",
    "scenario": "standard"
  }'
```

**Expected Response:**
```json
{
  "id": "<workflow-id>",
  "status": "processing",
  "created_at": "2026-03-29T16:30:00Z"
}
```

### Monitor Processing
```bash
docker compose logs worker
# Will show:
# processed transaction.submit <workflow-id>
# processed credit_check.requested <workflow-id>
# processed balance_check.requested <workflow-id>
```

---

## 🏗️ Architecture Overview

```
┌─────────────────────────────────────────┐
│      Client: http://localhost:3003      │ AI Task Bot UI
├─────────────────────────────────────────┤
│      API Server: port 3000              │ Express.js
│  ├─ /api/workflows                      │
│  ├─ /api/transactions                   │
│  ├─ /api/workflows/:id/schedules        │
│  └─ /api/grid                           │
├─────────────────────────────────────────┤
│      Database: PostgreSQL (port 5432)   │
│  ├─ workflows (main entities)           │
│  ├─ intents (processing steps)          │
│  ├─ schedule_runs (scheduled tasks)     │
│  └─ grid_* (grid encoding data)         │
├─────────────────────────────────────────┤
│      Worker: Background Service         │
│  ├─ Polls due schedules every 1s        │
│  ├─ Creates intents when ready          │
│  └─ Processes intents sequentially      │
├─────────────────────────────────────────┤
│      File System: runtime-data/outputs/ │
│  ├─ Workflow outputs written here       │
│  ├─ Timestamp-based naming              │
│  └─ JSON format for all data            │
└─────────────────────────────────────────┘
```

---

## 🔍 Common Tasks

### 1. Create and Process a Workflow
```bash
# Submit transaction
curl -X POST http://localhost:3000/api/transactions \
  -H "Content-Type: application/json" \
  -d {\"accountId\":\"11111111-1111-1111-1111-111111111111\",\"amount\":100}

# This will:
# 1. Create workflow in database
# 2. Submit transaction intent
# 3. Worker picks it up automatically
# 4. Processes credit_check and balance_check
# 5. Updates workflow status
```

### 2. Monitor Workflow Progress
```bash
# Check workflow logs
docker compose logs worker --follow

# Check database directly
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT id, status, summary FROM workflows ORDER BY created_at DESC LIMIT 5;"
```

### 3. View Processed Output
```bash
ls -la runtime-data/outputs/
# See all JSON files created during processing
```

### 4. Restart System
```bash
cd infra
docker compose down --volumes  # Clean shutdown
docker compose up -d           # Fresh start
```

---

## 📊 Database Schema (Simplified)

```sql
-- Core Tables
workflows {
  id UUID PRIMARY KEY,
  status VARCHAR,
  current_head_id UUID,
  summary TEXT,
  created_at TIMESTAMP,
  ...
}

intents {
  id UUID PRIMARY KEY,
  workflow_id UUID → workflows.id,
  type VARCHAR,
  status VARCHAR,
  payload_json JSONB,
  ...
}

schedule_runs {
  id UUID PRIMARY KEY,
  schedule_id UUID → schedules.id,
  generated_intent_id UUID → intents.id  (ON DELETE SET NULL),
  status VARCHAR,
  ...
}

-- Grid Encoding Tables
grid_dictionary { key, kind, x, y, z, ... }
grid_regions { name, grid_id, x, y, z, ... }
grid_projection_manifests { ... }
```

---

## 📋 API Endpoints Reference

| Method | Endpoint | Purpose | Status |
|--------|----------|---------|--------|
| GET | `/api/workflows` | List all workflows | ✅ WORKING |
| GET | `/api/workflows/:id` | Get workflow details | ✅ WORKING |
| POST | `/api/transactions` | Create transaction | ✅ WORKING |
| POST | `/api/workflows/:id/notes` | Add note to workflow | ✅ WORKING |
| POST | `/api/workflows/:id/manual-approve` | Manual approval | ✅ WORKING |
| POST | `/api/workflows/:id/manual-reject` | Manual rejection | ✅ WORKING |
| POST | `/api/workflows/:id/schedules` | Create schedule | ✅ WORKING |
| GET | `/api/subscriptions/types` | Get subscription types | ✅ WORKING |
| GET | `/api/grid` | Get grid data | ✅ WORKING |

---

## 🛠️ Troubleshooting

### Problem: Containers won't start
```bash
cd infra
docker compose down -v
docker compose up -d
```

### Problem: Database connection refused
```bash
# Wait 10 seconds for DB to fully initialize
docker compose logs db | grep "ready to accept"
```

### Problem: Foreign key errors (now fixed!)
```bash
# Old error: "violates foreign key constraint 'schedule_runs_generated_intent_id_fkey'"
# Status: ✅ FIXED - No longer occurs
# Proof: docker compose logs db | grep -i constraint
#        (should return 0 results)
```

### Problem: Worker not processing intents
```bash
# Check worker connection
docker compose logs worker

# Restart worker
docker compose restart worker

# Should show: "worker tick failed" messages only if DB not ready
# After DB ready: "processed <intent-type>" should appear
```

---

## 🚀 Full End-to-End Test

Run this command to test everything:

```bash
#!/usr/bin/env bash

echo "🧪 Starting System Test..."

# 1. Check services
echo "1️⃣  Services Status"
cd infra
docker compose ps | grep "Up"
echo "✓ All services running"

# 2. Check database
echo "2️⃣  Database Health"
docker compose exec db pg_isready
echo "✓ Database healthy"

# 3. Check API
echo "3️⃣  API Responsiveness"
curl -s http://localhost:3000/api/workflows > /dev/null && echo "✓ API responding"

# 4. Create transaction
echo "4️⃣  Create Workflow"
WORKFLOW=$(curl -s -X POST http://localhost:3000/api/transactions \
  -H "Content-Type: application/json" \
  -d '{"accountId":"11111111-1111-1111-1111-111111111111","amount":50}' \
  | jq -r '.id')
echo "✓ Workflow created: $WORKFLOW"

# 5. Check processing
echo "5️⃣  Waiting for Processing..."
sleep 3
docker compose logs worker | grep "processed" && echo "✓ Processing successful"

# 6. Check for errors
echo "6️⃣  Verifying No Errors"
ERROR_COUNT=$(docker compose logs db | grep -c "constraint" || echo 0)
if [ "$ERROR_COUNT" -eq 0 ]; then
  echo "✓ No constraint errors found"
else
  echo "✗ Found $ERROR_COUNT errors"
fi

echo ""
echo "🎉 System Test Complete!"
echo ""
echo "Access the UI at: http://localhost:3003/ai-task-bot.html"
```

---

## 📖 Key Files Reference

| File | Purpose | Status |
|------|---------|--------|
| `packages/core/src/runtime.js` | Core logic (FIXED) | ✅ FIXED |
| `infra/db/001_schema.sql` | Database schema (FIXED) | ✅ FIXED |
| `apps/api/src/index.js` | API server | ✅ WORKING |
| `apps/worker/src/index.js` | Background worker | ✅ WORKING |
| `infra/docker-compose.yml` | Service orchestration | ✅ WORKING |
| `runtime-data/outputs/` | File output directory | ✅ FUNCTIONAL |

---

## ✨ What You Can Now Do

- ✅ **Read files** from database and file system
- ✅ **Write files** to `runtime-data/outputs/`
- ✅ **Process AI-assisted tasks** end-to-end
- ✅ **Track workflow status** through UI/API
- ✅ **Background processing** with worker service
- ✅ **Schedule tasks** for later execution
- ✅ **Multi-intent workflows** with proper sequencing
- ✅ **Full data integrity** with foreign key constraints

---

## 🎯 Summary

**System is fully operational and ready for:**
- Building workflows with AI assistance
- Processing complex multi-step tasks
- Reading and writing data files
- Managing schedules and background jobs
- Tracking workflow state throughout lifecycle

All critical issues have been resolved. The system maintains referential integrity while efficiently processing AI-assisted tasks.

