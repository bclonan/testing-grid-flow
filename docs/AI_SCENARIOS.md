# AI Scenario & Context Learning System

## Overview

The system now supports storing, learning from, and recalling AI scenarios and code analysis workflows using the same intent-based architecture. This enables:

- **Scenario Storage** - Store AI assistant instructions, expertise profiles, and learning data by unique key
- **Context Recall** - Query stored scenarios by ID/key to enrich workflow decisions
- **Code Analysis** - Create analysis workflows for code inspection, security, and quality checks
- **GitHub Integration** - Ingest repository metadata and make it available for context-aware responses
- **Intent Orchestration** - All operations flow through the same intent-based system

## Architecture

### Workflow Types

```javascript
WORKFLOW_TYPES = {
  CODE_ANALYSIS: 'code_analysis',     // Code inspection workflows
  AI_ASSISTANT: 'ai_assistant',       // Scenario + instruction storage
  GITHUB_REPO: 'github_repo',         // GitHub metadata storage
  SCENARIO_QUERY: 'scenario_query'    // Context retrieval workflows
}
```

### Intent Types

```javascript
INTENT_TYPES = {
  SCENARIO_STORE: 'scenario.store',    // Store scenario data
  SCENARIO_LEARN: 'scenario.learn',    // Add learnings to scenario
  SCENARIO_QUERY: 'scenario.query',    // Retrieve scenario context
  CODE_ANALYZE: 'code.analyze',        // Analyze code
  GITHUB_INGEST: 'github.ingest',     // Ingest GitHub repo
  ASSISTANT_RESPOND: 'assistant.respond'  // Generate response using scenario
}
```

## API Endpoints

### 1. Store AI Scenario

**Endpoint:** `POST /api/scenarios/store`

Store instructions, expertise, and context for an AI assistant scenario.

**Request:**
```bash
curl -X POST http://localhost:3000/api/scenarios/store \
  -H "Content-Type: application/json" \
  -d '{
    "scenarioKey": "code-reviewer-assistant",
    "type": "ai_assistant",
    "context": {
      "expertise": ["JavaScript", "TypeScript", "SQL"],
      "role": "Code Review AI"
    },
    "instructions": "Review code for security, performance, best practices..."
  }'
```

**Response:**
```json
{
  "workflowId": "f47896a7-61ac-4e12-8dd5-e1fb62b87519",
  "headId": "a1642af0-6792-4603-885a-237944e170f7",
  "scenarioKey": "code-reviewer-assistant"
}
```

---

### 2. Query Scenario by Key

**Endpoint:** `GET /api/scenarios/:scenarioKey`

Retrieve stored scenario with full context and instructions.

**Request:**
```bash
curl http://localhost:3000/api/scenarios/code-reviewer-assistant
```

**Response:**
```json
{
  "id": "f47896a7-61ac-4e12-8dd5-e1fb62b87519",
  "type": "ai_assistant",
  "status": "completed",
  "context_json": {
    "scenarioKey": "code-reviewer-assistant",
    "type": "ai_assistant",
    "context": {
      "expertise": ["JavaScript", "TypeScript", "SQL"],
      "role": "Code Review AI"
    },
    "instructions": "Review code for security...",
    "learnings": [],
    "createdAt": "2026-03-28T22:30:00.000Z"
  }
}
```

---

### 3. Create Code Analysis Workflow

**Endpoint:** `POST /api/code-analysis/create`

Create a workflow to analyze code files for quality, security, and performance.

**Request:**
```bash
curl -X POST http://localhost:3000/api/code-analysis/create \
  -H "Content-Type: application/json" \
  -d '{
    "filePath": "src/handler.js",
    "code": "function process(data) { return data.map(x => x * 2); }",
    "codeId": "handler-v1"
  }'
```

**Response:**
```json
{
  "workflowId": "e0584b68-ea03-4cba-9c3a-e79dd16cf2c1",
  "headId": "a1642af0-6792-4603-885a-237944e170f7",
  "codeId": "handler-v1"
}
```

**Analysis Output (Stored in Context):**
```json
{
  "codeId": "handler-v1",
  "filePath": "src/handler.js",
  "analysis": {
    "functions": [
      { "name": "process", "lines": 1, "params": ["data"] }
    ],
    "complexity": "O(n)",
    "issues": [],
    "suggestions": [
      "Add input validation",
      "Consider type hints"
    ]
  }
}
```

---

### 4. Ingest GitHub Repository

**Endpoint:** `POST /api/github-repo/ingest`

Store GitHub repository metadata and make it available for context-aware responses.

**Request:**
```bash
curl -X POST http://localhost:3000/api/github-repo/ingest \
  -H "Content-Type: application/json" \
  -d '{
    "repoId": "my-app-core",
    "owner": "myorg",
    "repo": "my-app-core",
    "url": "https://github.com/myorg/my-app-core",
    "topics": ["api", "backend", "typescript"],
    "description": "Core API service for my application"
  }'
```

**Response:**
```json
{
  "workflowId": "32bec49d-d3e3-4f04-bb6f-7ee3335eb4d4",
  "headId": "237944e170f7-a1642af0-6792-4603-885a",
  "repoId": "my-app-core"
}
```

---

## Usage Patterns

### Pattern 1: Code Review with Scenario Context

```javascript
// 1. Store code reviewer scenario
const reviewerScenario = await fetch('/api/scenarios/store', {
  method: 'POST',
  body: JSON.stringify({
    scenarioKey: 'prod-reviewer',
    type: 'ai_assistant',
    context: { experience: 'Senior Engineer', focus: 'Security' },
    instructions: 'Review production code...'
  })
});

// 2. When analyzing code, retrieve scenario context
const scenario = await fetch('/api/scenarios/prod-reviewer');
const context = scenario.context_json;

// 3. Use context in analysis workflow
const analysis = await fetch('/api/code-analysis/create', {
  method: 'POST',
  body: JSON.stringify({
    filePath: 'src/auth.js',
    code: sourceCode,
    analysisProfile: context.instructions
  })
});
```

### Pattern 2: Repository Learning System

```javascript
// 1. Ingest repository
const repo = await fetch('/api/github-repo/ingest', {
  method: 'POST',
  body: JSON.stringify({
    repoId: 'gridtwo-core',
    owner: 'gridtwo',
    repo: 'runtime-grid-core',
    topics: ['workflow', 'event-sourcing'],
    description: '...'
  })
});

// 2. Query repo context
const repoData = await fetch('/api/workflows/' + repo.workflowId);

// 3. Use in workflows - topics inform architecture recommendations
const recommendation = generateArchitectureGuide(repoData.context_json.topics);
```

### Pattern 3: Context-Aware Assistance

```javascript
// Create workflow that uses multiple scenario contexts
const workflow = await fetch('/api/builder/run', {
  method: 'POST',
  body: JSON.stringify({
    name: 'code-review-assist',
    input: userCode,
    steps: [
      // Step 1: Fetch reviewer scenario by key
      {
        type: 'scenario.query',
        scenarioKey: 'code-reviewer-assistant',
        outputKey: 'reviewerContext'
      },
      // Step 2: Query related repos for context
      {
        type: 'scenario.query',
        scenarioKey: 'runtime-grid-core',
        outputKey: 'relatedRepo'
      },
      // Step 3: Analyze code with context
      {
        type: 'code.analyze',
        code: 'input',
        context: 'reviewerContext.instructions',
        outputKey: 'analysis'
      },
      // Step 4: Generate report
      {
        type: 'transform.template',
        template: 'Review by {{reviewerContext.role}}: {{analysis.suggestions}}',
        outputKey: 'report'
      }
    ]
  })
});
```

## Data Models

### Scenario Workflow Context

```javascript
{
  scenarioKey: "unique-identifier",      // Unique key for retrieval
  type: "ai_assistant|github_repo",      // Scenario type
  context: { /* domain-specific data */ },
  instructions: "String with detailed instructions",
  learnings: [                            // Accumulated learning
    { insight: "...", addedAt: "...", confidence: 0.95 }
  ],
  createdAt: "ISO timestamp",
  updatedAt: "ISO timestamp"
}
```

### Code Analysis Workflow Context

```javascript
{
  codeId: "unique-code-identifier",
  filePath: "src/module.js",
  code: "actual source code",
  analysis: {
    functions: [{ name, lines, params, returns }],
    complexity: "O(n)",
    issues: ["issue1", "issue2"],
    suggestions: ["suggestion1"]
  },
  status: "analyzing|completed"
}
```

### GitHub Repository Workflow Context

```javascript
{
  repoId: "unique-repo-id",
  owner: "organization",
  repo: "repository-name",
  url: "https://github.com/...",
  topics: ["tag1", "tag2"],
  description: "Repository description",
  files: [{ path: "...", size: 123, type: "code|doc" }],
  learnings: [],
  ingestedAt: "ISO timestamp"
}
```

## Query Language Integration

### In Builder Workflows

```javascript
// Reference scenario in transform steps
{
  type: 'transform.template',
  template: 'Expert: {{scenario.code-reviewer.context.role}}',
  outputKey: 'expertInfo'
}

// Use conditional logic based on scenario
{
  type: 'transform.conditional',
  condition: 'scenario("code-reviewer-assistant").context.expertise.includes(languageFound)',
  ifTrue: 'Run full review',
  ifFalse: 'Run basic checks'
}
```

## Event Stream Messages

When scenarios are created/updated, these events are emitted:

```javascript
{
  type: 'scenario.stored',
  payload: {
    scenarioKey: 'code-reviewer-assistant',
    type: 'ai_assistant'
  }
}

{
  type: 'github.ingested',
  payload: {
    repoId: 'runtime-grid-core',
    owner: 'gridtwo',
    repo: 'runtime-grid-core'
  }
}

{
  type: 'code.analyzed',
  payload: {
    codeId: 'handler-v1',
    complexity: 'O(n)',
    issuesFound: 2
  }
}
```

## Best Practices

1. **Use Unique Keys** - scenarioKey should be descriptive and globally unique
2. **Store Context, Not Secrets** - Never store credentials in scenario context
3. **Leverage Learnings** - Accumulate insights in learnings array for model training
4. **Version Scenarios** - Use artifact versioning for scenario history
5. **Index by Topic** - Use topics/tags in GitHub repos for discovery
6. **Batch Operations** - Create multiple scenarios in a single request when possible

## Example: Full Workflow

```javascript
// 1. Create and store implementation guide
await fetch('/api/scenarios/store', {
  method: 'POST',
  body: JSON.stringify({
    scenarioKey: 'express-patterns',
    type: 'ai_assistant',
    context: { framework: 'Express.js', patterns: ['middleware', 'routing'] },
    instructions: 'Guide developers on Express best practices...'
  })
});

// 2. Ingest framework repository
await fetch('/api/github-repo/ingest', {
  method: 'POST',
  body: JSON.stringify({
    repoId: 'expressjs-core',
    owner: 'expressjs',
    repo: 'express',
    topics: ['web-framework', 'nodejs'],
    description: 'Fast, unopinionated web framework for Node.js'
  })
});

// 3. Create multi-step workflow using scenarios
await fetch('/api/builder/run', {
  method: 'POST',
  body: JSON.stringify({
    name: 'learn-express',
    input: 'Create a REST API',
    steps: [
      { type: 'scenario.query', scenarioKey: 'express-patterns', outputKey: 'guide' },
      { type: 'scenario.query', scenarioKey: 'expressjs-core', outputKey: 'framework' },
      { type: 'transform.template', template: 'Learning: {{guide.instructions}} + {{framework.description}}' }
    ]
  })
});
```

## Seeding

Run the seeding script to populate scenarios:

```bash
node scripts/seed-scenarios-api.js
```

This creates 8 pre-built scenarios:
- Code reviewer assistant
- Implementation guide
- Database schema guide
- REST API design guide
- Workflow builder templates reference
- 3 GitHub repo integrations (runtime-grid projects)
