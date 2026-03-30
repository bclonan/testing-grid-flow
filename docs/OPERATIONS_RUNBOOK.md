# Operations Runbook

Day-to-day operational procedures, service management, and incident response for Runtime Grid in production.

**Table of Contents:**
- [Daily Operations](#daily-operations)
- [Service Management](#service-management)
- [Incident Response](#incident-response)
- [Scaling Operations](#scaling-operations)
- [Maintenance Windows](#maintenance-windows)
- [Common Tasks](#common-tasks)
- [Emergency Procedures](#emergency-procedures)
- [Dashboards & Monitoring](#dashboards--monitoring)

---

## Daily Operations

### Morning Checklist (09:00 UTC)

```bash
#!/bin/bash
# File: /usr/local/bin/daily-check.sh

echo "=== Runtime Grid Daily Health Check ==="
echo "Time: $(date)"

# 1. Service Status
echo -e "\n[1] Checking service status..."
for service in runtime-grid-api runtime-grid-worker; do
  status=$(systemctl is-active $service)
  echo "  $service: $status"
  if [ "$status" != "active" ]; then
    echo "  WARNING: $service is not active!"
  fi
done

# 2. System Resources
echo -e "\n[2] Checking system resources..."
echo "  Memory: $(free -h | grep Mem | awk '{print $3 "/" $2}')"
echo "  Disk: $(df -h / | tail -1 | awk '{print $3 "/" $2}')"
echo "  CPU Load: $(uptime | awk -F'load average:' '{print $2}')"

# 3. Database Connection
echo -e "\n[3] Testing database..."
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT 1" > /dev/null 2>&1
if [ $? -eq 0 ]; then
  COUNT=$(psql -h $DB_HOST -U $DB_USER -d $DB_NAME -t -c "SELECT COUNT(*) FROM workflows;")
  echo "  Database OK - Workflows: $COUNT"
else
  echo "  ERROR: Cannot connect to database!"
fi

# 4. API Availability
echo -e "\n[4] Testing API..."
HTTP_CODE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/health)
if [ "$HTTP_CODE" = "200" ]; then
  echo "  API: OK (HTTP $HTTP_CODE)"
else
  echo "  ERROR: API returned HTTP $HTTP_CODE"
fi

# 5. Error Logs
echo -e "\n[5] Checking error logs (last hour)..."
ERROR_COUNT=$(sudo journalctl -u runtime-grid-api.service --since "1 hour ago" | grep -i error | wc -l)
echo "  Errors in last hour: $ERROR_COUNT"
if [ $ERROR_COUNT -gt 10 ]; then
  echo "  WARNING: High error count"
  sudo journalctl -u runtime-grid-api.service --since "1 hour ago" | grep -i error | head -5
fi

echo -e "\n=== Check Complete ==="
```

**Run daily:**
```bash
sudo chmod +x /usr/local/bin/daily-check.sh
/usr/local/bin/daily-check.sh

# Schedule via cron
crontab -e
# Add: 0 9 * * * /usr/local/bin/daily-check.sh
```

### Hourly Monitoring

```bash
# Watch key metrics
watch -n 60 'echo "=== Runtime Grid Metrics ==="; \
  echo "Services:"; systemctl status runtime-grid-* --no-pager | grep Active; \
  echo ""; echo "Memory:"; free -h | head -2; \
  echo ""; echo "API:"; curl -s http://localhost:3000/health; \
  echo ""; echo "Time: $(date)"'
```

---

## Service Management

### Starting Services (Manual)

```bash
# Start individual services
sudo systemctl start runtime-grid-api.service
sudo systemctl start runtime-grid-worker.service

# Start all runtime-grid services
sudo systemctl start runtime-grid-*.service

# Verify startup
sudo systemctl status runtime-grid-api.service
```

### Stopping Services (Planned Maintenance)

```bash
# Graceful stop (wait for in-flight requests)
sudo systemctl stop runtime-grid-worker.service  # Stop workers first
sleep 5  # Wait for pending intents
sudo systemctl stop runtime-grid-api.service     # Then stop API

# Force stop (immediate)
sudo systemctl kill runtime-grid-api.service
```

### Service Restart (Deployment/Updates)

```bash
# Rolling restart (zero downtime with load balancer)
for i in 1 2 3; do
  echo "Restarting instance $i..."
  ssh node-$i.internal "sudo systemctl restart runtime-grid-api.service"
  sleep 30  # Wait for instance to be healthy
  curl -f http://node-$i.internal:3000/health || {
    echo "ERROR: Instance $i not healthy after restart"
    exit 1
  }
done

# Single instance restart
sudo systemctl restart runtime-grid-api.service
# Wait for restart
sleep 5
curl http://localhost:3000/health

# Restart both services
sudo systemctl restart runtime-grid-api.service runtime-grid-worker.service
```

### Checking Service Logs

```bash
# Recent logs (last 50 lines)
sudo journalctl -u runtime-grid-api.service -n 50 --no-pager

# Follow logs in real-time
sudo journalctl -u runtime-grid-api.service -f

# Logs since specific time
sudo journalctl -u runtime-grid-api.service --since "2 hours ago"

# Filter by severity
sudo journalctl -u runtime-grid-api.service -p err  # Errors only

# Search for specific string
sudo journalctl -u runtime-grid-api.service -g "database connection"

# Export to file for analysis
sudo journalctl -u runtime-grid-api.service > /tmp/api-logs-$(date +%Y%m%d).txt
```

---

## Incident Response

### Incident Response Process

```
1. Detect: Monitor alerts, user reports, or automated checks
2. Assess: Determine severity and impact (P1-P4)
3. Respond: Take immediate mitigation action
4. Investigate: Root cause analysis
5. Resolve: Fix root cause
6. Restore: Return to normal operations
7. Review: Post-incident review
```

### Severity Levels

| Level | Impact | Response Time | Resolution Time |
|-------|--------|---------------|-----------------|
| P1 | Complete outage, no workaround | 15 min on-call | 1 hour |
| P2 | Major feature down | 30 min | 4 hours |
| P3 | Minor issue, workaround exists | 4 hours | 1 business day |
| P4 | Enhancement, no impact | Best effort | Sprint-based |

### P1: Complete Outage

**Detection:** API returns 502/503, health check fails

**Immediate Actions (0-5 min):**
```bash
# Check service status
sudo systemctl status runtime-grid-api.service

# If stopped, start immediately
sudo systemctl start runtime-grid-api.service

# Check logs for errors
sudo journalctl -u runtime-grid-api.service -n 100
```

**Diagnosis (5-15 min):**
```bash
# 1. Check database
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT 1"

# 2. Check system resources
free -h
df -h
ps aux | grep node

# 3. Check port binding
sudo lsof -i :3000

# 4. Manual API test
curl -v http://localhost:3000/health

# 5. Check application logs
sudo tail -100 /var/log/runtime-grid/app.log
```

**Recovery (15-60 min):**
```bash
# Scenario A: Service crashed
sudo systemctl restart runtime-grid-api.service
sleep 30
curl http://localhost:3000/health

# Scenario B: Database unreachable
# Failover to cold standby or rollback deployment
git log --oneline | head -5
git show HEAD:package.json | grep version
git revert HEAD  # If recent = service restart

# Scenario C: Out of disk space
df -h
sudo rm -rf /tmp/*  # Clean temp files
sudo du -sh /var/log/*  # Check log sizes
sudo journalctl --vacuum=50M  # Truncate old logs

# Scenario D: Port conflict
sudo lsof -i :3000
sudo kill -9 <PID>  # Kill process using port

# Verify recovery
curl http://localhost:3000/health
curl http://localhost:3000/api/accounts | head -c 200
```

**Communication (Ongoing):**
```bash
# Update incident channel
# Slack: #runtime-grid-incidents
# Message: "P1 Incident: API outage, diagnostic complete, 
#          root cause = disk full, recovering now, ETA 5 min"

# Notify stakeholders
# Email ops@company.com: "We experienced an outage from 14:32-14:47 UTC..."
```

**Post-Incident (After resolution):**
```bash
# Schedule post-incident review
# Root cause: Logs not rotated, filled 100GB disk
# Action: Enable log rotation, set retention to 14 days
# Follow-up: Update monitoring to alert at 80% disk usage
```

---

### P2: Major Feature Down

**Diagnosis Flow:**
```bash
# Check which feature is down
curl http://localhost:3000/api/scenarios  # Scenarios broken?
curl http://localhost:3000/api/builder/templates  # Builder broken?
curl http://localhost:3000/api/codebase/test-proj  # Analysis broken?

# Check worker status (if feature requires async)
sudo systemctl status runtime-grid-worker.service
ps aux | grep worker

# Check database for that feature
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << 'EOF'
SELECT COUNT(*) FROM workflows WHERE type='ai_assistant';
SELECT status, COUNT(*) FROM intents GROUP BY status;
EOF

# Test feature manually
php curl -X POST http://localhost:3000/api/scenarios/store \
  -H "Content-Type: application/json" \
  -d '{"scenarioKey":"test","type":"ai_assistant","context":{},"instructions":"test"}'
```

**Recovery Options:**
```bash
# Option 1: Restart specific service
sudo systemctl restart runtime-grid-worker.service

# Option 2: Clear cached data (if applicable)
redis-cli FLUSHDB  # If using Redis cache

# Option 3: Replay failed intents
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << 'EOF'
UPDATE intents SET status='pending' WHERE status='failed' AND created_at > NOW() - INTERVAL '1 hour';
EOF

# Option 4: Rollback recent code
git log --oneline | head -3
git revert HEAD
npm install && npm start
```

---

### P3: Minor Issue

**Queue for next maintenance window:**
```bash
# Create incident ticket
# Title: Occasional 404 on /api/workflows query
# Severity: P3
# Impact: 0.1% of requests, no workaround exists
# 
# Investigate in next maintenance window (target: 24 hours)
# Potential causes: Race condition, cache invalidation
# Temporary mitigation: None required
```

---

## Scaling Operations

### Horizontal Scaling (Add More VMs)

**Planning:**
```bash
# Current capacity
curl http://localhost:3000/metrics | grep "request_count"  # Requests/min
ps aux | grep node | wc -l  # Number of worker processes

# Capacity planning worksheet
# Current: 500 req/sec, 85% CPU utilization
# Target: 1000 req/sec (need 50% headroom)
# Instances needed: 3 small (1200 req/sec each)
# Decision: Scale from 1 => 3 instances
```

**Deployment:**
```bash
# 1. Create load balancer (if not exists)
# AWS ELB, Azure LB, or nginx

# 2. Deploy additional VMs (repeat VM_DEPLOYMENT.md steps)
for i in 2 3 4; do
  terraform apply \
    -var="instance_count=$i" \
    -var="instance_name=runtime-grid-$i"
done

# 3. Register instances with load balancer
aws elb register-instances-with-load-balancer \
  --load-balancer-name runtime-grid-lb \
  --instances runtime-grid-1 runtime-grid-2 runtime-grid-3

# 4. Configure shared PostgreSQL (managed RDS)
# Point all instances to same DB_HOST

# 5. Verify health
for i in 1 2 3; do
  curl http://runtime-grid-$i.internal:3000/health
done

# 6. Load test
ab -n 10000 -c 100 http://your-load-balancer/api/health
```

### Vertical Scaling (Bigger VM)

**When horizontal scaling isn't enough:**
```bash
# 1. Create snapshot of current VM
aws ec2 create-snapshot --volume-id vol-xxxxx

# 2. Stop current VM
sudo systemctl stop runtime-grid-*.service

# 3. Resize instance type
# AWS: Stop => right-click => Instance Settings => Change Instance Type
# Or: Create larger VM and migrate

# 4. Start services
sudo systemctl start runtime-grid-api.service
sudo systemctl start runtime-grid-worker.service

# 5. Verify
curl http://localhost:3000/health

# 6. Monitor performance
watch -n 5 'ps aux | grep -E "PID|node" | head -20'
```

### Database Scaling

**When database becomes bottleneck:**
```bash
# 1. Enable read replicas
# AWS RDS: Create read replica (read-only copy)
# Azure: Create read replica region

# 2. Update application to use replicas for reads
DB_READ_HOST=db-read-replica.rds.amazonaws.com  # For SELECT queries
DB_WRITE_HOST=db-write-master.rds.amazonaws.com  # For INSERT/UPDATE/DELETE

# 3. Add indexes for slow queries
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << 'EOF'
CREATE INDEX idx_workflows_account_type ON workflows(account_id, type);
CREATE INDEX idx_intents_workflow_status ON intents(workflow_id, status);
ANALYZE;
EOF

# 4. Archive old data
# Move workflows older than 1 year to archive table
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << 'EOF'
INSERT INTO workflows_archive 
SELECT * FROM workflows WHERE created_at < NOW() - INTERVAL '1 year';
DELETE FROM workflows WHERE created_at < NOW() - INTERVAL '1 year';
EOF
```

---

## Maintenance Windows

### Planned Maintenance Process

**1. Announce (T-48 hours)**
```bash
# Notify users
# Email: "Scheduled maintenance Sunday 2-4 AM UTC"
# Status page: Update status to "Maintenance Planned"
# Slack: #announcement channel

# Set auto-reply: "We're undergoing scheduled maintenance..."
```

**2. Prepare (T-24 hours)**
```bash
# Backup current state
/usr/local/bin/backup-runtime-grid.sh

# Test backup restore
pg_restore -h localhost -U postgres -d test_restore runtime_grid_backup.sql

# Notify on-call team
# Email/Slack on-call rotation

# Final change review
git log --oneline -10
# Review all changes in: CHANGELOG.md

# Build and test new version
npm install
npm test  # Run full test suite
npm run build
```

**3. Execute (During window)**
```bash
# 1. Enable maintenance mode (optional)
# Return 503 for all requests, keeping logs

# 2. Stop workers first (graceful shutdown)
sudo systemctl stop runtime-grid-worker.service
sleep 5  # Let pending jobs complete

# 3. Backup production database
pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME | gzip > \
  /var/backups/pre-maintenance-$(date +%Y%m%d-%H%M%S).sql.gz

# 4. Apply migrations (if any)
npm run db:migrate

# 5. Stop API
sudo systemctl stop runtime-grid-api.service

# 6. Deploy new code
cd /apps/runtime-grid
git pull origin main
npm install --production
npm run build

# 7. Restart services
sudo systemctl start runtime-grid-api.service
sudo systemctl start runtime-grid-worker.service

# 8. Verify services
for i in 1 2 3; do
  echo "Waiting 5s for service startup..."
  sleep 5
  curl http://localhost:3000/health && echo "✓ Health OK" || echo "✗ Health FAILED"
done

# 9. Run smoke tests
npm test
# Expected: All 20 tests pass

# 10. Disable maintenance mode
```

**4. Verify (After maintenance)**
```bash
# Health checks
curl http://localhost:3000/api/health
curl http://localhost:3000/api/accounts | head -c 100

# Database integrity
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << 'EOF'
SELECT COUNT(*) FROM workflows;
SELECT status, COUNT(*) FROM intents GROUP BY status;
EOF

# Log verification (no new errors)
sudo journalctl -u runtime-grid-api.service --since "30 min ago" | grep ERROR

# Announce completion
# Email/Slack: "Maintenance complete. All systems operational."
# Status page: "Operational"
```

---

## Common Tasks

### Adding a New User/Account

```bash
# Via API
curl -X POST http://localhost:3000/api/accounts \
  -H "Content-Type: application/json" \
  -d '{
    "name": "New Company",
    "email": "admin@newcompany.com",
    "type": "business"
  }'

# Via database (quick)
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << EOF
INSERT INTO accounts (id, name, email, account_type, created_at)
VALUES (gen_random_uuid(), 'New Company', 'admin@newcompany.com', 'business', NOW());
EOF
```

### Resetting a Workflow

```bash
# Find workflow
WORKFLOW_ID="wf-12345-67890"

# Cancel all pending intents
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << EOF
UPDATE intents SET status='cancelled'
WHERE workflow_id='$WORKFLOW_ID' AND status!='done';
EOF

# Mark workflow as failed
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << EOF
UPDATE workflows SET status='failed'
WHERE id='$WORKFLOW_ID';
EOF

# Or delete (if you want to retry)
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << EOF
DELETE FROM workflows WHERE id='$WORKFLOW_ID';
DELETE FROM intents WHERE workflow_id='$WORKFLOW_ID';
EOF
```

### Clearing Cache

```bash
# If using Redis
redis-cli
> FLUSHDB  # Clear current database
> QUIT

# If using in-memory cache
# Restart service (forces cache clear)
sudo systemctl restart runtime-grid-api.service
```

###  Exporting Data

```bash
# Export workflows
psql -h $DB_HOST -U $DB_USER -d $DB_NAME \
  -c "COPY (SELECT * FROM workflows) TO STDOUT WITH CSV HEADER" \
  > workflows_export.csv

# Export events
psql -h $DB_HOST -U $DB_USER -d $DB_NAME \
  -c "COPY (SELECT * FROM events) TO STDOUT WITH CSV HEADER" \
  > events_export.csv

# Export and compress
pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME | gzip > runtime_grid_dump.sql.gz
```

---

## Emergency Procedures

### Complete System Failure (Total Outage)

**Step 1: Assess (5 min)**
```bash
# Connect to VM via console (not SSH)
# Check system is booting

# If no hardware failures:
ssh -i backup-key.pem admin@vm-ip

# Check system status
systemctl status
ps aux | head -20
free -h
df -h
```

**Step 2: Restore from Backup (15-30 min)**
```bash
# Option A: Restore from database snapshot
# AWS: RDS => Snapshots => Restore Latest
# Azure: Database => Point-in-Time Restore => Latest

# Option B: Restore from backup file
pg_restore -h new-db.rds.amazonaws.com \
  -U runtime_user \
  -d runtime_grid \
  runtime_grid_backup.sql

# Option C: Restore entire VM from snapshot
# Cloud provider console => Create instance from snapshot
```

**Step 3: Verify Data Integrity**
```bash
# Connect to restored database
psql -h $DB_HOST -U $DB_USER -d $DB_NAME

# Check data
SELECT COUNT(*) FROM workflows;
SELECT MAX(created_at) FROM workflows;
SELECT status, COUNT(*) FROM intents GROUP BY status;

# Verify recent updates
SELECT * FROM workflows 
  WHERE created_at > NOW() - INTERVAL '1 hour'
  ORDER BY created_at DESC
  LIMIT 5;
```

**Step 4: Resume Operations**
```bash
# Start services
sudo systemctl start runtime-grid-api.service
sudo systemctl start runtime-grid-worker.service

# Run tests
npm test

# Notify stakeholders
# Email: "System restored from T-30 min backup.
#         May have lost last 30 minutes of data.
#         Please verify your recent transactions."
```

### Database Corruption

**Diagnosis:**
```bash
# Error when accessing data
# "ERROR: invalid block format"
# or persistent connection failures

# Check database logs
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT version();"

# Try REINDEX
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << EOF
REINDEX DATABASE runtime_grid;
EOF
```

**Recovery:**
```bash
# 1. If REINDEX fails: restore from backup
# Step 1-4 in "Complete System Failure" above

# 2. If partial corruption: repair database
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << EOF
VACUUM FULL ANALYZE;
EOF

# 3. Verify
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT COUNT(*) FROM workflows;"
```

---

## Dashboards & Monitoring

### Key Metrics to Watch

| Metric | Threshold | Alert |
|--------|-----------|-------|
| API Response Time | > 2s | WARN |
| API Error Rate | > 1% | WARN, > 5% ALERT |
| Database CPU | > 80% | WARN, > 95% ALERT |
| Database Connections | > 80% pool | WARN |
| Disk Usage | > 80% | WARN, > 95% ALERT |
| Memory Usage | > 85% | WARN, > 95% ALERT |
| Pending Intents | > 1000 | WARN |
| Worker Lag | > 5 min | ALERT |

### Create Monitoring Dashboard (Grafana)

```bash
# Install Grafana
sudo apt install -y grafana-server

# Access: http://localhost:3000 (admin/admin)

# Connect Prometheus data source
# Add panels for:
# - Request rate (graph)
# - API latency (heatmap)
# - Error rate (gauge)
# - Database connections (stat)
# - Disk usage (bar gauge)
# - Worker queue depth (graph)
```

### Alert Rules (Prometheus)

```yaml
# /etc/prometheus/rules.yml
groups:
  - name: runtime-grid
    rules:
      - alert: APIDown
        expr: up{job="runtime-grid-api"} == 0
        for: 1m
        annotations:
          summary: "API is down"
          
      - alert: HighErrorRate
        expr: (rate(http_errors_total[5m]) / rate(http_requests_total[5m])) > 0.05
        for: 5m
        annotations:
          summary: "Error rate > 5%"
          
      - alert: DiskFull
        expr: (node_filesystem_avail_bytes{mountpoint="/"} / node_filesystem_size_bytes) < 0.1
        for: 5m
        annotations:
          summary: "Disk usage > 90%"
```

---

## On-Call Responsibilities

### On-Call Engineer Duties

**Monday - Friday 09:00-17:00 UTC (Business Hours)**
```
- Monitor alerts in Slack #incidents
- Respond to P1/P2 incidents within 15-30 min
- Update incident status in Slack
- Document resolution steps
```

**Friday - Monday (On-Call Weekend)**
```
- Respond to ALL alerts (P1-P4) within 1 hour
- Have infrastructure access credentials ready
- Be prepared to restore from backups
- Phone call available for critical issues
```

### Escalation Path

```
Engineer on-call (0-15 min)
  ↓ If not responsive or can't resolve
Tech Lead on-call (0-30 min)
  ↓ If systemic/infrastructure issue
DevOps Lead (0-30 min)
  ↓ If major incident requiring CTO review
CTO (on-call rotation)
```

### Post-Incident Blameless Review

```bash
# Schedule 24-48 hours after incident
# Attendees: On-call engineer, tech lead, relevant engineers
# Duration: 30-60 minutes

# Agenda:
# 1. Timeline (what happened and when)
# 2. Impact (users affected, data loss)
# 3. Root causes (technical issues, human error)
# 4. Contributing factors (lack of alerts, monitoring gaps)
# 5. Action items (prevent recurrence)
# 6. Process improvements

# Output: Incident Report with:
# - What failed
# - Why it failed
# - How we'll prevent it
# - Follow-up tasks with owners
```

---

**Last Updated:** March 28, 2026  
**Revision:** 1.0  
**Next Review:** Q2 2026
