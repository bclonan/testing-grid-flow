# Complete Feature Integration Guide

A reference for using all Runtime Grid features together in real-world scenarios.

## Feature Overview

| Feature | Purpose | Key Capability |
|---------|---------|-----------------|
| **Builder Chains** | Multi-step workflows | Context-carrying transforms (db.read, math, conditional, regex) |
| **AI Scenarios** | Context storage | Query by unique key with full instruction/expertise recall |
| **Codebase Analysis** | Code insights | Analyze full directories with ID-to-ID hierarchical linking |
| **Channel Demo** | Real-time sync | Multi-subscriber projections with SSE |
| **Grid Encoding** | Compression | Reversible text→tokens→compressed encoding |
| **Benchmarks** | Performance testing | Transaction throughput measurement |

## Integration Patterns

### Pattern 1: Scenario-Driven Workflow

**Goal:** Use stored AI scenario to guide workflow decisions

**Flow:**
1. Retrieve AI scenario by key: `GET /api/scenarios/code-reviewer-assistant`
2. Use scenario instructions in builder chain
3. Route decisions based on scenario expertise level
4. Store results back as workflow artifacts

**Implementation:**
```javascript
// Step 1: Retrieve scenario
const scenario = await fetch('/api/scenarios/code-reviewer-assistant')
  .then(r => r.json());

// Step 2: Build chain using scenario context
const chain = {
  name: 'review-with-scenario',
  steps: [
    {
      type: 'db.read',
      query: 'SELECT code, author FROM submissions ORDER BY created DESC LIMIT 1',
      outputKey: 'code'
    },
    {
      type: 'transform.conditional',
      // Use scenario to decide severity level
      condition: `code.lines_of_code > (${scenario.context.complexityThreshold || 500})`,
      ifTrue: 'REVIEW_REQUIRED',
      ifFalse: 'AUTO_APPROVE',
      outputKey: 'decision'
    },
    {
      type: 'file.write_text',
      sourceKey: 'decision',
      fileName: 'review-decision.txt'
    }
  ]
};

// Step 3: Execute chain
POST /api/builder/run
Body: chain
```

---

### Pattern 2: Full Codebase Analysis Workflow

**Goal:** Analyze entire codebase, then route by complexity

**Flow:**
1. Analyze full codebase: `POST /api/codebase/analyze`
2. Query codebase summary: `GET /api/codebase/{projectId}`
3. Use metadata in conditional builder steps
4. Drill down to specific files: `GET /api/codebase/{projectId}/{fileId}`

**Implementation:**
```bash
# Step 1: Analyze codebase
curl -X POST http://localhost:3000/api/codebase/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "projectId": "my-service",
    "projectName": "My Service",
    "metadata": { "framework": "Express.js", "language": "JavaScript" },
    "files": [
      { "path": "src/index.js", "content": "..." },
      { "path": "src/db.js", "content": "..." },
      { "path": "src/routes.js", "content": "..." }
    ]
  }'
# Returns: { workflowId, projectId, fileCount: 3 }

# Step 2: Query codebase
curl http://localhost:3000/api/codebase/my-service | jq .context_json
# Response includes: projectName, fileCount, totalSize, summary.averageComplexity

# Step 3: Build decision workflow
POST /api/builder/run
{
  "name": "codebase-assessment",
  "input": "my-service",
  "steps": [
    {
      "type": "db.read",
      "query": "SELECT context_json->>'projectId' as id, context_json->>'fileCount' as files FROM workflows WHERE type='codebase_analysis' AND context_json->>'projectId'=$1",
      "outputKey": "codebaseStats"
    },
    {
      "type": "transform.conditional",
      "condition": "codebaseStats.files > 20 && codebaseStats.averageComplexity > 10",
      "ifTrue": "REFACTOR_RECOMMENDED",
      "ifFalse": "NORMAL",
      "outputKey": "assessment"
    },
    {
      "type": "file.write_text",
      "sourceKey": "assessment",
      "fileName": "codebase-assessment.txt"
    }
  ]
}

# Step 4: Drill down to specific file
curl http://localhost:3000/api/codebase/my-service/file-0
# Response: { fileId, path, language, size, complexity, functions[], imports[] }
```

---

### Pattern 3: Context-Rich Code Review

**Goal:** Review code using scenario expertise + codebase analysis

**Flow:**
1. Store code-reviewer scenario
2. Analyze codebase
3. For each file, use scenario + file analysis to generate review
4. Accumulate learnings in scenario

**Implementation:**
```javascript
const codeReviewWorkflow = {
  name: 'intelligent-code-review',
  steps: [
    // Retrieve reviewer expertise
    {
      type: 'db.read',
      query: `SELECT context_json as reviewer FROM workflows 
               WHERE context_json->>'scenarioKey' = 'code-reviewer-assistant'`,
      outputKey: 'reviewer'
    },
    // Get code to review
    {
      type: 'db.read',
      query: `SELECT path, language, complexity FROM codebase WHERE projectId=$1 AND fileId=$2`,
      outputKey: 'codeFile'
    },
    // Decide review depth based on complexity
    {
      type: 'transform.conditional',
      condition: 'codeFile.complexity > reviewer.expertiseLevel * 2',
      ifTrue: 'DEEP_REVIEW - high complexity detected',
      ifFalse: 'STANDARD_REVIEW - within expertise range',
      outputKey: 'reviewDepth'
    },
    // Generate review report
    {
      type: 'transform.template',
      template: `File: {{codeFile.path}}
Language: {{codeFile.language}}
Complexity: {{codeFile.complexity}}/20
Reviewer Expertise: {{reviewer.role}}
Review Type: {{reviewDepth}}
Expertise: {{reviewer.expertise}}`,
      outputKey: 'reviewReport'
    },
    // Save review
    {
      type: 'file.write_text',
      sourceKey: 'reviewReport',
      fileName: 'code-review.md'
    }
  ]
};
```

---

### Pattern 4: Multi-Step Data Pipeline

**Goal:** Query, transform, analyze, and report in one chain

**Flow:**
1. Read data from database
2. Apply math transformations
3. Analyze with regex extraction
4. Generate report
5. Write to file

**Implementation:**
```javascript
POST /api/builder/run
{
  "name": "data-pipeline",
  "input": "Q1",
  "steps": [
    {
      "type": "db.read",
      "query": "SELECT amount, created_at FROM transactions WHERE quarter=$1",
      "outputKey": "transactions"
    },
    {
      "type": "transform.math",
      "expression": "transactions.length > 0 ? transactions.reduce((sum,t) => sum + t.amount, 0) / transactions.length : 0",
      "outputKey": "avgAmount"
    },
    {
      "type": "transform.math",
      "expression": "avgAmount * 1.1",
      "outputKey": "projectedAvg"
    },
    {
      "type": "transform.regex",
      "pattern": "\\d{4}-\\d{2}-\\d{2}",
      "extract": true,
      "sourceKey": "transactions[0].created_at",
      "outputKey": "dates"
    },
    {
      "type": "transform.template",
      "template": `Q1 Summary
Transactions: {{transactions.length}}
Average Amount: ${{avgAmount}}
Projected (10% growth): ${{projectedAvg}}
First Transaction Date: {{dates[0]}}`,
      "outputKey": "report"
    },
    {
      "type": "file.write_text",
      "sourceKey": "report",
      "fileName": "q1-summary.txt"
    }
  ]
}
```

---

### Pattern 5: Scenario Learning from Analysis

**Goal:** Run code analysis, then update scenario with learnings

**Flow:**
1. Analyze codebase files
2. Extract insights (functions, complexity, patterns)
3. Store learnings in AI scenario
4. Future analyses reference updated scenario

**Implementation:**
```javascript
// After analyzing codebase
const codebaseAnalysis = await fetch('/api/codebase/my-project').then(r => r.json());

// Update scenario with learnings
POST /api/scenarios/store
{
  "scenarioKey": "code-reviewer-assistant",
  "type": "ai_assistant",
  "context": {
    "expertise": ["JavaScript", "Node.js"],
    "role": "Code Review AI",
    "learnings": {
      "avgComplexity": 3.67,
      "commonPatterns": ["async/await", "arrow functions"],
      "projectsReviewed": 15
    }
  },
  "instructions": "Review code considering: 1. Complexity trends 2. Project patterns 3. Best practices for language"
}
```

---

### Pattern 6: Real-Time Multi-Subscriber Channel

**Goal:** Multiple stakeholders see same workflow with different views

**Flow:**
1. Create workflow (e.g., code review)
2. Subscribe with different views (raw, customer, ops, audit)
3. Each subscriber sees appropriate data
4. All updates propagate through channel

**Implementation:**
```bash
# Start workflow
POST /api/transactions
=> { workflowId: "abc123" }

# Subscriber 1: Raw everything
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=abc123&view=raw"

# Subscriber 2: Customer perspective
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=abc123&view=customer"

# Subscriber 3: Bank operations
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=abc123&view=ops"

# Subscriber 4: Audit/compliance
curl "http://localhost:3000/api/events/stream?subscriptionType=workflow_view&workflowId=abc123&view=audit"
```

---

## Common Workflows

### Code Quality Gate

```
Codebase → Analyze → Query Summary → Conditional (complexity > threshold) → Route (refactor/approve)
```

### Smart Data Processing

```
Input → DB Query → Math Transform → Conditional → Template → File Write
```

### AI-Guided Review

```
Scenario (retrieve) → Code (analyze) → Compare (using scenario) → Decision → Report
```

### Multi-Level Monitoring

```
Workflow Created → Raw Subscribe → Filter (event_type) → Customer Subscribe → Ops Subscribe → Audit Subscribe
```

---

## Testing Complete Integration

Run all features end-to-end:

```bash
# Terminal 1: Start system
cd infra && docker compose up -d && sleep 10

# Terminal 2: Run full test suite
node scripts/api-smoke-test.js

# Expected output: All 20 tests passing
```

### Test Coverage

- Tests 1-7: Core infrastructure validation
- Tests 8-13: Builder transform chains
- Tests 14-17: AI scenarios and code analysis
- Tests 18-20: Codebase analysis with ID-to-ID linking

---

## Performance Characteristics

| Operation | Typical Time | Notes |
|-----------|--------------|-------|
| Store Scenario | <50ms | UPSERT workflow |
| Query Scenario | <10ms | Direct lookup by key |
| Analyze Codebase (10 files) | <100ms | Metadata extraction |
| Query Codebase | <20ms | JSONB lookup |
| Builder Chain (3 steps) | <200ms | DB reads + transforms |
| Benchmark (100 transactions) | ~5-10s | Load test |
| SSE Subscribe | Immediate | Real-time streaming |

---

## Error Handling

All features propagate errors through context:

```javascript
// If step fails, error available to next steps
{
  "type": "transform.math",
  "expression": "invalidVariable + 5",
  "outputKey": "result"
}
// Result: { error: "Math error: invalidVariable is not defined" }

// Next step can handle:
{
  "type": "transform.conditional",
  "condition": "result.error !== undefined",
  "ifTrue": "Processing failed",
  "ifFalse": "Processing succeeded"
}
```

---

## Best Practices

1. **Name your outputs** - Use descriptive `outputKey` values for clarity
2. **Query strategically** - Use `db.read` early to avoid repeated queries
3. **Store scenarios once** - Create and update rarely, query frequently
4. **Analyze codebases completely** - Include all files for context
5. **Monitor subscriptions** - SSE connections should be actively consumed
6. **Test workflows locally** - Run `api-smoke-test.js` before deployment

---

## Next Steps

- Explore [Builder Transforms](BUILDER_TRANSFORMS.md) for advanced chains
- Learn [AI Scenarios](AI_SCENARIOS.md) for context storage
- Understand [Codebase Analysis](CODEBASE_ANALYSIS.md) for code insights
- Review [Architecture Decisions](architecture/decisions/) for design rationale
