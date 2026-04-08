# Configuration Management Guide

> Status: Secondary reference. Start with [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md), [LOCAL_SETUP_AND_EXTENSION.md](LOCAL_SETUP_AND_EXTENSION.md), and [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) first. Use this guide for broader environment and configuration detail.

Comprehensive guide to configuring Runtime Grid for different environments and use cases.

**Table of Contents:**
- [Configuration Hierarchy](#configuration-hierarchy)
- [Environment Variables](#environment-variables)
- [Configuration Files](#configuration-files)
- [Features & Feature Flags](#features--feature-flags)
- [Performance Tuning](#performance-tuning)
- [Database Configuration](#database-configuration)
- [Logging Configuration](#logging-configuration)
- [Security Configuration](#security-configuration)
- [Backup & Disaster Recovery](#backup--disaster-recovery)
- [Configuration Examples](#configuration-examples)

---

## Configuration Hierarchy

Runtime Grid uses environment-based configuration in this order (highest priority first):

```
1. System Environment Variables (export VAR=value)
2. .env.production (or .env.staging, .env.development)
3. .env (fallback)
4. .env.example (template, defaults)
5. Hardcoded defaults in code
```

**Best Practice:** Never modify code for configuration. Always use environment variables.

---

## Environment Variables

### Core Application Settings

```bash
# Environment type
NODE_ENV=production                    # development, staging, production
LOG_LEVEL=info                         # debug, info, warn, error, fatal

# Server Ports
API_PORT=3000                          # API server
CUSTOMER_PORT=3001                     # Customer UI
BANK_OPS_PORT=3002                     # Bank ops UI
DOCS_PORT=3003                         # Documentation site
BUILDER_PORT=3004                      # Workflow builder UI

# Server Binding
API_HOST=0.0.0.0                       # localhost for dev, 0.0.0.0 for prod
CUSTOMER_HOST=0.0.0.0
BANK_OPS_HOST=0.0.0.0
DOCS_HOST=0.0.0.0
BUILDER_HOST=0.0.0.0
```

### Database Configuration

```bash
# Connection Details
DB_HOST=localhost                      # or managed DB hostname
DB_PORT=5432
DB_NAME=runtime_grid
DB_USER=runtime_user
DB_PASSWORD=your-secure-password

# Connection Security
DB_SSL=false                           # true for cloud databases
DB_SSL_REJECT_UNAUTHORIZED=false       # dev only, disable for prod certs

# Connection Pooling
DB_POOL_MIN=2                          # Minimum idle connections
DB_POOL_MAX=20                         # Maximum connections
DB_CONNECTION_TIMEOUT=5000             # Timeout in milliseconds
DB_IDLE_TIMEOUT=30000                  # Close idle after 30s

# Query Optimization
DB_STATEMENT_CACHE_SIZE=100
DB_APPLY_AUTHZID=false
```

### API Configuration

```bash
# CORS
API_CORS_ORIGIN="https://yourdomain.com,https://www.yourdomain.com"
API_CORS_CREDENTIALS=true
API_CORS_METHODS="GET,POST,PUT,DELETE,OPTIONS"

# Rate Limiting
API_RATE_LIMIT=100                     # requests per minute per IP
API_RATE_WINDOW=60000                  # milliseconds

# Request Limits
API_MAX_JSON_SIZE=1mb                  # Max JSON payload
API_MAX_URL_LENGTH=2048                # Max URL length

# Response Configuration
API_RESPONSE_TIMEOUT=30000             # Max response time
API_COMPRESSION=true                   # gzip responses
```

### Worker Configuration

```bash
# Worker Process
WORKER_ENABLED=true                    # Enable intent processing
WORKER_CONCURRENCY=5                   # Parallel intent handlers
WORKER_POLL_INTERVAL=500               # ms between checks
WORKER_BATCH_SIZE=10                   # Intents per cycle
WORKER_CLAIM_TIMEOUT=60000             # Max processing time
WORKER_RETRY_ATTEMPTS=3                # Retry failed intents
WORKER_RETRY_DELAY=5000                # ms before retry
```

### Observability & Monitoring

```bash
# Logging
LOG_LEVEL=info                         # debug, info, warn, error, fatal
LOG_FORMAT=json                        # json or text
LOG_DESTINATION=console                # console, file, or both
LOG_FILE_PATH=/var/log/runtime-grid/app.log
LOG_FILE_MAX_SIZE=100mb                # Rotate when reached
LOG_FILE_RETENTION_DAYS=30

# APM/Monitoring
APM_ENABLED=false                      # Enable Application Performance Monitoring
APM_SERVICE_NAME=runtime-grid-api
APM_SERVER_URL=http://localhost:8200
APM_LOG_LEVEL=warn
METRICS_ENABLED=true                   # Prometheus metrics
METRICS_PORT=9090
```

### Security

```bash
# JWT/Sessions
SESSION_SECRET=generate-random-string-here    # min 32 chars
JWT_SECRET=generate-random-secret-here        # different from session
JWT_EXPIRY=24h                         # Token expiration time
JWT_ALGORITHM=HS256

# API Keys
API_KEY_HEADER_NAME=x-api-key
API_KEY_LENGTH=32

# HTTPS/TLS
TLS_ENABLED=true
TLS_CERT_PATH=/etc/letsencrypt/live/yourdomain.com/fullchain.pem
TLS_KEY_PATH=/etc/letsencrypt/live/yourdomain.com/privkey.pem

# Security Headers
SECURITY_HEADERS_ENABLED=true
HSTS_MAX_AGE=31536000                  # Max-Age in seconds
HSTS_INCLUDE_SUBDOMAINS=true
```

### Feature Flags

```bash
# Enable/Disable Features
FEATURE_SCENARIOS=true                 # AI scenarios
FEATURE_CODEBASE_ANALYSIS=true         # Code analysis
FEATURE_BUILDER_TRANSFORMS=true        # Builder chains
FEATURE_GITHUB_INTEGRATION=true        # GitHub API
FEATURE_WEBHOOK_EVENTS=true            # Webhooks
FEATURE_AUDIT_LOG=true                 # Audit logging

# Feature-Specific Configuration
GITHUB_API_FETCH_REALTIME=false        # Expensive, disable in prod
SCENARIOS_CACHE_ENABLED=true
SCENARIOS_CACHE_TTL=3600               # seconds
```

### Backup & Disaster Recovery

```bash
# Automated Backups
BACKUP_ENABLED=true
BACKUP_TYPE=incremental                # full or incremental
BACKUP_SCHEDULE="0 2 * * *"            # 2 AM daily (cron format)
BACKUP_DESTINATION=s3://my-backup-bucket
BACKUP_RETENTION_DAYS=30
BACKUP_ENCRYPTION=true

# Point-in-Time Recovery
PITR_ENABLED=true
PITR_RETENTION_DAYS=7
```

### Cache Configuration

```bash
# Redis Cache (optional)
CACHE_ENABLED=false                    # true if Redis available
CACHE_PROVIDER=memory                  # memory or redis
CACHE_HOST=localhost
CACHE_PORT=6379
CACHE_PASSWORD=
CACHE_DB=0
CACHE_TTL_DEFAULT=3600                 # seconds
CACHE_MAX_SIZE_MEMORY=100               # MB
```

### Email/Notifications

```bash
# SMTP Configuration
EMAIL_ENABLED=false
EMAIL_PROVIDER=smtp                    # smtp, sendgrid, aws-ses
EMAIL_FROM=noreply@yourdomain.com
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your-email@gmail.com
SMTP_PASSWORD=your-app-password
SMTP_TLS=true

# Notification Events
NOTIFY_ON_ERROR=true
NOTIFY_ON_DEPLOYMENT=true
NOTIFY_RECIPIENTS=ops@company.com
```

### Environment-Specific Variables

```bash
# Development
DEBUG=true
DB_HOST=localhost
API_CORS_ORIGIN="http://localhost:*"

# Staging  
DEBUG=false
DB_HOST=staging-db.internal
API_CORS_ORIGIN="https://staging.yourdomain.com"

# Production
DEBUG=false
DB_HOST=prod-db-rds.amazonaws.com
API_CORS_ORIGIN="https://yourdomain.com"
BACKUP_ENABLED=true
```

---

## Configuration Files

### `.env` File Structure

```bash
# .env.example - Template file (safe to commit)
NODE_ENV=development
LOG_LEVEL=info
API_PORT=3000
DB_HOST=localhost
DB_USER=runtime_user
DB_PASSWORD=change-me
# ... rest of variables

# Do NOT commit these:
# .env
# .env.production
# .env.staging
# secrets.json
```

### Load Environment Variables at Runtime

**Method 1: Direct export (development)**
```bash
export $(cat .env | grep -v '^#' | xargs)
node apps/api/src/index.js
```

**Method 2: dotenv package (built-in)**
```javascript
// Automatically loads .env file
require('dotenv').config()
console.log(process.env.API_PORT)
```

**Method 3: Systemd EnvironmentFile (production)**
```bash
[Service]
EnvironmentFile=/apps/runtime-grid/.env.production
ExecStart=/usr/bin/node apps/api/src/index.js
```

**Method 4: Container/Docker**
```bash
docker run --env-file .env.production \
  -e NODE_ENV=production \
  runtime-grid-api:latest
```

---

## Features & Feature Flags

### Enabling/Disabling Features at Runtime

```bash
# Via environment variable
export FEATURE_CODEBASE_ANALYSIS=true
node apps/api/src/index.js

# Or in .env
FEATURE_CODEBASE_ANALYSIS=true
FEATURE_SCENARIOS=false
```

### Check Enabled Features

```bash
# API endpoint to check features (add if needed)
curl http://localhost:3000/api/health
# Response includes: features.scenarios: true/false
```

### Feature-Specific Configuration

**AI Scenarios:**
```bash
FEATURE_SCENARIOS=true
SCENARIOS_CACHE_ENABLED=true
SCENARIOS_CACHE_TTL=3600
SCENARIOS_PERSIST_ENABLED=true  # Save to database
```

**Codebase Analysis:**
```bash
FEATURE_CODEBASE_ANALYSIS=true
CODEBASE_MAX_FILES=1000
CODEBASE_MAX_FILE_SIZE_MB=5
CODEBASE_LANGUAGE_DETECTION=true
```

**Builder Transforms:**
```bash
FEATURE_BUILDER_TRANSFORMS=true
BUILDER_MAX_STEPS=50
BUILDER_STEP_TIMEOUT=10000  # ms
BUILDER_CONTEXT_PERSIST=true
```

**GitHub Integration:**
```bash
FEATURE_GITHUB_INTEGRATION=true
GITHUB_API_TOKEN=ghp_xxxxxxxxxxxx
GITHUB_API_FETCH_REALTIME=false  # Expensive
GITHUB_CACHE_REPOS=7200  # seconds
```

---

## Performance Tuning

### Database Connection Pool

```bash
# Small instance (1-2 concurrent users)
DB_POOL_MIN=1
DB_POOL_MAX=5

# Medium instance (10-50 concurrent)
DB_POOL_MIN=5
DB_POOL_MAX=20

# Large instance (100+ concurrent)
DB_POOL_MIN=10
DB_POOL_MAX=50
DB_CONNECTION_TIMEOUT=3000
```

### Worker Concurrency

```bash
# Low load
WORKER_CONCURRENCY=2
WORKER_BATCH_SIZE=5

# Medium load
WORKER_CONCURRENCY=5
WORKER_BATCH_SIZE=10

# High load
WORKER_CONCURRENCY=10
WORKER_BATCH_SIZE=20

# CPU-bound work
WORKER_CONCURRENCY=equal-to-CPU-count
# For 4 vCPU: WORKER_CONCURRENCY=4
```

### Cache Settings

```bash
# No cache (development)
CACHE_ENABLED=false

# In-memory cache (development/staging)
CACHE_ENABLED=true
CACHE_PROVIDER=memory
CACHE_MAX_SIZE_MEMORY=100  # MB

# Redis (production)
CACHE_ENABLED=true
CACHE_PROVIDER=redis
CACHE_HOST=redis.internal
CACHE_TTL_DEFAULT=3600  # 1 hour

# Aggressive cache (high traffic)
SCENARIOS_CACHE_TTL=7200      # 2 hours
CODEBASE_CACHE_TTL=86400      # 1 day
```

### Request Timeout Tuning

```bash
# API timeouts
API_RESPONSE_TIMEOUT=5000      # 5 seconds (API)
API_RESPONSE_TIMEOUT=30000     # 30 seconds (file download)
API_RESPONSE_TIMEOUT=120000    # 2 minutes (batch operations)

# Database timeouts
DB_CONNECTION_TIMEOUT=3000
DB_IDLE_TIMEOUT=30000
```

### Memory Management

```bash
# Node.js heap size (for large operations)
export NODE_OPTIONS="--max-old-space-size=2048"  # 2GB
node apps/api/src/index.js

# Disable swap (Linux)
sudo swapoff -a  # Not recommended, just for performance testing
```

---

## Database Configuration

### PostgreSQL Connection String

```bash
# Standard format
DATABASE_URL=postgresql://user:password@localhost:5432/runtime_grid

# With SSL
DATABASE_URL=postgresql://user:password@localhost:5432/runtime_grid?sslmode=require

# With parameters
DATABASE_URL=postgresql://user:password@localhost:5432/runtime_grid?sslmode=require&ssl_reject_unauthorized=false&application_name=runtime-grid-api
```

### PostgreSQL Performance Settings

```bash
# For small VM (2 vCPU, 4GB RAM)
shared_buffers = 1GB
effective_cache_size = 3GB
maintenance_work_mem = 256MB
checkpoint_completion_target = 0.9
wal_buffers = 16MB
default_statistics_target = 100
random_page_cost = 1.1

# For larger VM (8 vCPU, 32GB RAM)
shared_buffers = 8GB
effective_cache_size = 24GB
maintenance_work_mem = 2GB
work_mem = 20MB
checkpoint_completion_target = 0.9
random_page_cost = 1.1
effective_io_concurrency = 200
```

Set in `/etc/postgresql/16/main/postgresql.conf`:

```bash
sudo nano /etc/postgresql/16/main/postgresql.conf

# Find and modify:
shared_buffers = 8GB
effective_cache_size = 24GB

# Restart
sudo systemctl restart postgresql
```

### Backup Strategy

```bash
# Full backup (daily)
BACKUP_TYPE=full
BACKUP_SCHEDULE="0 2 * * *"  # 2 AM

# Incremental backup (every 6 hours)
BACKUP_TYPE=incremental
BACKUP_SCHEDULE="0 */6 * * *"

# Point-in-Time Recovery
PITR_ENABLED=true
PITR_RETENTION_DAYS=7
```

---

## Logging Configuration

### Log Levels

```bash
# Development (verbose)
LOG_LEVEL=debug      # All detailed information

# Staging (standard)
LOG_LEVEL=info       # Application activity

# Production (minimal)
LOG_LEVEL=warn       # Warnings and errors only

# Debugging Production
LOG_LEVEL=debug      # Temporarily enable, remember to turn off
```

### Log Output Configuration

```bash
# Console only (development)
LOG_DESTINATION=console
LOG_FORMAT=text

# File only (production)
LOG_DESTINATION=file
LOG_FILE_PATH=/var/log/runtime-grid/app.log
LOG_FILE_MAX_SIZE=100mb
LOG_FILE_RETENTION_DAYS=30
LOG_FORMAT=json      # Easier to parse

# Both (staging)
LOG_DESTINATION=both
LOG_FILE_PATH=/var/log/runtime-grid/app.log
```

### Structured Logging

```bash
# JSON format for cloud logging
LOG_FORMAT=json

# Output includes:
{
  "timestamp": "2026-03-28T14:30:45.123Z",
  "level": "info",
  "service": "api",
  "requestId": "req-123456",
  "message": "User created",
  "metadata": {
    "userId": "user-123",
    "email": "user@example.com"
  }
}
```

---

## Security Configuration

### Environment-Based Security Levels

**Development (Open)**
```bash
FEATURE_DEBUG_ENDPOINTS=true          # Load test endpoints
DEBUG=true
CORS_ORIGIN="http://localhost:*"
DB_SSL=false
TLS_ENABLED=false
SESSION_SECRET=dev-secret-ok-for-dev
LOG_LEVEL=debug
```

**Staging (Medium)**
```bash
FEATURE_DEBUG_ENDPOINTS=false
DEBUG=false
CORS_ORIGIN="https://staging.company.com"
DB_SSL=true
TLS_ENABLED=true
HSTS_MAX_AGE=604800                   # 1 week
SESSION_SECRET=generate-random-32-chars
LOG_LEVEL=info
```

**Production (Locked)**
```bash
FEATURE_DEBUG_ENDPOINTS=false
DEBUG=false
CORS_ORIGIN="https://company.com,https://www.company.com"
DB_SSL=true
DB_SSL_REJECT_UNAUTHORIZED=true
TLS_ENABLED=true
TLS_MIN_VERSION=TLSv1.2
HSTS_MAX_AGE=31536000               # 1 year
HSTS_INCLUDE_SUBDOMAINS=true
SESSION_SECRET=vault-managed-secret
JWT_SECRET=vault-managed-secret
LOG_LEVEL=warn
```

### Rate Limiting Per Environment

```bash
# Development - very permissive
API_RATE_LIMIT=10000
API_RATE_WINDOW=60000

# Staging - moderate
API_RATE_LIMIT=1000
API_RATE_WINDOW=60000

# Production - strict
API_RATE_LIMIT=100
API_RATE_WINDOW=60000
```

---

## Backup & Disaster Recovery

### Automated Backup Configuration

```bash
# Daily schedule
BACKUP_SCHEDULE="0 2 * * *"           # 2 AM UTC daily

# Hourly backup (high-value data)
BACKUP_SCHEDULE="0 * * * *"           # Every hour

# Multiple retention strategies
BACKUP_RETENTION_DAILY=30              # Keep 30 days of daily backups
BACKUP_RETENTION_WEEKLY=12             # Keep 12 weeks of weekly backups
BACKUP_RETENTION_MONTHLY=12            # Keep 12 months of monthly backups
```

### Backup Destination Configuration

```bash
# AWS S3
BACKUP_DESTINATION=s3://company-backups/runtime-grid
AWS_REGION=us-east-1
AWS_ACCESS_KEY_ID=your-key
AWS_SECRET_ACCESS_KEY=your-secret

# Google Cloud Storage
BACKUP_DESTINATION=gs://company-backups/runtime-grid

# Azure Blob Storage
BACKUP_DESTINATION=azure://company-backups/runtime-grid
AZURE_STORAGE_ACCOUNT=company
AZURE_STORAGE_KEY=your-key

# Local backup
BACKUP_DESTINATION=/var/backups/runtime-grid
BACKUP_SYNC_TO_S3=s3://company-backups  # Sync after local backup
```

### Disaster Recovery Window

```bash
# Recovery Point Objective (RPO) - acceptable data loss
RPO_MINUTES=5                          # Can only lose 5 minutes of data
# Requirement: Backup every 5 minutes or use PITR

# Recovery Time Objective (RTO) - time to recover
RTO_MINUTES=15                         # Must be fully recovered in 15 min
# Requirement: Fast restore, hot standby, failover automation
```

---

## Configuration Examples

### Example 1: Local Development

**`.env` file:**
```bash
NODE_ENV=development
LOG_LEVEL=debug
DEBUG=true

API_PORT=3000
CUSTOMER_PORT=3001
BANK_OPS_PORT=3002
DOCS_PORT=3003
BUILDER_PORT=3004

DB_HOST=localhost
DB_PORT=5432
DB_NAME=runtime_grid
DB_USER=postgres
DB_PASSWORD=postgres
DB_POOL_MIN=1
DB_POOL_MAX=5

WORKER_ENABLED=true
WORKER_CONCURRENCY=1

FEATURE_SCENARIOS=true
FEATURE_CODEBASE_ANALYSIS=true
FEATURE_BUILDER_TRANSFORMS=true

CACHE_ENABLED=false
```

**Start:**
```bash
npm install
npm run db:migrate
npm start
```

---

### Example 2: Staging Environment

**`.env.staging` file:**
```bash
NODE_ENV=staging
LOG_LEVEL=info
DEBUG=false

API_PORT=3000
API_CORS_ORIGIN="https://staging.company.com"

DB_HOST=staging-db-rds.amazonaws.com
DB_PORT=5432
DB_NAME=runtime_grid_staging
DB_USER=runtime_user
DB_PASSWORD=${VAULT_DB_PASSWORD}  # From secrets manager
DB_SSL=true
DB_POOL_MIN=3
DB_POOL_MAX=10

WORKER_ENABLED=true
WORKER_CONCURRENCY=3

API_RATE_LIMIT=500

BACKUP_ENABLED=true
BACKUP_SCHEDULE="0 1 * * *"
BACKUP_DESTINATION=s3://company-backups/staging

CACHE_ENABLED=true
CACHE_PROVIDER=redis
CACHE_HOST=staging-redis.internal
```

---

### Example 3: Production (High Availability)

**`.env.production` file:**
```bash
NODE_ENV=production
LOG_LEVEL=warn
LOG_FORMAT=json
DEBUG=false

API_PORT=3000
API_CORS_ORIGIN="https://company.com,https://www.company.com"
API_RATE_LIMIT=100

DB_HOST=prod-db-cluster.rds.amazonaws.com
DB_PORT=5432
DB_NAME=runtime_grid
DB_USER=${VAULT_DB_USER}
DB_PASSWORD=${VAULT_DB_PASSWORD}
DB_SSL=true
DB_SSL_REJECT_UNAUTHORIZED=true
DB_POOL_MIN=10
DB_POOL_MAX=50
DB_CONNECTION_TIMEOUT=3000

WORKER_ENABLED=true
WORKER_CONCURRENCY=8
WORKER_BATCH_SIZE=20

CACHE_ENABLED=true
CACHE_PROVIDER=redis
CACHE_HOST=prod-redis-cluster.internal
CACHE_TTL_DEFAULT=3600

BACKUP_ENABLED=true
BACKUP_SCHEDULE="0 2 * * *"
BACKUP_DESTINATION=s3://company-prod-backups
BACKUP_RETENTION_DAYS=90
PITR_ENABLED=true

TLS_ENABLED=true
TLS_CERT_PATH=/etc/letsencrypt/live/company.com/fullchain.pem
TLS_KEY_PATH=/etc/letsencrypt/live/company.com/privkey.pem
HSTS_MAX_AGE=31536000
HSTS_INCLUDE_SUBDOMAINS=true

SESSION_SECRET=${VAULT_SESSION_SECRET}
JWT_SECRET=${VAULT_JWT_SECRET}

APM_ENABLED=true
APM_SERVER_URL=https://apm.company.com
METRICS_ENABLED=true

FEATURE_GITHUB_FETCH_REALTIME=false  # Disable expensive features
```

---

## Configuration Validation

### Before Deployment

```bash
# Validate environment variables are set
./scripts/validate-config.sh

# Test database connection
npm run db:test-connection

# Run health checks
node scripts/api-smoke-test.js

# Check for required files
test -f /etc/letsencrypt/live/yourdomain.com/fullchain.pem || echo "MISSING: TLS cert"
test -f /apps/runtime-grid/.env.production || echo "MISSING: .env.production"
```

### Create validation script

**`scripts/validate-config.sh`:**
```bash
#!/bin/bash

# Required variables
REQUIRED_VARS=(
  "NODE_ENV"
  "DB_HOST"
  "DB_USER"
  "DB_PASSWORD"
  "API_PORT"
)

for var in "${REQUIRED_VARS[@]}"; do
  if [ -z "${!var}" ]; then
    echo "ERROR: Required variable $var is not set"
    exit 1
  fi
done

echo "✓ All required variables set"
```

---

## Troubleshooting Configuration

### Service won't start

```bash
# Check environment variables
env | grep DB_
env | grep NODE_ENV

# Check .env file
cat .env | grep -v '^#'

# Verify variables are exported
source .env && echo $DB_HOST
```

### Database connection fails

```bash
# Verify connection string
echo "postgresql://$DB_USER:$DB_PASSWORD@$DB_HOST:$DB_PORT/$DB_NAME"

# Test connection
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT 1"

# Check credentials
grep DB_ .env.production

# Check firewall/network
nc -zv $DB_HOST $DB_PORT
```

### API not responding on configured port

```bash
# Check port is free
sudo lsof -i :$API_PORT

# Check binding configuration
grep "API_HOST\|API_PORT" .env.production

# Verify service is running
sudo systemctl status runtime-grid-api.service
```

---

**Last Updated:** March 28, 2026  
**Version:** 1.0  
