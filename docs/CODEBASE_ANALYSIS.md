# Codebase Analysis - Full Directory Support with ID-to-ID Linking

## Overview

The system now supports analyzing complete codebases and directories, not just single files. Each codebase is stored with a unique `projectId`, and individual files within that codebase are queryable by `fileId`, following the `projectId/fileId` pattern for true hierarchical linking.

## API Endpoints

### 1. Analyze Codebase (Create)
**POST** `/api/codebase/analyze`

Analyze a complete codebase directory and store metadata for all files.

**Request Body:**
```json
{
  "projectId": "express-api-demo",
  "projectName": "Express API Demo",
  "metadata": {
    "framework": "Express.js",
    "language": "JavaScript",
    "version": "1.0"
  },
  "files": [
    {
      "path": "src/index.js",
      "content": "const express = require('express');\nconst app = express();\napp.listen(3000);"
    },
    {
      "path": "src/routes.js",
      "content": "function setupRoutes(app) { /* ... */ }"
    }
  ]
}
```

**Response:**
```json
{
  "workflowId": "UUID",
  "headId": "UUID",
  "projectId": "express-api-demo",
  "fileCount": 2
}
```

### 2. Query Codebase by ProjectId
**GET** `/api/codebase/{projectId}`

Retrieve full codebase analysis including all files and metadata.

**Example:** `GET /api/codebase/express-api-demo`

**Response:**
```json
{
  "context_json": {
    "projectId": "express-api-demo",
    "projectName": "Express API Demo",
    "fileCount": 3,
    "totalSize": 405,
    "files": [
      {
        "fileId": "file-0",
        "path": "src/index.js",
        "language": "JavaScript",
        "size": 101,
        "linesOfCode": 4,
        "complexity": 2,
        "functions": [
          { "name": "express" },
          { "name": "app" }
        ],
        "imports": ["express"],
        "isText": true
      }
    ],
    "summary": {
      "totalFunctions": 6,
      "averageComplexity": 3.67,
      "languages": ["JavaScript"]
    },
    "metadata": {
      "framework": "Express.js",
      "language": "JavaScript"
    },
    "analyzedAt": "2026-03-29T00:59:57.721Z"
  }
}
```

### 3. Query Specific File by ProjectId/FileId (ID-to-ID Pattern)
**GET** `/api/codebase/{projectId}/{fileId}`

Retrieve analysis for a specific file within a codebase.

**Example:** `GET /api/codebase/express-api-demo/file-0`

**Response:**
```json
{
  "projectId": "express-api-demo",
  "fileId": "file-0",
  "path": "src/index.js",
  "language": "JavaScript",
  "size": 101,
  "linesOfCode": 4,
  "complexity": 2,
  "functions": [
    { "name": "express" },
    { "name": "app" }
  ],
  "imports": ["express"],
  "isText": true
}
```

## Auto-Extracted Metadata

The system automatically extracts and analyzes:

### Per-File Metadata
- **path**: File path within the codebase
- **language**: Detected programming language
- **size**: File size in bytes
- **linesOfCode**: Line count
- **complexity**: Estimated cyclomatic complexity (0-20 scale)
- **functions**: Extracted function/method names
- **imports**: Detected module/package imports
- **isText**: Whether file is text-based

### Codebase-Level Summary
- **totalFunctions**: Sum of all extracted functions
- **averageComplexity**: Mean complexity across all files
- **languages**: Unique programming languages detected
- **totalSize**: Combined size of all files

## Supported Languages

The system can analyze files from:
- **JavaScript/TypeScript**: .js, .ts, .jsx, .tsx
- **Python**: .py
- **SQL**: .sql
- **Java**: .java
- **C#**: .cs
- **Go**: .go
- **Ruby**: .rb
- **PHP**: .php
- **Markdown**: .md
- **JSON**: .json

## Data Storage Pattern

Codebase analysis uses the same workflow architecture:

```
workflows (type: CODEBASE_ANALYSIS)
├── context_json: Complete codebase metadata
├── artifacts:
│   ├── codebase.metadata (version 1): Summary statistics
│   ├── codebase.structure (version 1): File index with paths
│   ├── codebase.file.0 (version 1): First file analysis
│   ├── codebase.file.1 (version 1): Second file analysis
│   └── codebase.file.N (version 1): Nth file analysis
└── events: CODEBASE_ANALYZED event
```

## Workflow Integration

Codebase analysis creates a workflow of type `CODEBASE_ANALYSIS`:

```javascript
// New workflow type available
WORKFLOW_TYPES.CODEBASE_ANALYSIS

// New intent type
INTENT_TYPES.CODEBASE_INGEST

// New event type triggered
EVENT_TYPES.CODEBASE_ANALYZED
```

## ID-to-ID Linking Pattern

The system maintains hierarchical linking:

**Level 1: Project/Codebase**
- Query: `/api/codebase/{projectId}`
- Returns: Full codebase structure and all files

**Level 2: File within Project**
- Query: `/api/codebase/{projectId}/{fileId}`
- Returns: Specific file analysis and metadata

**Example Usage Chain:**
```bash
# 1. Discover projects
curl http://localhost:3000/api/codebase/my-project

# 2. Get specific file analysis
curl http://localhost:3000/api/codebase/my-project/file-0

# 3. Use in workflow
POST /api/builder/run
{
  "steps": [
    {
      "type": "db.read",
      "query": "SELECT * FROM codebases WHERE projectId = 'my-project'"
    },
    {
      "type": "transform.conditional",
      "sourceKey": "file_count",
      "condition": "$1 > 5",
      "trueOutputKey": "large_project"
    }
  ]
}
```

## Pre-Seeded Codebases

The system comes pre-loaded with 3 example codebases:

### 1. express-api-demo
- **Path**: `/api/codebase/express-api-demo`
- **Files**: 3 (Express.js API scaffold)
- **Languages**: JavaScript

### 2. pg-utils-lib
- **Path**: `/api/codebase/pg-utils-lib`
- **Files**: 3 (PostgreSQL utilities library)
- **Languages**: JavaScript

### 3. workflow-builder-sdk
- **Path**: `/api/codebase/workflow-builder-sdk`
- **Files**: 4 (Workflow builder SDK)
- **Languages**: JavaScript

## Complexity Estimation

Complexity is estimated using a combination of:
- Count of conditionals (if/else/switch/case)
- Count of loops (for/while/map/filter)
- Nesting depth (brace/paren stack depth)
- Maximum value: 20 (capped to keep metric meaningful)

```javascript
// Example: complexity = 2
const express = require('express');
const app = express();
app.listen(3000);

// Example: complexity = 12
if (condition) {
  for (let i = 0; i < items.length; i++) {
    if (items[i].check) {
      while (items[i].process()) {
        switch(items[i].type) {
          case 'A': break;
          case 'B': break;
        }
      }
    }
  }
}
```

## Context Carrying in Workflows

Codebase analysis integrates with the workflow builder to enable context carrying:

```javascript
POST /api/builder/run
{
  "name": "analyze-and-report",
  "input": "express-api-demo",
  "steps": [
    {
      "type": "db.read",
      "query": "SELECT * FROM codebase_cache WHERE projectId = $1",
      "outputKey": "cached_data"
    },
    {
      "type": "transform.conditional",
      "sourceKey": "cached_data",
      "condition": "$1.length > 0",
      "trueValue": "Using cache",
      "falseValue": "Fetching fresh analysis",
      "outputKey": "cache_status"
    },
    {
      "type": "file.write",
      "content": "Project: $1\nFiles: $2\nStatus: $3",
      "variables": ["input", "file_count", "cache_status"],
      "filename": "report.txt"
    }
  ]
}
```

## Limitations & Considerations

1. **Large Codebases**: Currently analyzes up to 1000 files per submission
2. **Content Size**: Individual file content limited to 1MB
3. **Language Detection**: Based on file extension only (no heuristics)
4. **Function Extraction**: Basic regex-based, not full AST parsing
5. **Private/Sensitive Code**: No encryption - store only demo/shareable codebases

## Future Enhancements

- [ ] Full AST parsing for accurate function/class detection
- [ ] Dependency graph visualization
- [ ] Code quality metrics (SLOC, cyclomatic complexity via tool)
- [ ] Diff tracking between codebase versions
- [ ] Integration with GitHub/GitLab for live repository analysis
- [ ] ML-based code classification and tagging
