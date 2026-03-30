#!/usr/bin/env bash
# AI Task Bot Quick Reference

# =============================================================================
# QUICK START - Run all services in 30 seconds
# =============================================================================

# Terminal 1: Start Docker services
function start_docker() {
    cd infra
    docker-compose up -d
    echo "✅ Docker containers started"
}

# Terminal 2: Start API
function start_api() {
    cd apps/api
    npm install >/dev/null 2>&1
    npm start
}

# Terminal 3: Start Docs
function start_docs() {
    cd apps/docs-site
    npm install >/dev/null 2>&1
    npm start
}

# Terminal 4: Start Worker (optional)
function start_worker() {
    cd apps/worker
    npm install >/dev/null 2>&1
    npm start
}

# =============================================================================
# VERIFY SERVICES
# =============================================================================

function verify_services() {
    echo "🔍 Checking services..."
    
    # Check API
    curl -s http://localhost:3000/health | grep -q "ok" && echo "✅ API (3000)" || echo "❌ API (3000)"
    
    # Check Docs
    curl -s http://localhost:8080/ | grep -q "html" && echo "✅ Docs (8080)" || echo "❌ Docs (8080)"
    
    # Check Docker
    docker-compose ps | grep -q "Up" && echo "✅ Docker services" || echo "❌ Docker services"
}

# =============================================================================
# ACCESS INTERFACE
# =============================================================================

function open_ui() {
    echo "🌐 Opening AI Task Bot UI..."
    
    # Detect OS and open browser
    if [[ "$OSTYPE" == "linux-gnu"* ]]; then
        xdg-open "http://localhost:8080/ai-task-bot.html"
    elif [[ "$OSTYPE" == "darwin"* ]]; then
        open "http://localhost:8080/ai-task-bot.html"
    elif [[ "$OSTYPE" == "msys" || "$OSTYPE" == "win32" ]]; then
        start "http://localhost:8080/ai-task-bot.html"
    else
        echo "Open manually: http://localhost:8080/ai-task-bot.html"
    fi
}

# =============================================================================
# QUICK COMMANDS (Copy & Paste)
# =============================================================================

# View logs
# docker-compose logs -f

# Kill all Node processes
# pkill -f "node"

# Restart everything
# docker-compose down && docker-compose up -d

# Seed database
# npm run seed

# Benchmark runner
# npm run benchmark:tx

# =============================================================================
# KEYBOARD SHORTCUTS (In AI Task Bot UI)
# =============================================================================

# Ctrl+Shift+B → Open AI Task Bot (if integration script loaded)

# =============================================================================
# TROUBLESHOOTING CHECKLIST
# =============================================================================

TROUBLESHOOTING = """
❓ "Launching task..." but nothing happens
   → Check API: curl http://localhost:3000/health
   → If failed: npm start in apps/api

❓ No events in Live Stream
   → Did you submit a task first?
   → Check subscription type is "Workflow View (Raw)"
   → Check DevTools Network tab for SSE connection

❓ High latency / slow updates
   → Check CPU: top (Mac/Linux) or Task Manager (Windows)
   → Check memory usage
   → Ensure Docker has resources: docker info | grep "Memory"

❓ Services not starting
   → Check ports: netstat -tlnp | grep :3000
   → Check Node version: node --version (need 16+)
   → Check npm: npm --version

❓ Database errors
   → Check Docker: docker-compose ps
   → Check logs: docker-compose logs db
   → Recreate: docker-compose down -v && docker-compose up
"""

# =============================================================================
# DOCUMENTATION MAP
# =============================================================================

DOCUMENTATION = """
START HERE:
  📘 AI_TASK_BOT_QUICKSTART.md
     ↓
  📗 AI_TASK_BOT.md (full integration)
     ↓
  📙 MULTI_CHANNEL_SUBSCRIBERS.md (deep dive)

FOR SPECIFIC TOPICS:
  
  ⚙️  Architecture Decisions:
     docs/architecture/decisions/ADR-005-builder-and-channel.md
  
  🚀 Deployment:
     docs/VM_DEPLOYMENT.md
     docs/OPERATIONS_RUNBOOK.md
  
  📡 API Reference:
     docs/API_REFERENCE.md
  
  🔧 Builder Transforms:
     docs/BUILDER_TRANSFORMS.md
  
  🤖 AI Scenarios:
     docs/AI_SCENARIOS.md
  
  💻 Code Analysis:
     docs/CODEBASE_ANALYSIS.md
"""

# =============================================================================
# API ENDPOINTS (Quick Reference)
# =============================================================================

API_ENDPOINTS = """
CREATE WORKFLOW:
  POST http://localhost:3000/api/workflows
  Content-Type: application/json
  {
    "type": "workflow_chain",
    "accountId": "user-123",
    "context": { "steps": [...] }
  }

SUBSCRIBE TO EVENTS:
  GET http://localhost:3000/api/events/stream
  ?subscriptionType=workflow_view
  &workflowId=wf-abc123
  &view=customer|raw|ops|audit

FIREHOSE SUBSCRIPTION:
  GET http://localhost:3000/api/events/stream
  ?subscriptionType=firehose

GET WORKFLOW:
  GET http://localhost:3000/api/workflows/{id}

LIST WORKFLOWS:
  GET http://localhost:3000/api/workflows
"""

# =============================================================================
# FEATURE MATRIX
# =============================================================================

FEATURES = """
TASK TYPES (6):
  ✅ Code Analysis
  ✅ Code Generation
  ✅ Code Refactor
  ✅ Test Generation
  ✅ Documentation
  ✅ Performance Check

AI HELPERS (4):
  ✅ Code Analyzer - AST + metrics
  ✅ AI Suggester - Recommendations
  ✅ Test Generator - Test cases
  ✅ Doc Writer - API docs

PRIORITY LEVELS (4):
  ✅ Low
  ✅ Medium
  ✅ High
  ✅ Critical

PROJECTION VIEWS (4):
  🔴 Raw - All events unfiltered
  🟢 Customer - User-friendly only
  🟡 Ops - Operational detail
  🔵 Audit - Compliance with provenance
"""

# =============================================================================
# PERFORMANCE TARGETS
# =============================================================================

PERFORMANCE = """
LATENCY:
  Task Creation: <200ms ✅
  Event Propagation: <50ms ✅
  Projection: <10ms ✅
  UI Update: <33ms ✅

CAPACITY:
  Concurrent Subscribers: 100+ ✅
  Events/Second: 1000+ ✅
  Memory/Subscriber: <2KB ✅
  Workflows/System: 50+ ✅
"""

# =============================================================================
# NEXT STEPS AFTER QUICKSTART
# =============================================================================

NEXT = """
AFTER FIRST TASK (5 minute milestone):
  1. Try different task types
  2. Select multiple AI helpers
  3. Open Live Stream modal
  4. Try all 4 projection views (raw, customer, ops, audit)

AFTER UNDERSTANDING FLOW (15 minute milestone):
  1. Read MULTI_CHANNEL_SUBSCRIBERS.md
  2. Study projectForView() function
  3. Understand how same event looks different in each view

AFTER DEEP UNDERSTANDING (1 hour milestone):
  1. Read AI_TASK_BOT.md full guide
  2. Plan custom projection for your domain
  3. Study builder chain patterns

PRODUCTION READINESS:
  1. Replace ai.mock with ai.openai/gemini/claude
  2. Add authentication (Entra ID OAuth)
  3. Enable database persistence
  4. Set up monitoring (Application Insights)
  5. Configure load balancing
  6. Enable HTTPS/WSS
"""

# =============================================================================
# REAL-WORLD SCENARIO: Bank Transaction
# =============================================================================

EXAMPLE = """
SCENARIO: Approve Transaction

1. SUBMIT TASK
   Type: Code Analysis
   Description: Analyze transaction processor for fraud risk
   Priority: High
   Helpers: Code Analyzer + AI Suggester

2. WORKFLOW CREATED
   ID: wf-txn-20240115-001
   Steps: 2 (code-analyzer, ai-suggester)

3. SUBSCRIBER RECEIVES (ALL SIMULTANEOUSLY):

   🔴 RAW (backend debugging):
   {
     "type": "chain.step",
     "executor": "code-analyzer",
     "result": { "fraud_score": 0.2, "flags": [...] }
   }

   🟢 CUSTOMER (mobile app):
   {
     "status": "reviewing",
     "message": "Analyzing transaction safety...",
     "eta": "14:24:05Z"
   }

   🟡 OPS (operations team):
   {
     "currentStep": "code-analyzer",
     "timeline": { "started": "14:23:46Z" },
     "priority": "high"
   }

   🔵 AUDIT (compliance):
   {
     "type": "chain.step",
     "timestamp": "2024-01-15T14:23:51Z",
     "actor": "bot-fraud-checker",
     "payload": { ... full event ... }
   }

4. DECISION MADE
   All 4 views agree: Safe to process
   Customer app shows: "✅ Approved"
   OPS dashboard shows: Timeline 5s
   Audit log has: Complete record

INSIGHT:
  - Same event
  - 4 different views
  - All rendered in parallel
  - Zero data duplication
  - Each role sees what they need
"""

# =============================================================================
# KEYBOARD SHORTCUTS
# =============================================================================

SHORTCUTS = """
WINDOWS/LINUX/MAC:
  F12            → Developer Tools
  Ctrl+Shift+B   → Open AI Task Bot (keyboard shortcut in UI)
  Tab            → Navigate between fields
  Enter          → Submit (when in form)
  Escape         → Close modal/stream

IN LIVE STREAM MODAL:
  Arrow Up/Down  → Scroll through events
  Ctrl+C         → Copy selected event JSON
"""

# =============================================================================
# PHONE HOME (Keyboard Shortcut)
# =============================================================================

# If you're on the main docs page and want quick access:

echo "💡 Tip: Use Ctrl+Shift+B to open AI Task Bot from any page"
echo "📖 Or open directly: http://localhost:8080/ai-task-bot.html"
