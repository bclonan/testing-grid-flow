# VM Deployment & Configuration Guide

> Status: Secondary reference. Start with [PLATFORM_HANDBOOK.md](PLATFORM_HANDBOOK.md), [LOCAL_SETUP_AND_EXTENSION.md](LOCAL_SETUP_AND_EXTENSION.md), and [PRODUCTION_READINESS.md](PRODUCTION_READINESS.md) first. Use this guide only when you need VM-specific deployment detail beyond the main local/runtime docs.

Complete guide to deploying Runtime Grid to a production Virtual Machine.

**Table of Contents:**
- [Prerequisites](#prerequisites)
- [VM Planning](#vm-planning)
- [Installation](#installation)
- [Configuration](#configuration)
- [Deployment](#deployment)
- [Security](#security)
- [Monitoring](#monitoring)
- [Maintenance](#maintenance)
- [Troubleshooting](#troubleshooting)

---

## Prerequisites

### VM Requirements

**Minimum Specs:**
- CPU: 2 vCPU (4+ recommended for production)
- RAM: 4GB (8GB+ recommended for production)
- Storage: 20GB (50GB+ recommended with growth buffer)
- OS: Ubuntu 20.04 LTS / 22.04 LTS, CentOS 8, or equivalent
- Network: Static IP address, outbound internet for package downloads

**Recommended Production Specs:**
- CPU: 4+ vCPU
- RAM: 16GB
- Storage: 100GB SSD
- Network: Static IP, private subnet, load balancer frontend
- Backup: Automated snapshots

### Network Requirements

- **Inbound:** Port 80 (HTTP), 443 (HTTPS), 22 (SSH)
- **Outbound:** Port 443 (npm, Docker Hub), 53 (DNS)
- **Internal:** Ports 3000-3004 (APIs, UIs)
- **Database Internal:** Port 5432 (PostgreSQL - local only)

### Access Requirements

- SSH access to VM with sudo privileges
- Domain name (for HTTPS/TLS)
- Email account for notifications/alerts
- API keys/secrets stored externally (never in code)

---

## VM Planning

### Deployment Architecture

```
┌─────────────────────────────────────────┐
│         Load Balancer / Reverse Proxy   │
│         (nginx, HAProxy, or cloud LB)   │
└────────────────────┬────────────────────┘
                     │
        ┌────────────┴────────────┐
        │                         │
┌───────▼────────────┐  ┌────────▼───────────┐
│   Runtime Grid     │  │  Runtime Grid      │
│   Instance #1      │  │  Instance #2       │
│   (API + Workers)  │  │  (API + Workers)   │
└───────┬────────────┘  └────────┬───────────┘
        │                        │
        └────────────┬───────────┘
                     │
         ┌───────────▼──────────┐
         │   PostgreSQL 16      │
         │   (Shared Database)  │
         └──────────────────────┘
```

**Single Instance (Development):**
- One VM with Docker Compose
- All services on one machine
- PostgreSQL in container or managed service

**Multi-Instance (Production):**
- 2+ VMs running API + workers
- Load balancer distributes traffic
- PostgreSQL on managed database (AWS RDS, Azure Database, etc.) or shared VM
- Redis for session/cache layer (optional)

### Configuration Files Strategy

```
Environment: development | staging | production
├── .env.development      # Local overrides
├── .env.staging          # Staging configuration
├── .env.production       # Production configuration (NOT in git)
└── .env.example          # Template with safe defaults
```

**Never commit:**
- `.env.production`
- Database passwords
- API keys
- TLS certificates

---

## Installation

### Step 1: SSH to VM and Update System

```bash
# Connect to VM
ssh -i /path/to/key.pem user@your-vm-ip

# Update system packages
sudo apt update && sudo apt upgrade -y

# Install essential tools
sudo apt install -y curl wget git build-essential htop

# Verify system
uname -a
cat /etc/os-release
```

### Step 2: Install Node.js 20

```bash
# Option A: Using NodeSource repository (recommended)
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Option B: Using nvm (node version manager)
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.39.0/install.sh | bash
source ~/.bashrc
nvm install 20
nvm use 20

# Verify installation
node --version  # v20.10.0+
npm --version   # 10.0.0+

# Install global tools
npm install -g pm2 # Process manager for Node.js
pm2 --version
```

### Step 3: Install Docker & Docker Compose

```bash
# Add Docker repository
sudo apt-get remove docker docker-engine docker.io containerd runc -y
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | sudo gpg --dearmor -o /usr/share/keyrings/docker-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/docker-archive-keyring.gpg] https://download.docker.com/linux/ubuntu $(lsb_release -cs) stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null

# Install Docker
sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin

# Add current user to docker group (avoid sudo)
sudo usermod -aG docker $USER
newgrp docker  # Activate new group membership

# Verify Docker
docker --version
docker compose version
```

### Step 4: Install PostgreSQL (Option A: On VM)

```bash
# Install PostgreSQL 16
sudo apt install -y postgresql-16 postgresql-contrib-16

# Start and enable service
sudo systemctl start postgresql
sudo systemctl enable postgresql

# Verify
sudo -u postgres psql --version

# Create application database and user
sudo -u postgres psql << EOF
CREATE USER runtime_user WITH PASSWORD 'your-secure-password-here';
CREATE DATABASE runtime_grid OWNER runtime_user;
ALTER DATABASE runtime_grid SET timezone = 'UTC';
GRANT ALL PRIVILEGES ON DATABASE runtime_grid TO runtime_user;
EOF

# Test connection (from local machine)
psql -h your-vm-ip -U runtime_user -d runtime_grid -c "SELECT 1"
```

### Step 4B: Use Managed Database (Option B: Recommended for Production)

Instead of local PostgreSQL, use cloud-managed:

```bash
# AWS RDS Example
# Console → RDS → Create Database
# - Engine: PostgreSQL 16
# - Instance: db.t3.medium or larger
# - Storage: 100GB, encrypted, multi-AZ
# - Backup retention: 30 days
# - Enhanced monitoring: enabled

# Azure Database Example
# Portal → Create Resource → Azure Database for PostgreSQL
# - Flexible Server (recommended)
# - Compute: Standard_D2s_v3 or larger
# - Storage: 100GB
# - Backup retention: 35 days

# Store connection string in .env
export DB_HOST="runtime-db.c1abc.us-east-1.rds.amazonaws.com"
export DB_PORT="5432"
export DB_NAME="runtime_grid"
export DB_USER="runtime_user"
export DB_PASSWORD="your-secure-password"
```

### Step 5: Clone Repository

```bash
# Navigate to application directory
cd /apps
sudo mkdir -p runtime-grid
sudo chown $USER:$USER runtime-grid

# Clone repository
cd runtime-grid
git clone https://github.com/your-org/runtime-grid-real-demo-builder-channel.git .
git checkout main  # or your production branch

# Verify structure
ls -la
# Expect: apps/ packages/ infra/ docs/ scripts/ package.json README.md
```

### Step 6: Install Dependencies

```bash
# Install root dependencies
npm install

# Install workspace dependencies
npm install --workspaces

# Verify installations
npm list --depth=0 --workspaces
```

---

## Configuration

### Step 1: Create Environment Files

```bash
# Copy example file
cp .env.example .env
cp .env.example .env.production

# Edit for VM environment
nano .env.production
```

**`.env.production` template:**

```bash
# ============================================
# Runtime Grid VM Configuration
# ============================================

# Node Environment
NODE_ENV=production
LOG_LEVEL=info

# API Configuration
API_PORT=3000
API_HOST=0.0.0.0
API_CORS_ORIGIN="https://yourdomain.com,https://www.yourdomain.com"
API_RATE_LIMIT=100  # requests per minute

# Customer Application
CUSTOMER_PORT=3001
CUSTOMER_HOST=0.0.0.0

# Bank Ops Application
BANK_OPS_PORT=3002
BANK_OPS_HOST=0.0.0.0

# Docs Site
DOCS_PORT=3003
DOCS_HOST=0.0.0.0

# Builder UI
BUILDER_PORT=3004
BUILDER_HOST=0.0.0.0

# ============================================
# Database Configuration
# ============================================

# PostgreSQL Connection (local or managed)
DB_HOST=localhost          # Or: your-db-host.rds.amazonaws.com
DB_PORT=5432
DB_NAME=runtime_grid
DB_USER=runtime_user
DB_PASSWORD=your-secure-password-here
DB_SSL=true                # Enable for managed databases
DB_POOL_MIN=2              # Minimum connections
DB_POOL_MAX=20             # Maximum connections
DB_CONNECTION_TIMEOUT=5000 # ms

# ============================================
# Security & Authentication
# ============================================

# JWT/Session (if implementing auth)
SESSION_SECRET=generate-random-string-here
JWT_SECRET=generate-random-string-here

# API Keys for external services
# GITHUB_API_KEY=ghp_xxxxxxxxxxxx
# SENDGRID_API_KEY=SG.xxxxxxxxxxxx

# ============================================
# Observability & Monitoring
# ============================================

# Application Insights / Monitoring
ENABLE_APM=true
APM_SERVER_URL=http://localhost:8200  # or cloud APM service
ENVIRONMENT=production
REGION=us-east-1

# Logging
LOG_DESTINATION=file              # file, stdout, or service
LOG_FILE_PATH=/var/log/runtime-grid/app.log
LOG_RETENTION_DAYS=30

# ============================================
# Performance & Tuning
# ============================================

# Worker Configuration
WORKER_ENABLED=true
WORKER_CONCURRENCY=5     # Simultaneous intent processors
WORKER_POLL_INTERVAL=500 # ms between checks
WORKER_BATCH_SIZE=10     # Intents claimed per cycle

# Caching
CACHE_ENABLED=true
CACHE_TTL_SECONDS=3600
CACHE_MAX_SIZE=1000

# ============================================
# Backup & Disaster Recovery
# ============================================

# Automated Backups
BACKUP_ENABLED=true
BACKUP_SCHEDULE="0 2 * * *"  # 2 AM daily (cron format)
BACKUP_DESTINATION=s3://backup-bucket/runtime-grid
BACKUP_RETENTION_DAYS=30

# ============================================
# Feature Flags
# ============================================

FEATURE_SCENARIOS=true
FEATURE_CODEBASE_ANALYSIS=true
FEATURE_BUILDER_TRANSFORMS=true
FEATURE_GITHUB_INTEGRATION=true
FEATURE_GITHUB_FETCH_REALTIME=false  # Expensive, disable in production
```

### Step 2: Setup Systemd Services

Create service files for auto-start and restart:

```bash
# Create API service
sudo tee /etc/systemd/system/runtime-grid-api.service > /dev/null << EOF
[Unit]
Description=Runtime Grid API Server
After=network.target postgresql.service
Wants=postgresql.service

[Service]
Type=simple
User=runtime
WorkingDirectory=/apps/runtime-grid
EnvironmentFile=/apps/runtime-grid/.env.production
ExecStart=/usr/bin/node apps/api/src/index.js
Restart=always
RestartSec=10
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

# Create worker service
sudo tee /etc/systemd/system/runtime-grid-worker.service > /dev/null << EOF
[Unit]
Description=Runtime Grid Intent Worker
After=network.target postgresql.service runtime-grid-api.service
Wants=postgresql.service

[Service]
Type=simple
User=runtime
WorkingDirectory=/apps/runtime-grid
EnvironmentFile=/apps/runtime-grid/.env.production
ExecStart=/usr/bin/node apps/worker/src/index.js
Restart=always
RestartSec=10
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

# Enable services
sudo systemctl daemon-reload
sudo systemctl enable runtime-grid-api.service
sudo systemctl enable runtime-grid-worker.service

# Start services
sudo systemctl start runtime-grid-api.service
sudo systemctl start runtime-grid-worker.service

# Check status
sudo systemctl status runtime-grid-api.service
sudo systemctl status runtime-grid-worker.service

# View logs
sudo journalctl -u runtime-grid-api.service -f  # Follow logs
sudo journalctl -u runtime-grid-api.service -n 100  # Last 100 lines
```

### Step 3: Configure Reverse Proxy (nginx)

```bash
# Install nginx
sudo apt install -y nginx

# Create configuration
sudo tee /etc/nginx/sites-available/runtime-grid > /dev/null << EOF
upstream runtime_grid_api {
  server 127.0.0.1:3000;
  keepalive 64;
}

upstream runtime_grid_customer {
  server 127.0.0.1:3001;
}

upstream runtime_grid_ops {
  server 127.0.0.1:3002;
}

upstream runtime_grid_docs {
  server 127.0.0.1:3003;
}

# Redirect HTTP to HTTPS
server {
  listen 80;
  server_name yourdomain.com;
  return 301 https://\$server_name\$request_uri;
}

# Main HTTPS server
server {
  listen 443 ssl http2;
  server_name yourdomain.com;

  # TLS/SSL Certificates
  ssl_certificate /etc/letsencrypt/live/yourdomain.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/yourdomain.com/privkey.pem;
  ssl_protocols TLSv1.2 TLSv1.3;
  ssl_ciphers HIGH:!aNULL:!MD5;
  ssl_prefer_server_ciphers on;

  # Security headers
  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  add_header X-Content-Type-Options "nosniff" always;
  add_header X-Frame-Options "SAMEORIGIN" always;

  # Logging
  access_log /var/log/nginx/runtime-grid-access.log;
  error_log /var/log/nginx/runtime-grid-error.log;

  # API proxy
  location /api {
    proxy_pass http://runtime_grid_api;
    proxy_http_version 1.1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
    proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto \$scheme;
    proxy_redirect off;
  }

  # SSE events endpoint
  location /api/events/stream {
    proxy_pass http://runtime_grid_api;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_buffering off;
    proxy_cache_bypass \$http_pragma \$http_authorization;
    access_log off;
  }

  # Customer UI
  location /customer {
    proxy_pass http://runtime_grid_customer/;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
  }

  # Bank Ops UI
  location /ops {
    proxy_pass http://runtime_grid_ops/;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
  }

  # Docs
  location /docs {
    proxy_pass http://runtime_grid_docs/;
    proxy_set_header Host \$host;
    proxy_set_header X-Real-IP \$remote_addr;
  }

  # Static assets cache
  location ~* \.(js|css|png|jpg|jpeg|gif|svg|ico)$ {
    expires 30d;
    add_header Cache-Control "public, immutable";
  }
}
EOF

# Enable site
sudo ln -s /etc/nginx/sites-available/runtime-grid /etc/nginx/sites-enabled/
sudo rm -f /etc/nginx/sites-enabled/default

# Test configuration
sudo nginx -t

# Start nginx
sudo systemctl restart nginx
sudo systemctl enable nginx
```

### Step 4: Setup TLS Certificates (Let's Encrypt)

```bash
# Install Certbot
sudo apt install -y certbot python3-certbot-nginx

# Get certificate (auto-update nginx config)
sudo certbot certonly --standalone -d yourdomain.com -d www.yourdomain.com

# or with nginx plugin
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com

# Verify renewal
sudo certbot renew --dry-run

# Auto-renewal via systemd
sudo systemctl enable certbot.timer
sudo systemctl start certbot.timer
```

### Step 5: Database Initialization

```bash
# Load schema
npm run db:migrate  # or manual:
psql -h $DB_HOST -U $DB_USER -d $DB_NAME < infra/db/001_schema.sql

# Seed initial data
npm run db:seed  # or manual:
psql -h $DB_HOST -U $DB_USER -d $DB_NAME < infra/db/002_seed.sql

# Verify
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT COUNT(*) as workflow_count FROM workflows;"
```

---

## Deployment

### Step 1: Build Production Artifacts

```bash
# Install dependencies (clean)
rm -rf node_modules package-lock.json
npm ci  # Clean install from package-lock.json

# Build any frontend assets
npm run build --workspace=@runtime-grid/customer-web
npm run build --workspace=@runtime-grid/bank-ops-web
npm run build --workspace=@runtime-grid/docs-site

# Verify build
ls -la apps/customer-web/dist
```

### Step 2: Run Tests Before Deployment

```bash
# Run smoke tests
npm test  # or
node scripts/api-smoke-test.js

# Expected output:
# ✓ Test 1: Health check
# ✓ Test 2: Account enumeration
# ... (18 more tests) ...
# All 20 tests passed!
```

### Step 3: Database Backup Before Deployment

```bash
# Create backup
BACKUP_FILE="runtime_grid_backup_$(date +%Y%m%d_%H%M%S).sql"
pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME > "$BACKUP_FILE"

# Upload to backup storage
aws s3 cp "$BACKUP_FILE" s3://backup-bucket/runtime-grid/

# Verify backup
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT COUNT(*) FROM workflows;" # Before
```

### Step 4: Deploy with Zero Downtime

**Option A: Blue-Green Deployment**

```bash
# Terminal 1: Deploy to "green" (new instance)
cd /apps/runtime-grid-new
git clone ... && npm ci && npm build

# Start new services
sudo systemctl start runtime-grid-api-new.service

# Run tests against new instance
node scripts/api-smoke-test.js --port 3010

# If tests pass: Switch load balancer
# Update nginx upstream to point to new instance

# Keep old instance for quick rollback
```

**Option B: Rolling Restart**

```bash
# Graceful restart (minimal downtime)
sudo systemctl restart runtime-grid-api.service

# With load balancer: restart one server at a time
for i in 1 2 3; do
  echo "Restarting instance $i..."
  sudo systemctl restart runtime-grid-api-$i.service
  sleep 10
  curl -f http://localhost:3000/health || echo "Instance $i not ready"
done
```

### Step 5: Verify Deployment

```bash
# Check services running
sudo systemctl status runtime-grid-api.service
sudo systemctl status runtime-grid-worker.service

# Test API endpoints
curl https://yourdomain.com/api/health
curl https://yourdomain.com/api/accounts
curl https://yourdomain.com/api/workflows?limit=1

# Check database
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT COUNT(*) FROM workflows;"

# Monitor logs
sudo journalctl -u runtime-grid-api.service - -since "10 min ago" -f

# Performance check
ps aux | grep node
free -h
df -h
```

---

## Security

### Step 1: Firewall Configuration

```bash
# Enable UFW firewall
sudo ufw enable

# Allow SSH (CRITICAL: before enabling firewall!)
sudo ufw allow 22/tcp

# Allow web traffic
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp

# Allow internal services (from localhost only)
sudo ufw allow from 127.0.0.1 to 127.0.0.1 port 5432

# Verify rules
sudo ufw status numbered

# For multi-VM setup: Allow between instances
sudo ufw allow from 10.0.1.0/24  # Internal network range
```

### Step 2: SSH Hardening

```bash
# Generate SSH key (on local machine)
ssh-keygen -t ed25519 -C "runtime-grid-deploy" -N "" -f ~/.ssh/runtime-grid

# Copy public key to VM
ssh-copy-id -i ~/.ssh/runtime-grid.pub user@your-vm-ip

# Edit SSH config on VM
sudo nano /etc/ssh/sshd_config

# Change these settings:
Port 22                      # Use non-standard port for production: 2222
PermitRootLogin no
PasswordAuthentication no    # Keys only
PubkeyAuthentication yes
Protocol 2
X11Forwarding no
```

### Step 3: User & Permissions

```bash
# Create application user
sudo useradd -m -s /bin/bash -G docker runtime

# Restrict directory permissions
sudo chown -R runtime:runtime /apps/runtime-grid
sudo chmod 755 /apps/runtime-grid
sudo chmod 700 /apps/runtime-grid/.env.production  # Sensitive files
sudo chmod 700 /apps/runtime-grid/.env

# Restrict database user
# (Already done in DB setup with limited GRANT)
```

### Step 4: Environment Secrets Management

**Local .env file (never in git):**
```bash
# Add to .gitignore
echo ".env.production" >> .gitignore
echo ".env.staging" >> .gitignore
echo ".env" >> .gitignore
```

**Use secrets manager for secrets:**

```bash
# Option 1: AWS Secrets Manager
aws secretsmanager create-secret \
  --name runtime-grid/prod/db-password \
  --secret-string "your-database-password"

# Option 2: HashiCorp Vault
vault write secret/runtime-grid/prod \
  db_password="your-database-password" \
  api_key="your-api-key"

# Option 3: Local encrypted file
sudo apt install -y gnupg
gpg --symmetric .env.production  # Creates .env.production.gpg
gpg --decrypt .env.production.gpg > .env  # Decrypt when needed
```

### Step 5: Application Security Headers

Already configured in nginx (see above), verify:

```bash
# Test HTTPS
curl -I https://yourdomain.com

# Should include:
# Strict-Transport-Security: max-age=31536000
# X-Content-Type-Options: nosniff
# X-Frame-Options: SAMEORIGIN
```

---

## Monitoring

### Step 1: Application Monitoring

```bash
# Install pm2 monitoring
pm2 install pm2-auto-pull
pm2 install pm2-logrotate

# Start with pm2 (alternative to systemd)
cd /apps/runtime-grid
pm2 start --name "api" apps/api/src/index.js -- --env production
pm2 start --name "worker" apps/worker/src/index.js -- --env production

# Monitor
pm2 monit
pm2 logs api --lines 100 --follow
```

### Step 2: System Monitoring

```bash
# Install tools
sudo apt install -y htop nethogs iotop

# Create monitoring dashboard
# Option 1: Prometheus + Grafana
sudo docker run -d -p 9090:9090 prom/prometheus

# Option 2: Cloud monitoring (AWS CloudWatch, Azure Monitor)
# Install agent and configure metrics

# Manual monitoring
watch -n 5 'free -h; echo "---"; ps aux | grep node'
```

### Step 3: Log Aggregation

**Local logging:**
```bash
# View API logs
sudo tail -f /var/log/runtime-grid/app.log

# View nginx logs
sudo tail -f /var/log/nginx/runtime-grid-access.log

# Search logs
sudo grep "ERROR" /var/log/runtime-grid/app.log
sudo grep "500" /var/log/nginx/runtime-grid-access.log
```

**Cloud logging:**
```bash
# AWS CloudWatch
aws logs tail /aws/ec2/runtime-grid --follow

# Azure Monitor
az monitor metrics list --resource runtime-grid

# Google Cloud Logging
gcloud logging read --limit 100 --format json
```

### Step 4: Database Monitoring

```bash
# Connect to database
psql -h $DB_HOST -U $DB_USER -d $DB_NAME

# Check database size
SELECT pg_size_pretty(pg_database_size('runtime_grid'));

# Check table sizes
SELECT schemaname, tablename, pg_size_pretty(pg_total_relation_size(schemaname||'.'||tablename))
FROM pg_tables WHERE schemaname = 'public'
ORDER BY pg_total_relation_size(schemaname||'.'||tablename) DESC;

# Check active connections
SELECT count(*) FROM pg_stat_activity;

# Check slow queries
SELECT query, calls, mean_time FROM pg_stat_statements 
ORDER BY mean_time DESC LIMIT 10;
```

### Step 5: Alerting

```bash
# Configure email alerts
sudo apt install -y postfix

# Create health check script
cat > /usr/local/bin/runtime-grid-health-check.sh << 'EOF'
#!/bin/bash
API_STATUS=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:3000/health)
if [ "$API_STATUS" != "200" ]; then
  echo "ALERT: API unhealthy, status $API_STATUS" | mail -s "Runtime Grid Alert" ops@company.com
fi
EOF

sudo chmod +x /usr/local/bin/runtime-grid-health-check.sh

# Schedule health checks (crontab)
crontab -e
# Add: */5 * * * * /usr/local/bin/runtime-grid-health-check.sh
```

---

## Maintenance

### Step 1: Auto-Scaling (For Multi-Instance Setup)

```bash
# AWS Auto Scaling Group example
aws autoscaling create-launch-configuration \
  --launch-configuration-name runtime-grid-lc \
  --image-id ami-0c55b159cbfafe1f0 \
  --instance-type t3.medium \
  --user-data file://user-data.sh

aws autoscaling create-auto-scaling-group \
  --auto-scaling-group-name runtime-grid-asg \
  --launch-configuration-name runtime-grid-lc \
  --min-size 2 \
  --max-size 10 \
  --desired-capacity 2 \
  --load-balancer-names runtime-grid-elb
```

### Step 2: Backup Strategy

```bash
# Daily automated backups (add to crontab)
0 2 * * * /usr/local/bin/backup-runtime-grid.sh

# Create backup script
cat > /usr/local/bin/backup-runtime-grid.sh << 'EOF'
#!/bin/bash
BACKUP_DIR="/var/backups/runtime-grid"
BACKUP_FILE="$BACKUP_DIR/backup_$(date +\%Y\%m\%d_\%H\%M\%S).sql"

mkdir -p "$BACKUP_DIR"
pg_dump -h $DB_HOST -U $DB_USER -d $DB_NAME > "$BACKUP_FILE"

# Upload to S3
aws s3 cp "$BACKUP_FILE" s3://backup-bucket/runtime-grid/

# Keep only last 30 days locally
find "$BACKUP_DIR" -name "*.sql" -mtime +30 -delete
EOF

sudo chmod +x /usr/local/bin/backup-runtime-grid.sh
```

### Step 3: Updates & Patching

```bash
# Security updates
sudo apt update && sudo apt upgrade -y

# Node.js updates (plan maintenance window)
nvm install 20.11.0  # Latest LTS
nvm use 20.11.0
npm install -g npm

# Application updates
cd /apps/runtime-grid
git pull origin main
npm ci
npm run build

# Restart services
sudo systemctl restart runtime-grid-api.service
sudo systemctl restart runtime-grid-worker.service
```

### Step 4: Performance Optimization

```bash
# Enable gzip compression in nginx
sudo nano /etc/nginx/nginx.conf
# Add: gzip on; gzip_types text/plain application/json;

# Tune database
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << EOF
-- Enable query optimization
CREATE INDEX idx_workflows_account_type ON workflows(account_id, type);
CREATE INDEX idx_events_workflow ON events(workflow_id);
ANALYZE;
EOF

# Monitor query performance
sudo -u postgres psql -d $DB_NAME << 'EOF'
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
SELECT query, mean_time FROM pg_stat_statements ORDER BY mean_time DESC LIMIT 10;
EOF
```

---

## Troubleshooting

### API Not Starting

```bash
# Check systemd status
sudo systemctl status runtime-grid-api.service

# View full error log
sudo journalctl -u runtime-grid-api.service -n 50 --no-pager

# Manual run to see errors
cd /apps/runtime-grid
node apps/api/src/index.js

# Check port conflicts
sudo lsof -i :3000
```

### Database Connection Errors

```bash
# Test database connectivity
psql -h $DB_HOST -U $DB_USER -d $DB_NAME -c "SELECT 1"

# If fails: Check .env variables
cat /apps/runtime-grid/.env.production | grep DB_

# Verify database exists
psql -h $DB_HOST -U postgres -l | grep runtime_grid

# Check connection pool
psql -h $DB_HOST -U $DB_USER -d $DB_NAME << EOF
SELECT count(*) FROM pg_stat_activity WHERE datname = 'runtime_grid';
EOF
```

### Out of Disk Space

```bash
# Check disk usage
df -h

# Find large files
sudo du -sh /* | sort -hr

# Clean Docker/images (if using containers)
docker system prune -a --volumes

# Rotate and compress old logs
sudo logrotate -f /etc/logrotate.d/nginx
```

### High Memory Usage

```bash
# Check process memory
ps aux | grep node | sort -k4 -nr

# Check memory leaks
npm install -g clinic
clinic doctor -- node apps/api/src/index.js

# View heap dump
node --expose-gc apps/api/src/index.js
# Use 0x for heap analysis: npx 0x -- node apps/api/src/index.js
```

### SSL Certificate Issues

```bash
# Check certificate expiration
sudo certbot certificates

# Renew manually
sudo certbot renew

# Force renewal
sudo certbot renew --force-renewal

# Test renewal
sudo certbot renew --dry-run

# Check nginx SSL config
sudo nginx -T | grep ssl
```

---

## Production Checklist

Before going live:

- [ ] VM provisioned with correct specs
- [ ] Static IP assigned
- [ ] SSH keys configured, password auth disabled
- [ ] Firewall rules configured
- [ ] TLS certificate installed
- [ ] Environment variables set in .env.production
- [ ] Database initialized and tested
- [ ] Backup strategy configured
- [ ] Monitoring/alerting setup
- [ ] All 20 smoke tests passing
- [ ] Load tested (with expected traffic)
- [ ] Disaster recovery plan documented
- [ ] Team trained on deployment/operations
- [ ] Rollback procedure tested
- [ ] DNS configured and tested
- [ ] CDN configured (if needed)
- [ ] Rate limiting configured
- [ ] Logging and retention policy set
- [ ] Data retention/GDPR policy documented
- [ ] Security audit completed

---

## Scaling Guide

### Vertical Scaling (Bigger VM)

```bash
# For short term: Increase VM size
# 1. Create snapshot
# 2. Stop VM
# 3. Change instance type
# 4. Restart and test
```

### Horizontal Scaling (Multiple VMs)

```bash
# 1. Setup load balancer (nginx, AWS ELB)
# 2. Deploy identical instances
# 3. Use shared PostgreSQL (RDS or managed service)
# 4. Configure health checks
# 5. Test failover

# Example with 3 instances:
Instance 1 (API + Worker)
Instance 2 (API + Worker)
Instance 3 (Shared PostgreSQL or RDS)
  ↓ (Behind load balancer) ↓
Load Balancer
  ↓
Router/Reverse Proxy (nginx)
```

---

## Support & Resources

- **Logs:** `/var/log/runtime-grid/app.log`
- **Configuration:** `/apps/runtime-grid/.env.production`
- **Systemd services:** `/etc/systemd/system/runtime-grid-*.service`
- **Nginx config:** `/etc/nginx/sites-available/runtime-grid`
- **Database backups:** AWS S3 or local `/var/backups/runtime-grid`

---

**Last Updated:** March 28, 2026  
**Version:** Production 1.0  
**Maintained By:** DevOps Team
