# Troubleshooting & Operations

Solutions for common issues and operational guidance.

## First checks

Before digging deeper, verify the current local stack:

```powershell
cd infra
docker compose ps
curl.exe http://localhost:3000/health
```

If the API is healthy, the next most useful command is:

```powershell
docker compose logs -f api worker db
```

## Container & Docker

### Container won't start

**Problem:** `docker compose up` fails or containers exit immediately

**Solution:**
```bash
# 1. Check logs
docker compose logs api     # API service
docker compose logs db      # Database service
docker compose logs worker  # Worker service

# 2. Verify Docker is running
docker ps                   # Should list running containers

# 3. Clean rebuild
docker compose down --remove-orphans --volumes
docker compose up --build --force-recreate

# 4. Check disk space
docker system df            # See Docker resource usage
```

### Port conflicts

**Problem:** `docker: Error response from daemon: Ports are not available`

**Solution:**
```bash
# Check what's using the port
lsof -i :3000               # macOS/Linux
netstat -ano | findstr :3000 # Windows

# Kill process or use different port
# Edit docker-compose.yml: ports: ["3001:3000"]
```

### Database connection failures

**Problem:** `ECONNREFUSED 127.0.0.1:5432` or similar

**Solution:**
```bash
# Database needs time to initialize
docker compose up -d
sleep 15                    # Wait for DB startup
node scripts/api-smoke-test.js

# Or check DB logs
docker compose logs db | grep "listening"

# If still failing, reinit database
docker compose down --volumes
docker compose up -d
sleep 15
```

The worker now waits for the database at startup, so transient boot-time connection noise should be much lower than before.

### AI Task Bot shows `Unexpected token '<'`

**Problem:** The browser tried to parse HTML as JSON when launching a task.

**Fix:** The bot should now post to `POST /api/builder/run`, not `POST /api/workflows`.

Verify:

```powershell
curl.exe -I http://localhost:3003/ai-task-bot.html
curl.exe http://localhost:3000/health
```

---

## API Issues

### Empty response from endpoints

**Problem:** `GET /api/workflows` returns empty array when data exists

**Symptoms:**
- Workflows created but not visible
- Scenarios stored but can't be queried

**Solution:**
```bash
# 1. Check health
curl http://localhost:3000/health

# 2. Verify database has data
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT COUNT(*) FROM workflows;"

# 3. Check event streaming
curl http://localhost:3000/api/events/stream?subscriptionType=firehose \
  | head -20

# 4. Restart worker if intents accumulate
docker compose restart worker
```

### Builder workflow stuck in "processing"

**Problem:** Builder chains don't complete or timeout

**Causes:** Database query timeout, invalid step configuration

**Solution:**
```bash
# 1. Check worker logs
docker compose logs worker -f

# 2. Verify SQL syntax in db.read steps
# Ensure query is valid: SELECT * FROM accounts;

# 3. Check expression syntax in math/conditional steps
# Ensure valid JavaScript: parseInt(value) * 2 + 10

# 4. Increase timeout in request
POST /api/builder/run
Body: { steps: [...], timeout: 60000 }  # 60 seconds

# 5. Check if database is responsive
docker compose exec db psql -U postgres -d runtime_grid -c "\dt"
```

### Scenario can't be retrieved

**Problem:** `GET /api/scenarios/:scenarioKey` returns 404

**Solution:**
```bash
# 1. Check if scenario was stored
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT context_json->>'scenarioKey' FROM workflows WHERE type='ai_assistant';"

# 2. Verify exact key spelling
# Keys are case-sensitive and must match exactly

# 3. Check recent creations
docker compose logs api | grep "store"

# 4. Reseed scenarios
node scripts/seed-scenarios-api.js
```

### Codebase analysis returns wrong file count

**Problem:** `fileCount` doesn't match actual files

**Solution:**
```javascript
// Ensure all files have both path and content
const files = [
  { path: "src/index.js", content: "..." },  // ✓ Correct
  { path: "src/db.js" }                       // ✗ Missing content
];

// Fix: Include content for all files
```

---

## Performance Issues

### High CPU usage

**Problem:** CPU constantly at 100%

**Causes:** Event processing backlog, inefficient queries

**Solution:**
```bash
# 1. Check intent queue depth
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT status, COUNT(*) FROM intents GROUP BY status;"

# 2. Restart worker to clear queue
docker compose restart worker

# 3. Review slow queries
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT query, calls, mean_time FROM pg_stat_statements \
      ORDER BY mean_time DESC LIMIT 10;"
```

### High memory usage

**Problem:** Container using excessive RAM

**Causes:** Large event buffers, unclosed connections

**Solution:**
```bash
# 1. Check memory limits
docker stats                # Real-time monitoring

# 2. Adjust Docker limits
# Edit docker-compose.yml:
# services:
#   api:
#     mem_limit: 512m      # Set limit

# 3. Restart containers
docker compose restart

# 4. For Node.js, check heap
docker compose exec api node -e "console.log(require('os').totalmem())"
```

### Slow API responses

**Problem:** Endpoints taking >1 second to respond

**Causes:** Database timeout, missing index, large context

**Solution:**
```bash
# 1. Profile query performance
docker compose exec db psql -U postgres -d runtime_grid \
  -c "EXPLAIN ANALYZE SELECT * FROM workflows \
      WHERE context_json->>'scenarioKey' = 'code-reviewer';"

# 2. Add missing indexes
docker compose exec db psql -U postgres -d runtime_grid \
  -c "CREATE INDEX idx_workflow_scenario \
      ON workflows((context_json->>'scenarioKey'));"

# 3. Check connection pool
# Verify: apps/api/src/index.js has proper pool config

# 4. Increase database resources
docker-compose.yml: postgres service memory limit
```

---

## Testing

### Tests fail intermittently

**Problem:** `api-smoke-test.js` passes sometimes, fails others

**Causes:** Timing issues, race conditions, database not ready

**Solution:**
```bash
# 1. Ensure database is ready
docker compose down -v
docker compose up -d
sleep 20                    # Longer wait

# 2. Run tests with verbose output
node scripts/api-smoke-test.js 2>&1

# 3. Run tests one at a time
# Edit api-smoke-test.js to comment out tests
# Run selective tests for debugging

# 4. Check if services are healthy
docker compose ps           # All should show "Up"
curl http://localhost:3000/health
```

### Test 15 (Query Scenario) fails

**Problem:** `GET /api/scenarios/:key` returns 404 even though store succeeded

**Causes:** Scenario not actually stored, key mismatch

**Solution:**
```bash
# 1. Check what was stored
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT id, type, created_at FROM workflows \
      WHERE context_json->>'scenarioKey' = 'test-reviewer';"

# 2. Verify exact key
# api-smoke-test.js uses 'test-reviewer'
# seed-scenarios-api.js uses 'code-reviewer-assistant'

# 3. Check workflow creation timestamp
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT COUNT(*) FROM workflows WHERE type='ai_assistant';"
```

### Test 18-20 (Codebase Analysis) fail

**Problem:** Codebase analysis endpoint returns error

**Solution:**
```bash
# 1. Check for WORKFLOW_TYPES import error
docker compose logs api | grep WORKFLOW_TYPES

# 2. Verify runtime.js imports are correct
# Should import: WORKFLOW_TYPES from @runtime-grid/contracts

# 3. Check file structure
ls packages/contracts/src/
# Should include index.js with WORKFLOW_TYPES exported

# 4. Rebuild containers
docker compose down
docker compose up --build -d
sleep 15
node scripts/api-smoke-test.js test-18
```

---

## Development

### Local debugging with VS Code

**Setup:**
```json
// .vscode/launch.json
{
  "version": "0.2.0",
  "configurations": [
    {
      "type": "node",
      "request": "launch",
      "name": "Debug API",
      "skipFiles": ["<node_internals>/**"],
      "program": "${workspaceFolder}/apps/api/src/index.js",
      "console": "integratedTerminal",
      "env": {
        "DATABASE_URL": "postgres://localhost:5432/runtime_grid"
      }
    }
  ]
}
```

### Adding custom step type

**Steps:**
1. Add to contracts: `STEP_TYPES.CUSTOM_TYPE = 'custom.type'`
2. Implement handler in `apps/api/src/index.js` builder run handler
3. Add test case in `api-smoke-test.js`
4. Document in `BUILDER_TRANSFORMS.md`

### Adding new endpoint

**Steps:**
1. Add to runtime.js if needed
2. Create endpoint in api/src/index.js
3. Include error handling (400, 500)
4. Add test in api-smoke-test.js
5. Document in API_REFERENCE.md

---

## Database

### Connection pool exhausted

**Problem:** `Error: Client pool is full`

**Solution:**
```bash
# 1. Check active connections
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT * FROM pg_stat_activity;"

# 2. Kill idle connections
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT pg_terminate_backend(pid) \
      FROM pg_stat_activity \
      WHERE state = 'idle' AND query_duration > interval '1 hour';"

# 3. Increase pool size in core/src/db.js
// max: 20  -> 30
```

### Disk space full

**Problem:** Database write failures, Docker issues

**Solution:**
```bash
# 1. Check disk usage
df -h
docker system df

# 2. Clean Docker
docker system prune --volumes

# 3. Check database size
docker compose exec db psql -U postgres -c \
  "SELECT datname, pg_size_pretty(pg_database_size(datname)) FROM pg_database;"

# 4. Archive old workflows
docker compose exec db psql -U postgres -d runtime_grid \
  -c "DELETE FROM workflows WHERE created_at < NOW() - INTERVAL '30 days';"
```

### Migration needed

**Problem:** Schema structure changes required

**Important:** This system doesn't use migrations! All features reuse the same schema.

**If schema changes become necessary:**
```bash
# 1. Back up database
docker compose exec db pg_dump -U postgres runtime_grid > backup.sql

# 2. Apply changes in single transaction
docker compose exec db psql -U postgres -d runtime_grid << EOF
BEGIN;
ALTER TABLE workflows ADD COLUMN new_field TEXT;
COMMIT;
EOF

# 3. Verify change
docker compose exec db psql -U postgres -d runtime_grid \
  -c "\\dt workflows"
```

---

## Monitoring & Observability

### Enable query logging

```bash
# Edit docker-compose.yml postgres service
environment:
  POSTGRES_INITDB_ARGS: "-c log_statement=all -c log_min_duration_statement=1000"

# View logs
docker compose logs db | grep "duration:"
```

### Monitor event processing

```bash
# Watch intent queue
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT status, COUNT(*) as count FROM intents GROUP BY status; \
      SELECT * FROM intents WHERE status='pending' LIMIT 10;"
```

### Track performance metrics

```bash
# Review benchmarks
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT * FROM workflows WHERE type='benchmark' \
      ORDER BY created_at DESC LIMIT 5;"
```

---

## Deployment Checklist

- [ ] Secrets configured in production
- [ ] Database backups enabled
- [ ] Monitoring/alerts set up
- [ ] Load testing completed (see Benchmarks API)
- [ ] Documentation reviewed by team
- [ ] All 20 tests passing
- [ ] Docker images signed/verified
- [ ] Health checks enabled
- [ ] Rate limiting configured
- [ ] Logging aggregation configured

---

## Getting Help

1. **Check logs:**
   ```bash
   docker compose logs -f api      # API logs
   docker compose logs -f db       # Database logs
   docker compose logs -f worker   # Worker logs
   ```

2. **Review documentation:**
   - Feature docs: `/docs/*.md`
   - API Reference: `/docs/API_REFERENCE.md`
   - Architecture: `/docs/architecture/decisions/`

3. **Run tests:**
   ```bash
   node scripts/api-smoke-test.js  # Full test suite
   ```

4. **Check database directly:**
   ```bash
   docker compose exec db psql -U postgres -d runtime_grid
   ```
