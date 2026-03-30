# Prompt And Intent Composition

This document explains how to turn a large prompt or workflow request into a deterministic, inspectable orchestration plan.

The goal is not "one giant prompt." The goal is:

```text
large request -> extracted variables -> smaller intents -> durable memory -> shaped outputs -> replayable workflow
```

## 1. Composition Model

A prompt run should be treated as a program with explicit inputs, intermediate memory, and outputs.

### Composition rule

Break a large request into:

1. stable input variables
2. config variables
3. run context variables
4. deterministic transformation steps
5. generation steps
6. reusable memory written by the orchestrator

### Three variable classes

| Variable class | Purpose | Example |
|---|---|---|
| Input variable | extracted from user request or highlighted text | `repoPath`, `targetAudience` |
| Config variable | execution policy or provider setting | `model=gpt-4o-mini`, `maxFiles=200` |
| Context variable | runtime-produced or attached state | `codebaseSummary`, `riskProfile`, `priorTasks` |

## 2. Core Abstractions

### Intent run request

```json
{
  "name": "codebase-task-decomposition",
  "input": "Read the whole codebase and derive implementation tasks.",
  "variables": {
    "repoPath": "/repos/runtime-grid",
    "targetAudience": "engineering"
  },
  "metadata": {
    "requestedBy": "builder-web",
    "priority": "high"
  },
  "references": [
    {
      "type": "filesystem",
      "name": "repoRoot",
      "reference": "/repos/runtime-grid"
    }
  ],
  "docs": [
    {
      "key": "brief",
      "content": "Prefer architecture, tests, and extension points."
    }
  ],
  "steps": []
}
```

### Step

```json
{
  "type": "transform.template",
  "template": "Summarize repository at {{repoPath}} for {{targetAudience}}",
  "outputKey": "summaryPrompt"
}
```

### Memory surfaces

| Surface | When to use |
|---|---|
| `variables` | intermediate raw outputs |
| `sharedDocs` | generated durable knowledge blocks |
| `references` | external handles reused later |
| `sessionRecords` | UI or machine-readable projected outputs |
| `context.output` | final primary result |

## 3. How To Break A Large Prompt Into Pieces

### Step 1: segment the request

Given:

> "Read a whole codebase, understand architecture, find risks, and create smaller implementation steps."

Split it into sub-problems:

1. load sources
2. summarize structure
3. extract modules
4. identify risks
5. derive task candidates
6. prioritize tasks
7. shape final output

### Step 2: extract explicit variables

Highlight words or spans and convert them into named variables.

Example source:

> Read the whole **runtime-grid repository** and create **ops-ready implementation tasks** for **high priority runtime issues**.

Extract:

```json
{
  "repoName": "runtime-grid repository",
  "targetAudience": "ops-ready",
  "taskMode": "implementation tasks",
  "priority": "high",
  "focusArea": "runtime issues"
}
```

### Step 3: separate config from content

Do not mix provider config into semantic prompt content.

Good:

```json
{
  "variables": {
    "focusArea": "runtime issues"
  },
  "metadata": {
    "model": "gpt-4o-mini",
    "maxFiles": 300
  }
}
```

Bad:

```text
Read the codebase using gpt-4o-mini with 300 files and think hard.
```

### Step 4: decide which steps are deterministic

Examples of deterministic steps:

- file reads
- DB reads
- regex extraction
- template rendering
- sorting and ranking
- output shaping

Examples of non-deterministic or provider-backed steps:

- AI generation
- external web search
- third-party API summarization

The best pattern is to surround generative steps with deterministic scaffolding.

## 4. Prompt Splitting Pattern

```mermaid
graph TD
    A["Large request"] --> B["Extract variables"]
    B --> C["Read deterministic sources"]
    C --> D["Create durable memory"]
    D --> E["Derive smaller prompts"]
    E --> F["Run targeted intents"]
    F --> G["Shape outputs"]
    G --> H["Write artifacts, docs, session records"]
```

### Recommended pipeline

1. Parse the request.
2. Extract variables.
3. Attach config and refs.
4. Build a deterministic source package.
5. Generate a coarse summary.
6. Turn the summary into a task graph.
7. Run narrow prompts or transforms per task.
8. Persist reusable memory.
9. Emit shaped outputs.

## 5. End-To-End Sequence Diagram

```mermaid
sequenceDiagram
    participant U as User
    participant API as API Gateway
    participant W as Orchestrator Worker
    participant MEM as Workflow Memory
    participant AI as Provider Step
    participant OBS as Observer

    U->>API: Submit "Read whole codebase"
    API->>API: Extract input/config variables
    API->>MEM: Create workflow + chain.run intent
    W->>MEM: Claim chain.run
    W->>MEM: Read files / refs / prior docs
    W->>MEM: Write codebase summary doc
    W->>AI: Generate module summary prompt
    AI-->>W: Module summary
    W->>MEM: Write smaller task docs + variables
    W->>AI: Generate focused task prompt for one module
    AI-->>W: Task output
    W->>MEM: Shape final output + session records
    OBS->>API: Subscribe or fetch observer snapshot
    API-->>OBS: Progress + final projections
```

## 6. Orchestrator-Managed Memory

Memory is not hidden chain-of-thought. It is durable workflow data created explicitly by steps.

### Memory classes

| Memory class | Example |
|---|---|
| source memory | file contents, DB query results, API payloads |
| derived memory | codebase summary, module map, task clusters |
| operational memory | status flags, retry markers, claims |
| subscriber memory | session records, table rows, status pills |

### Memory write example

```json
{
  "type": "context.merge",
  "target": "sharedDocs",
  "value": [
    {
      "key": "codebase-summary",
      "title": "Repository summary",
      "content": "API, worker, and builder are the main runtime components."
    }
  ],
  "outputKey": "summaryDoc"
}
```

### Why memory should be explicit

- later steps can reference it
- observers can inspect it
- replay can reconstruct it
- projectors can expose it

## 7. Concrete Example: Read A Whole Codebase

Target outcome:

```text
Read a whole codebase -> create memory -> derive smaller task steps -> fill each step using prior knowledge, input variables, config/context variables, attached intents, and templates
```

### Stage A: ingest the codebase

```json
[
  {
    "type": "file.read_text",
    "path": "{{repoPath}}/src/index.js",
    "baseDir": "workspace",
    "outputKey": "entryFile"
  },
  {
    "type": "api.call",
    "url": "http://localhost:3000/api/codebase/analyze",
    "method": "POST",
    "bodyType": "json",
    "body": {
      "projectId": "runtime-grid",
      "projectName": "Runtime Grid",
      "files": "{{attachedFiles}}"
    },
    "responseType": "json",
    "outputKey": "codebaseAnalysis"
  }
]
```

### Stage B: create memory from the whole codebase

```json
[
  {
    "type": "output.shape",
    "shape": {
      "projectId": "runtime-grid",
      "fileCount": "{{codebaseAnalysis.body.fileCount}}",
      "highLevelModules": "{{codebaseAnalysis.body.summary.modules}}"
    },
    "setAsOutput": false,
    "outputKey": "codebaseOverview"
  },
  {
    "type": "context.merge",
    "target": "sharedDocs",
    "value": [
      {
        "key": "codebase-overview",
        "title": "Codebase overview",
        "content": "{{codebaseOverview}}"
      }
    ],
    "outputKey": "overviewDoc"
  }
]
```

### Stage C: derive smaller tasks

```json
[
  {
    "type": "prompt.generate",
    "prompt": "Break this repository into 5 implementation tasks using {{codebaseOverview}} and {{priority}} priority.",
    "model": "demo",
    "outputKey": "taskDraft"
  },
  {
    "type": "session.record",
    "kind": "task-feed",
    "recordName": "draft-tasks",
    "sourceKey": "taskDraft",
    "outputKey": "taskFeed"
  }
]
```

### Stage D: populate each smaller step with prior memory

Per task, each focused prompt uses:

- prior generated knowledge in `sharedDocs`
- source variables like `repoPath`
- config variables like `priority`
- context variables like `codebaseOverview`
- attached intents or step outputs like `taskDraft`

Focused task prompt:

```text
Task: {{taskTitle}}
Repo: {{repoPath}}
Priority: {{priority}}
Known architecture: {{sharedDocs.codebase-overview}}
Return: implementation steps, dependencies, tests, and risk notes
```

## 8. Turning Highlighted Segments Into Variables

This is the fastest safe way to make large prompts reusable.

### Raw prompt

> Research the payment service, focus on retries, use a concise ops tone, and produce customer-safe status copy.

### Highlight extraction

| Highlighted segment | Variable |
|---|---|
| payment service | `serviceName` |
| retries | `focusArea` |
| concise ops tone | `tone` |
| customer-safe status copy | `outputMode` |

### Resulting template

```text
Research the {{serviceName}}, focus on {{focusArea}}, use a {{tone}}, and produce {{outputMode}}.
```

### Why this matters

The template becomes reusable across:

- services
- environments
- teams
- domains

without rewriting orchestration logic.

## 9. Inserting Intents Between Steps

Large requests should be decomposed into intent boundaries whenever you need:

- auditability
- retries
- alternate routing
- staged enrichment
- human review

### Example chain

```text
read.repo -> summarize.modules -> derive.tasks -> human.review.requested -> finalize.plan
```

Each of those can be:

- one builder step
- one intent
- one sub-workflow

### Example enrichment boundary

```json
{
  "idempotencyKey": "derive.tasks:runtime-grid:v1",
  "type": "chain.run",
  "payload_json": {
    "sourceDocKey": "codebase-overview",
    "stepGroup": "task-derivation"
  }
}
```

## 10. Deterministic Step Design

Every step should answer three questions:

1. What exact inputs does it read?
2. What exact output key does it write?
3. Can the step be replayed from stored state?

### Good deterministic step

```json
{
  "type": "transform.regex",
  "sourceKey": "entryFile",
  "pattern": "TODO:\\s*(.+)",
  "flags": "g",
  "extract": true,
  "outputKey": "todoMatches"
}
```

### Weak step

```json
{
  "type": "custom",
  "script": "do something smart"
}
```

Prefer typed blocks over opaque logic whenever possible.

## 11. Prompt Composition With Workflow Blocks

The current builder block vocabulary is enough to model most prompt decomposition flows.

### Useful blocks for prompt splitting

| Block | Role |
|---|---|
| `file.read_text` | read source files or prompt fragments |
| `db.read` | load deterministic state |
| `web.search` | attach research material |
| `transform.template` | build smaller prompts |
| `transform.regex` | extract names, tickets, TODOs, entities |
| `transform.concat` | join prompt fragments |
| `prompt.generate` | local or demo prompt step |
| `prompt.provider` | real provider-backed generation |
| `context.merge` | persist reusable docs or metadata |
| `output.shape` | stabilize outputs for later steps |
| `session.record` | expose live UI/task feed |

## 12. Prompt-Splitting Example In Full

```mermaid
graph TD
    A["Whole prompt: read whole codebase"] --> B["Extract repoPath, priority, focusArea"]
    B --> C["Analyze codebase"]
    C --> D["Write codebase summary doc"]
    D --> E["Generate module tasks"]
    E --> F["Split into task records"]
    F --> G["Run one focused prompt per task"]
    G --> H["Shape final task plan"]
    H --> I["Write artifacts + session records"]
```

### Example final shaped output

```json
{
  "headline": "Runtime Grid implementation plan",
  "summary": "5 prioritized tasks derived from codebase analysis",
  "tasks": [
    {
      "id": "task-1",
      "title": "Harden projection writers",
      "dependsOn": [],
      "tests": ["smoke projection replay", "observer security projection"],
      "sourceMemoryKeys": ["codebase-overview", "taskDraft"]
    }
  ]
}
```

## 13. Replay And Rebuild Of Prompt Workflows

Prompt decomposition should be replayable the same way any other workflow is replayable.

### Rebuild example

```pseudo
workflow = loadWorkflow(workflowId)
timeline = workflow.context.timeline
docs = workflow.context.sharedDocs
taskFeed = workflow.context.sessionRecords

for entry in timeline:
  print(entry.type, entry.contextUsed, entry.outputKey)

reconstructedPromptState = {
  "docs": docs,
  "taskFeed": taskFeed,
  "output": workflow.context.output
}
```

### What replay gives you

- explainability for generated outputs
- step-level debugging
- deterministic rebuild of prompt memory
- easy extension with new steps

## 14. Extension Example: Add A `repo.partition` Step

Use case:

- split a large repository into partitions before generating tasks

### Step contract

```json
{
  "type": "repo.partition",
  "sourceKey": "codebaseAnalysis",
  "groupBy": "directory",
  "maxFilesPerPartition": 50,
  "outputKey": "repoPartitions"
}
```

### Handler sketch

```pseudo
if step.type == "repo.partition":
  files = context.variables.codebaseAnalysis.files
  partitions = partitionFiles(files, step.groupBy, step.maxFilesPerPartition)
  context.variables.repoPartitions = partitions
  timeline.append({
    type: "repo.partition",
    contextUsed: ["variables.codebaseAnalysis"],
    outputKey: "repoPartitions"
  })
```

### Why this extension fits cleanly

- typed input
- typed output
- deterministic partition logic
- reusable by later prompt steps

## 15. Engineering Rules For Prompt / Intent Composition

1. Extract reusable variables before generating text.
2. Keep provider configuration outside semantic content.
3. Prefer deterministic transforms before AI generation.
4. Persist every intermediate result worth reusing.
5. Use `output.shape` before exposing data to other intents or subscribers.
6. Split long workflows at audit or retry boundaries.
7. Store generated knowledge in explicit memory surfaces.
8. Make each step small enough to understand and replay.

## 16. Related Files

- [`packages/core/src/builder.js`](../packages/core/src/builder.js)
- [`packages/core/src/runtime.js`](../packages/core/src/runtime.js)
- [`apps/workflow-builder-web/public/index.html`](../apps/workflow-builder-web/public/index.html)
- [`docs/WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md`](./WORKFLOW_TEMPLATES_AND_OBSERVER_GUIDE.md)
- [`docs/ORCHESTRATION_ARCHITECTURE.md`](./ORCHESTRATION_ARCHITECTURE.md)
