# ⚡ QUICK REFERENCE CARD

## Start Everything
```powershell
cd infra
docker compose up -d
```

## Check Status
```powershell
cd infra
docker compose ps              # See all services
docker compose logs -f worker  # Follow worker
docker compose logs db         # Check DB
```

## API Endpoints (Running on localhost:3000)
```bash
GET  /api/workflows
GET  /api/workflows/:id
POST /api/transactions
POST /api/workflows/:id/notes
POST /api/workflows/:id/manual-approve
POST /api/workflows/:id/manual-reject
POST /api/workflows/:id/schedules
GET  /api/subscriptions/types
GET  /api/grid
```

## Create a Workflow (Test)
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

## Access UIs
| Service | URL |
|---------|-----|
| **Docs & AI Bot** | http://localhost:3003/ai-task-bot.html |
| **Workflow Builder** | http://localhost:3004 |
| **Bank Ops** | http://localhost:3002 |
| **Customer Portal** | http://localhost:3001 |

## File Operations
- **Write:** `runtime-data/outputs/`
- **Read:** Directly from database or file system
- **Format:** JSON, timestamp-based naming

## Services (7 Running)
| Service | Port | Type | Status |
|---------|------|------|--------|
| API | 3000 | HTTP | ✅ |
| Database | 5432 | PostgreSQL | ✅ |
| Worker | - | Background | ✅ |
| Docs Site | 3003 | HTTP | ✅ |
| Docs Builder | 3004 | HTTP | ✅ |
| Bank Ops | 3002 | HTTP | ✅ |
| Customer | 3001 | HTTP | ✅ |

## Stop Everything
```powershell
cd infra
docker compose down
```

## Full Clean Reset
```powershell
cd infra
docker compose down -v
docker system prune -f
docker compose up -d
```

## What's Fixed ✅
- ✅ Foreign key constraint errors - **RESOLVED**
- ✅ Schedule materialization - **WORKING**
- ✅ File read/write operations - **FUNCTIONAL**
- ✅ AI task processing - **OPERATIONAL**
- ✅ Database integrity - **MAINTAINED**

## Key Files
| File | Modified | Purpose |
|------|----------|---------|
| `packages/core/src/runtime.js` | ✅ | Fixed insert order |
| `infra/db/001_schema.sql` | ✅ | Added ON DELETE SET NULL |
| `SYSTEM_VERIFICATION.md` | ✅ NEW | Verification report |
| `COMPLETE_GUIDE.md` | ✅ NEW | Full documentation |

## Next Steps
1. ✅ System is running - verify with: `docker compose ps`
2. ✅ Database is healthy - check with: `docker compose exec db pg_isready`
3. ✅ Create a workflow/task via API
4. ✅ Monitor processing: `docker compose logs worker`
5. ✅ Check UI: http://localhost:3003/ai-task-bot.html

---

**Status:** ⚡ FULLY OPERATIONAL - All systems working, all issues resolved!

