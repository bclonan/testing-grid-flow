# 🚀 DEPLOYMENT GUIDE

**Complete Guide to Deploying Runtime Grid**

---

## Table of Contents

1. [Deployment Checklist](#deployment-checklist)
2. [Local Development](#local-development)
3. [Docker Deployment](#docker-deployment)
4. [Kubernetes Deployment](#kubernetes-deployment)
5. [CI/CD Pipeline](#cicd-pipeline)
6. [Monitoring & Observability](#monitoring--observability)
7. [Scaling](#scaling)
8. [Upgrades](#upgrades)
9. [Backup & Recovery](#backup--recovery)

---

## Deployment Checklist

### Pre-Deployment

- [ ] PostgreSQL 16+ installed and accessible
- [ ] Node.js 20+ LTS installed
- [ ] Docker/Docker Compose 24+ installed
- [ ] Git repository cloned
- [ ] Environment variables configured
- [ ] DNS/networking configured
- [ ] SSL/TLS certificates obtained (production)
- [ ] Backup strategy defined
- [ ] Monitoring tools configured
- [ ] Team trained on deployment procedures

### Deployment Steps

- [ ] Database migration (001_schema.sql)
- [ ] Seed data loaded (002_seed.sql)
- [ ] API server built and started
- [ ] Background workers started
- [ ] UI services started
- [ ] Health checks passed
- [ ] Tests passing
- [ ] Smoke tests verified
- [ ] Documentation updated
- [ ] Team notified

### Post-Deployment

- [ ] Monitor logs for errors (24 hrs)
- [ ] Verify workflow processing working
- [ ] Check database growth rate
- [ ] Confirm backups running
- [ ] Load testing (if applicable)
- [ ] Security scan (if applicable)

---

## Local Development

### Setup (One-time)

```bash
# 1. Clone repository
git clone <repo-url>
cd runtime-grid

# 2. Install Node dependencies
npm install

# 3. Install service dependencies (each app)
cd apps/api && npm install && cd ../..
cd apps/worker && npm install && cd ../..
cd apps/docs-site && npm install && cd ../..
# ... repeat for other apps

# 4. Create .env file
cat > .env << EOF
DATABASE_URL=postgresql://postgres:postgres@localhost:5432/runtime_grid
NODE_ENV=development
PORT=3000
WORKER_POLL_MS=1000
LOG_LEVEL=debug
EOF

# 5. Create PostgreSQL database
createdb runtime_grid
psql runtime_grid < infra/db/001_schema.sql
psql runtime_grid < infra/db/002_seed.sql
```

### Running Locally (Development)

```bash
# Terminal 1: Database (if not running as service)
docker run --rm -p 5432:5432 \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=runtime_grid \
  postgres:16-alpine

# Terminal 2: API Server
cd apps/api
npm start

# Terminal 3: Background Worker
cd apps/worker
npm start

# Terminal 4: Docs Site
cd apps/docs-site
npm start

# Terminal 5: Bank Ops UI
cd apps/bank-ops-web
npm start

# Terminal 6: Customer UI
cd apps/customer-web
npm start

# Terminal 7: Workflow Builder
cd apps/workflow-builder-web
npm start

# Browser: http://localhost:3003
```

### Local Testing

```bash
# Run tests
npm test

# Run specific test
npm test -- --testNamePattern="intent processing"

# Watch mode
npm test -- --watch

# Coverage
npm test -- --coverage
```

---

## Docker Deployment

### Docker Compose (Quick Start)

**File:** `infra/docker-compose.yml`

```bash
# Start all services
cd infra
docker compose up -d

# View logs
docker compose logs -f

# Restart specific service
docker compose restart api

# Stop all
docker compose down

# Clean up (warning: deletes volumes)
docker compose down -v
```

### Building Images

```bash
# Build all images
docker compose build

# Build specific image
docker compose build api

# Build with no cache
docker compose build --no-cache api
```

### Environment Configuration

**File:** `infra/.env`

```bash
# Database
POSTGRES_USER=postgres
POSTGRES_PASSWORD=secure_password_here
POSTGRES_DB=runtime_grid

# Services
API_PORT=3000
DOCS_PORT=3003
WORKER_POLL_MS=1000

# Performance
DB_POOL_SIZE=10
```

### Health Checks

```bash
# Check service status
docker compose ps

# Test API health
curl http://localhost:3000/api/workflows

# Check database
docker compose exec db pg_isready

# View service logs
docker compose logs api
docker compose logs worker
```

---

## Kubernetes Deployment

### Prerequisites

```
✓ Kubernetes cluster (EKS, AKS, GKE, or local minikube)
✓ kubectl CLI installed
✓ Helm 3+ (optional, recommended)
✓ Container registry (Docker Hub, ECR, ACR, GCR)
```

### Basic Deployment

**File:** `k8s/deployment.yaml`

```yaml
---
# PostgreSQL StatefulSet
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: postgres
  namespace: runtime-grid
spec:
  serviceName: postgres
  replicas: 1
  selector:
    matchLabels:
      app: postgres
  template:
    metadata:
      labels:
        app: postgres
    spec:
      containers:
      - name: postgres
        image: postgres:16-alpine
        ports:
        - containerPort: 5432
        env:
        - name: POSTGRES_DB
          value: runtime_grid
        - name: POSTGRES_PASSWORD
          valueFrom:
            secretKeyRef:
              name: postgres-secret
              key: password
        volumeMounts:
        - name: postgres-storage
          mountPath: /var/lib/postgresql/data
  volumeClaimTemplates:
  - metadata:
      name: postgres-storage
    spec:
      accessModes: [ "ReadWriteOnce" ]
      storageClassName: standard
      resources:
        requests:
          storage: 10Gi

---
# API Deployment
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: runtime-grid
spec:
  replicas: 3
  selector:
    matchLabels:
      app: api
  template:
    metadata:
      labels:
        app: api
    spec:
      containers:
      - name: api
        image: runtime-grid-api:latest
        ports:
        - containerPort: 3000
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: database-secret
              key: url
        - name: NODE_ENV
          value: production
        - name: PORT
          value: "3000"
        livenessProbe:
          httpGet:
            path: /api/workflows
            port: 3000
          initialDelaySeconds: 10
          periodSeconds: 10
        readinessProbe:
          httpGet:
            path: /api/workflows
            port: 3000
          initialDelaySeconds: 5
          periodSeconds: 5
        resources:
          requests:
            cpu: 100m
            memory: 256Mi
          limits:
            cpu: 1
            memory: 512Mi

---
# Worker Deployment
apiVersion: apps/v1
kind: Deployment
metadata:
  name: worker
  namespace: runtime-grid
spec:
  replicas: 2
  selector:
    matchLabels:
      app: worker
  template:
    metadata:
      labels:
        app: worker
    spec:
      containers:
      - name: worker
        image: runtime-grid-worker:latest
        env:
        - name: DATABASE_URL
          valueFrom:
            secretKeyRef:
              name: database-secret
              key: url
        - name: NODE_ENV
          value: production
        - name: WORKER_POLL_MS
          value: "1000"
        resources:
          requests:
            cpu: 200m
            memory: 256Mi
          limits:
            cpu: 1
            memory: 512Mi

---
# API Service
apiVersion: v1
kind: Service
metadata:
  name: api
  namespace: runtime-grid
spec:
  type: LoadBalancer
  ports:
  - port: 80
    targetPort: 3000
    protocol: TCP
  selector:
    app: api

---
# PostgreSQL Service
apiVersion: v1
kind: Service
metadata:
  name: postgres
  namespace: runtime-grid
spec:
  clusterIP: None
  ports:
  - port: 5432
    targetPort: 5432
  selector:
    app: postgres
```

### Deploy to Kubernetes

```bash
# Create namespace
kubectl create namespace runtime-grid

# Create secrets
kubectl create secret generic postgres-secret \
  --from-literal=password=<secure-password> \
  -n runtime-grid

kubectl create secret generic database-secret \
  --from-literal=url=postgresql://postgres:<password>@postgres:5432/runtime_grid \
  -n runtime-grid

# Apply manifests
kubectl apply -f k8s/deployment.yaml

# Check status
kubectl get pods -n runtime-grid
kubectl get services -n runtime-grid

# View logs
kubectl logs -f deployment/api -n runtime-grid
kubectl logs -f deployment/worker -n runtime-grid

# Scale workers
kubectl scale deployment worker --replicas=5 -n runtime-grid
```

---

## CI/CD Pipeline

### GitHub Actions Example

**File:** `.github/workflows/deploy.yml`

```yaml
name: Build & Deploy

on:
  push:
    branches: [ main ]
  pull_request:
    branches: [ main ]

jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_DB: runtime_grid
          POSTGRES_PASSWORD: postgres
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
        ports:
          - 5432:5432

    steps:
    - uses: actions/checkout@v3
    
    - name: Setup Node.js
      uses: actions/setup-node@v3
      with:
        node-version: '20'
    
    - name: Install dependencies
      run: npm install
    
    - name: Lint
      run: npm run lint
    
    - name: Run tests
      run: npm test
      env:
        DATABASE_URL: postgresql://postgres:postgres@localhost:5432/runtime_grid
    
    - name: Build
      run: npm run build

  build-docker:
    needs: test
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    
    steps:
    - uses: actions/checkout@v3
    
    - name: Build Docker images
      run: |
        docker compose build --no-cache
    
    - name: Push to registry
      run: |
        echo "${{ secrets.DOCKER_PASSWORD }}" | docker login -u "${{ secrets.DOCKER_USERNAME }}" --password-stdin
        docker tag runtime-grid-api ${{ secrets.DOCKER_USERNAME }}/runtime-grid-api:latest
        docker push ${{ secrets.DOCKER_USERNAME }}/runtime-grid-api:latest

  deploy:
    needs: build-docker
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    
    steps:
    - name: Deploy to production
      run: |
        # Deploy commands here
        kubectl apply -f k8s/deployment.yaml
        kubectl rollout status deployment/api -n runtime-grid
```

---

## Monitoring & Observability

### Log Aggregation

```bash
# View all logs
docker compose logs

# Follow logs
docker compose logs -f api

# Logs for specific service
docker compose logs worker --tail 100

# JSON formatted
docker compose logs --format json
```

### Metrics

```bash
# Database connections
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT version();"

# Intent processing rate
docker compose logs worker | grep "processed" | wc -l

# Database size
docker compose exec db psql -U postgres -d runtime_grid \
  -c "SELECT pg_size_pretty(pg_database_size('runtime_grid'));"
```

### Alerting

```bash
# Check for errors
docker compose logs | grep -i error

# Failed intents
curl http://localhost:3000/api/workflows |\
  jq '.[] | select(.status=="failed")'

# Database connections
docker compose exec db psql -U postgres \
  -c "SELECT count(*) FROM pg_stat_activity;"
```

---

## Scaling

### Horizontal Scaling (Workers)

```bash
# Increase worker replicas
docker compose up --scale worker=5 -d

# In Kubernetes
kubectl scale deployment worker --replicas=10 -n runtime-grid
```

### Database Scaling

```bash
# Connection pool increase
DB_POOL_SIZE=20 docker compose up -d

# Read replica setup (production)
# Set up PostgreSQL streaming replication
# Route reads to replicas
```

### API Scaling

```bash
# Multiple API instances
docker compose up --scale api=3 -d

# Configure load balancer (nginx)
docker compose up nginx -d
```

---

## Upgrades

### Blue-Green Deployment

```bash
# 1. Start new version (green)
docker compose up --build -d api

# 2. Verify new version
curl http://localhost:3000/api/workflows

# 3. Switch traffic (update load balancer)
# ... update routing rules

# 4. Monitor green environment
docker compose logs api -f

# 5. If issues, switch back to blue
# ... revert routing rules
```

### Canary Deployment

```bash
# 1. Route 10% of traffic to new version
# 2. Monitor metrics and errors
# 3. Gradually increase (25%, 50%, 100%)
# 4. Finally retire old version
```

### Database Migrations

```bash
# 1. Backup existing database
docker compose exec db pg_dump -U postgres runtime_grid > backup.sql

# 2. Apply new schema
docker compose exec db psql -U postgres -d runtime_grid < infra/db/003_migration.sql

# 3. Verify
docker compose logs db

# 4. If issues, restore
docker compose exec db psql -U postgres -d runtime_grid < backup.sql
```

---

## Backup & Recovery

### Automatic Backups

```bash
# Daily backup script
#!/bin/bash
DATE=$(date +%Y%m%d_%H%M%S)
docker compose exec -T db pg_dump -U postgres runtime_grid > backups/runtime_grid_$DATE.sql
gzip backups/runtime_grid_$DATE.sql

# Add to crontab for daily execution
0 2 * * * /path/to/backup.sh
```

### Manual Backup

```bash
# Backup database
docker compose exec db pg_dump -U postgres runtime_grid > backup.sql

# Backup volumes
docker run --rm -v infra_postgres_data:/data -v $(pwd):/backup \
  alpine tar czf /backup/postgres_data.tar.gz -C /data .

# Backup output files
tar czf runtime_data.tar.gz runtime-data/
```

### Recovery

```bash
# Restore database
docker compose exec db psql -U postgres -d runtime_grid < backup.sql

# Restore volume
docker run --rm -v infra_postgres_data:/data -v $(pwd):/backup \
  alpine tar xzf /backup/postgres_data.tar.gz -C /data/

# Restore files
tar xzf runtime_data.tar.gz
```

---

## Troubleshooting Deployment

See [TROUBLESHOOTING.md](TROUBLESHOOTING.md)

