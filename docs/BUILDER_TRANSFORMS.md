# Builder Chain Transforms & Advanced Features

## Overview

The workflow builder now supports advanced data transformation, database operations, and multi-step context carrying across chain steps. This enables complex, configurable workflows that process ideas through multiple transformations while maintaining state.

## The easiest mental model

Every workflow starts with:

- `input`
- workflow `variables`
- workflow `metadata`
- workflow `references`
- workflow `sharedDocs`

Then every step can add a new named value with `outputKey`.

That means later steps can read:

- the original input
- any variable you defined up front
- any previous step output

## Reference syntax

Templates and string-like builder fields now support both forms:

```text
{input}
{{input}}
```

The same applies to variables and previous outputs:

```text
{priority}
{summary}
{apiResult.body.ok}
{{rows.length}}
```

Use whichever form reads better to you. Both resolve against the same workflow context.

## Supported Step Types

### 1. **db.read** - Database Queries with Context Carry

Query any table and make results available to subsequent steps.

**Configuration:**
```javascript
{
  type: 'db.read',
  query: 'SELECT COUNT(*) as total FROM accounts',
  outputKey: 'accountStats'
}
```

**Context Example:**
- Step 1 runs: `SELECT COUNT(*) as total FROM accounts` → `{ total: 3 }`
- Available as `accountStats` in next steps
- Step 2 can reference: `{{accountStats.total}}` or `accountStats.total` in expressions

**Use Cases:**
- Fetch user data for validation
- Count existing records for conditional logic
- Query historical data for aggregation

---

### 2. **transform.math** - Expressions with Variables

Evaluate deterministic math expressions with access to context variables.

**Configuration:**
```javascript
{
  type: 'transform.math',
  expression: 'parseInt(baseAmount) * 1.1 + tax',
  outputKey: 'finalAmount'
}
```

**Safe Expression Support:**
- nested variable paths such as `accountData.balance_cents`
- arithmetic operators: `+`, `-`, `*`, `/`, `%`
- grouping with parentheses
- safe helpers: `parseInt`, `parseFloat`, `Number`, `String`, `Boolean`
- selected Math helpers: `Math.round`, `Math.floor`, `Math.ceil`, `Math.abs`, `Math.max`, `Math.min`

If you need broader JavaScript expression support, that still requires `BUILDER_UNSAFE_EVAL_ENABLED=true` in a trusted environment.

**Example Chain:**
```javascript
[
  { type: 'db.read', query: 'SELECT balance_cents FROM accounts WHERE id=$1', outputKey: 'account' },
  { type: 'transform.math', expression: 'account.balance_cents / 100', outputKey: 'balanceUSD' },
  { type: 'transform.math', expression: 'balanceUSD * 0.15', outputKey: 'taxAmount' }
]
```

---

### 3. **transform.conditional** - Branching Logic

Evaluate deterministic conditions and choose between true/false paths.

**Configuration:**
```javascript
{
  type: 'transform.conditional',
  condition: 'accountStats.total > 100 && approvalLevel > 5',
  ifTrue: 'approved - auto',
  ifFalse: 'pending review',
  outputKey: 'decision'
}
```

**Features:**
- comparison operators: `>`, `<`, `>=`, `<=`, `===`, `!==`, `==`, `!=`
- logical operators: `&&`, `||`, `!`
- nested variable access
- safe helper calls such as `parseInt(total)`
- true/false templated outputs

**Example:**
```javascript
[
  { type: 'db.read', query: 'SELECT COUNT(*) as count FROM workflows WHERE status=\'completed\'', outputKey: 'completedCount' },
  { type: 'transform.conditional', condition: 'completedCount > 50', ifTrue: 'High volume mode', ifFalse: 'Standard mode', outputKey: 'processingMode' }
]
```

---

### 4. **transform.regex** - Pattern Matching & Extraction

Extract data using regular expressions or perform replacements.

**Configuration - Extract:**
```javascript
{
  type: 'transform.regex',
  pattern: '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-z]{2,}',
  extract: true,
  outputKey: 'emails',
  sourceKey: 'input'
}
```

**Configuration - Replace:**
```javascript
{
  type: 'transform.regex',
  pattern: '\\d{3}-\\d{2}-\\d{4}',
  replacement: 'XXX-XX-XXXX',
  outputKey: 'masked',
  sourceKey: 'sensitiveData'
}
```

**Features:**
- `extract: true` - returns array of matches
- `captureGroup` - return specific capture group (defaults to full match)
- `replacement` - string to replace matches with
- `flags` - regex flags ('g', 'i', 'm', etc.)

---

### 5. **transform.template** - Variable Interpolation

Render templates with variable substitution.

**Configuration:**
```javascript
{
  type: 'transform.template',
  template: 'Account {{accountId}} has {{balance}} available ({{date}})',
  outputKey: 'message'
}
```

**Syntax:**
- `{variableName}` or `{{variableName}}` - simple variable
- `{object.property}` or `{{object.property}}` - nested property access
- Variables include all prior step outputs

**Simple example:**
```javascript
{
  type: 'transform.template',
  template: 'Incoming: {input} | priority={priority} | summary={summary}',
  outputKey: 'message'
}
```

---

### 6. **file.write_text** - Persist Data

Write step output to a text file.

**Configuration:**
```javascript
{
  type: 'file.write_text',
  sourceKey: 'report',
  fileName: 'audit-report.txt',
  outputKey: 'fileRef'
}
```

**Returns:**
```javascript
{
  fileName: 'audit-report.txt',
  bytes: 1024
}
```

**Features:**
- Automatic filename sanitization
- Stored in workflow output directory
- File size tracking in bytes
- Reference in subsequent steps or artifacts

---

## Context Carrying Across Steps

Each step's output is automatically available to all subsequent steps.

**Variable Naming:**
- If `outputKey` is specified, use that name: `outputKey: 'result'` → access as `result`
- If `outputKey` is omitted, defaults to: `step_${stepIndex}` → access as `step_1`, `step_2`, etc.

**Example Chain:**
```javascript
[
  {
    type: 'transform.math',
    expression: 'parseInt(input) * 1.5',
    outputKey: 'withTax'  // Available as 'withTax'
  },
  {
    type: 'transform.math',
    expression: 'withTax + 50',  // Accesses previous step's output
    outputKey: 'withFee'
  },
  {
    type: 'transform.template',
    template: 'Total: {{withFee}} (tax: {{withTax}})',  // Can reference any prior output
    outputKey: 'summary'
  }
]
```

You can read that chain as:

```text
input
  -> withTax
  -> withFee
  -> summary
```

So if a later step needs the result of an earlier action, give that earlier action an `outputKey` and reference it directly.

## What counts as “context from previous actions”

The builder runtime carries forward:

- `input`
- all current `variables`
- prior `outputKey` values
- `references`
- `sharedDocs`
- `sessionRecords`
- `files`
- `metadata`

This is why you do not need to manually thread every value through every step. The workflow context is the carry-forward memory.

---

## Templates

The API provides pre-built workflow templates demonstrating these features:

### `db-read-with-context`
Queries database and uses results in conditional logic and templates.

### `math-transform-chain`
Calculates values with context from previous steps (tax calculation example).

### `conditional-workflow`
Uses database counts to make routing decisions.

### `regex-extraction-pipeline`
Extracts emails and amounts from text, then logs results.

### `multi-source-aggregation`
Combines data from DB queries and text transformations.

---

## Error Handling

When a step fails:
- Step output becomes an error object: `{ error: "Description" }`
- Context carry continues (error object available to next steps)
- Allows graceful degradation or error handling in subsequent steps

**Example:**
```javascript
{
  type: 'transform.math',
  expression: 'invalidVar.property + 5',
  outputKey: 'result'
}
// Output: { error: 'Math error: invalidVar is not defined' }
```

---

## API Endpoints

- `GET /api/builder/templates` - List all available templates
- `POST /api/builder/run` - Create and execute a builder workflow
- `GET /api/builder/workflows/:id` - Check workflow status
- `GET /api/builder/files/:workflowId/:fileName` - Download generated files

---

## Usage Example

Create a complete data processing pipeline:

```bash
curl -X POST http://localhost:3000/api/builder/run \
  -H "Content-Type: application/json" \
  -d '{
    "name": "customer-analysis",
    "input": "alice@example.com",
    "steps": [
      {
        "type": "db.read",
        "query": "SELECT id, name, balance_cents FROM accounts WHERE email=$1 LIMIT 1",
        "outputKey": "customer"
      },
      {
        "type": "transform.math",
        "expression": "customer.balance_cents / 100",
        "outputKey": "balanceUSD"
      },
      {
        "type": "transform.conditional",
        "condition": "balanceUSD > 1000",
        "ifTrue": "Premium customer",
        "ifFalse": "Standard customer",
        "outputKey": "tier"
      },
      {
        "type": "transform.template",
        "template": "{{customer.name}} ({{tier}}): ${{balanceUSD}}",
        "outputKey": "report"
      },
      {
        "type": "file.write_text",
        "sourceKey": "report",
        "fileName": "customer-report.txt",
        "outputKey": "file"
      }
    ]
  }'
```

---

## Performance Considerations

- **db.read**: Executed at step runtime, no query optimization
- **Math expressions**: Compiled on each step execution
- **Regex patterns**: Compiled per step, reuse patterns across steps for efficiency
- **File I/O**: Synchronous, files stored in `runtime-data/outputs/`

## Security

⚠️ **Warning**: Math and conditional expressions run with `eval` semantics. Use only with trusted input.

- No sanitization of expressions
- Full JavaScript scope available
- Potential injection risk if input comes from untrusted sources
- File writes sanitize filenames to prevent directory traversal
