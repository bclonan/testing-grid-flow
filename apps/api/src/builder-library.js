export function getBuilderBlockCatalog() {
  return {
    categories: [
      {
        id: 'prompt',
        label: 'Prompt',
        description: 'Generate or reshape text from workflow context.',
        blocks: [
          { type: 'prompt.generate', label: 'Prompt Generate', description: 'Create an AI-style response from a prompt template.' },
          { type: 'prompt.provider', label: 'Provider Prompt', description: 'Send a prompt to any OpenAI-compatible model or provider endpoint.' }
        ]
      },
      {
        id: 'transform',
        label: 'Transform',
        description: 'Rewrite, extract, or derive new values from existing context.',
        blocks: [
          { type: 'transform.template', label: 'Template', description: 'Render a template using workflow variables.' },
          { type: 'transform.uppercase', label: 'Uppercase', description: 'Uppercase a source value.' },
          { type: 'transform.concat', label: 'Concat', description: 'Join multiple templated parts.' },
          { type: 'transform.regex', label: 'Regex', description: 'Extract or replace text with a regular expression.' },
          { type: 'transform.math', label: 'Math', description: 'Evaluate a trusted arithmetic expression.' },
          { type: 'transform.conditional', label: 'Conditional', description: 'Branch to one of two outputs from a trusted expression.' },
          { type: 'output.shape', label: 'Output Shape', description: 'Project a structured object for downstream intents or scoped session consumers.' }
        ]
      },
      {
        id: 'files',
        label: 'Files',
        description: 'Read and write text files for workflow state handoff.',
        blocks: [
          { type: 'file.read_text', label: 'Read Text File', description: 'Read a text file into workflow context.' },
          { type: 'file.write_text', label: 'Write Text File', description: 'Write a workflow value to a file.' },
          { type: 'file.write_json', label: 'Write JSON File', description: 'Persist a structured payload as JSON.' }
        ]
      },
      {
        id: 'database',
        label: 'Database',
        description: 'Test connections, read data, and execute trusted statements or stored procedures.',
        blocks: [
          { type: 'db.test_connection', label: 'DB Test Connection', description: 'Run a simple connection check query and capture latency and sample output.' },
          { type: 'db.read', label: 'DB Read', description: 'Run a trusted database read query.' },
          { type: 'db.execute', label: 'DB Execute / SP', description: 'Execute a trusted statement or stored procedure and capture row output.' }
        ]
      },
      {
        id: 'api',
        label: 'API',
        description: 'Call internal or external APIs and carry responses forward.',
        blocks: [
          { type: 'api.call', label: 'API Call', description: 'Send an HTTP request to any configured provider.' },
          { type: 'web.search', label: 'Web Search', description: 'Search the web with a configured search provider.' },
          { type: 'api.call.github', label: 'GitHub REST', description: 'Call the GitHub API with a pre-shaped block.' },
          { type: 'api.call.google_docs', label: 'Google Docs REST', description: 'Call the Google Docs API with a pre-shaped block.' }
        ]
      },
      {
        id: 'context',
        label: 'Context',
        description: 'Merge references, shared docs, and metadata into workflow state.',
        blocks: [
          { type: 'context.merge', label: 'Context Merge', description: 'Merge variables, docs, references, or metadata.' },
          { type: 'session.record', label: 'Scoped Session Record', description: 'Persist a structured record that subscribers or other machines can observe.' },
          { type: 'artifact.emit', label: 'Emit Final Output', description: 'Promote a value to the workflow output artifact.' }
        ]
      },
      {
        id: 'control',
        label: 'Control',
        description: 'Control timing and fan-out within the background orchestrator.',
        blocks: [
          { type: 'delay.wait', label: 'Wait', description: 'Pause a chain for a short duration.' },
          { type: 'parallel.group', label: 'Parallel Group', description: 'Run grouped steps in parallel and merge their context.' }
        ]
      },
      {
        id: 'custom',
        label: 'Custom',
        description: 'Drop down to raw step JSON when you need something experimental.',
        blocks: [
          { type: 'custom', label: 'Custom JSON', description: 'Directly supply a step object.' }
        ]
      }
    ]
  };
}

export function getBuilderTemplates() {
  return [
    {
      id: 'ops-executive-brief',
      name: 'Ops executive brief',
      category: 'prompt',
      readiness: 'local',
      description: 'Turn a rough request into a crisp operations brief with a reusable session record.',
      whenToUse: 'Use when an operator or support team needs a short, decision-ready summary from unstructured text.',
      outcome: 'Creates a structured ops summary and a session feed record.',
      tags: ['ops', 'prompt', 'summary', 'session'],
      input: 'Review this service request and prepare an operator brief with risk, impact, and next action.',
      steps: [
        { type: 'prompt.generate', prompt: 'You are an operations analyst. Produce a concise brief with Summary, Risk, Impact, and Recommended Next Action. Source: {{input}}', outputKey: 'opsBrief' },
        { type: 'output.shape', shape: { title: 'Ops brief', body: '{{opsBrief}}', audience: 'ops' }, setAsOutput: true, outputKey: 'opsView' },
        { type: 'session.record', kind: 'ops-brief', recordName: 'ops-executive-brief', sourceKey: 'opsView', outputKey: 'opsRecord' }
      ]
    },
    {
      id: 'customer-update-draft',
      name: 'Customer update draft',
      category: 'prompt',
      readiness: 'local',
      description: 'Draft a customer-friendly update from internal workflow context.',
      whenToUse: 'Use when internal teams need to translate technical state into clear customer-facing language.',
      outcome: 'Produces a customer-safe message plus a shared doc merge.',
      tags: ['customer', 'prompt', 'communications'],
      input: 'The issue is mitigated and final validation is still running.',
      steps: [
        { type: 'prompt.generate', prompt: 'Rewrite this for a customer in clear, calm, professional language with no internal jargon: {{input}}', outputKey: 'customerMessage' },
        { type: 'context.merge', target: 'sharedDocs', value: [{ key: 'customer-update', content: '{{customerMessage}}' }], outputKey: 'docUpdate' },
        { type: 'artifact.emit', sourceKey: 'customerMessage', outputKey: 'final' }
      ]
    },
    {
      id: 'release-readiness-checklist',
      name: 'Release readiness checklist',
      category: 'prompt',
      readiness: 'local',
      description: 'Create a release checklist and handoff note from a deployment goal.',
      whenToUse: 'Use before shipping a feature or release candidate to create a repeatable preflight checklist.',
      outcome: 'Creates a release note, saved checklist file, and final artifact.',
      tags: ['release', 'ops', 'handoff', 'file'],
      input: 'Release version 2.4.1 for the billing dashboard.',
      steps: [
        { type: 'prompt.generate', prompt: 'Create a release-readiness checklist with sections for validation, monitoring, rollback, and communication. Goal: {{input}}', outputKey: 'releaseChecklist' },
        { type: 'file.write_text', sourceKey: 'releaseChecklist', fileName: 'release-readiness-checklist.txt', outputKey: 'checklistFile' },
        { type: 'artifact.emit', sourceKey: 'releaseChecklist', outputKey: 'final' }
      ]
    },
    {
      id: 'incident-triage-note',
      name: 'Incident triage note',
      category: 'prompt',
      readiness: 'local',
      description: 'Draft an incident commander note from a rough event description.',
      whenToUse: 'Use during incident intake when a vague issue report needs structure and immediate follow-up guidance.',
      outcome: 'Produces a triage note and a session record for subscribers.',
      tags: ['incident', 'triage', 'ops'],
      input: 'Users report elevated checkout failures in the last 10 minutes.',
      steps: [
        { type: 'prompt.generate', prompt: 'Produce an incident triage note with Situation, Suspected Scope, Immediate Checks, and Owner Handoff. Source: {{input}}', outputKey: 'triageNote' },
        { type: 'session.record', kind: 'incident-triage', recordName: 'incident-triage-note', sourceKey: 'triageNote', outputKey: 'triageRecord' },
        { type: 'artifact.emit', sourceKey: 'triageNote', outputKey: 'final' }
      ]
    },
    {
      id: 'file-intake-summary',
      name: 'File intake summary',
      category: 'files',
      readiness: 'local',
      description: 'Read a file, summarize it, and save the result.',
      whenToUse: 'Use when an uploaded or generated text file needs a quick human summary for the next step.',
      outcome: 'Reads a file, generates a summary, and writes the summary back out.',
      tags: ['files', 'prompt', 'handoff'],
      input: 'Summarize the current builder output file.',
      steps: [
        { type: 'file.read_text', path: 'builder-output.txt', outputKey: 'fileContent' },
        { type: 'prompt.generate', prompt: 'Summarize this file for a teammate in five bullet points: {{fileContent}}', outputKey: 'fileSummary' },
        { type: 'file.write_text', sourceKey: 'fileSummary', fileName: 'file-intake-summary.txt', outputKey: 'summaryFile' }
      ]
    },
    {
      id: 'prompt-to-file',
      name: 'Prompt to file',
      category: 'prompt',
      readiness: 'local',
      description: 'Generate a professional note and save it to a text file.',
      whenToUse: 'Use when a human-readable note is the main deliverable.',
      outcome: 'Saves a generated note and emits the same output as the final artifact.',
      tags: ['prompt', 'file', 'ops'],
      input: 'Review this transaction and prepare a concise note.',
      steps: [
        { type: 'prompt.generate', prompt: 'Summarize this for an operations queue in a professional tone: {{input}}', outputKey: 'summary' },
        { type: 'file.write_text', sourceKey: 'summary', fileName: 'ops-summary.txt', outputKey: 'fileRef' },
        { type: 'artifact.emit', sourceKey: 'summary', outputKey: 'final' }
      ]
    },
    {
      id: 'template-chain',
      name: 'Template chain',
      category: 'transform',
      readiness: 'local',
      description: 'Carry context across multiple string templates.',
      whenToUse: 'Use when you want a simple multi-step message composition flow.',
      outcome: 'Builds a composite string and emits it.',
      tags: ['transform', 'template'],
      input: 'Morgan approved the draft.',
      steps: [
        { type: 'transform.template', template: 'Original update: {{input}}', outputKey: 'base' },
        { type: 'transform.concat', parts: ['{{base}}', ' Timeline event recorded on ', 'linux'], joinWith: '', outputKey: 'combined' },
        { type: 'artifact.emit', sourceKey: 'combined', outputKey: 'final' }
      ]
    },
    {
      id: 'api-health-call-to-output',
      name: 'API health call to output',
      category: 'api',
      readiness: 'local',
      description: 'Call an API endpoint and turn its response into a human summary.',
      whenToUse: 'Use when you need a quick runtime or integration health check.',
      outcome: 'Produces a simple health summary artifact.',
      tags: ['api', 'health', 'summary'],
      input: 'Check the API',
      steps: [
        { type: 'api.call', url: 'http://api:3000/health', responseType: 'json', outputKey: 'healthCheck' },
        { type: 'transform.template', template: 'API ok: {{healthCheck.body.ok}}', outputKey: 'healthSummary' },
        { type: 'artifact.emit', sourceKey: 'healthSummary', outputKey: 'final' }
      ]
    },
    {
      id: 'api-json-to-ui-feed',
      name: 'API JSON to UI feed',
      category: 'api',
      readiness: 'local',
      description: 'Shape an API response into a UI-friendly payload and session record.',
      whenToUse: 'Use when a frontend or another machine needs a live-friendly feed from an API call.',
      outcome: 'Creates a shaped payload plus a session record.',
      tags: ['api', 'ui', 'session'],
      input: 'Sync runtime health status',
      steps: [
        { type: 'api.call', url: 'http://api:3000/health', responseType: 'json', outputKey: 'healthResult' },
        { type: 'output.shape', shape: { headline: 'Runtime health', ok: '{{healthResult.body.ok}}', requestedBy: '{{input}}' }, setAsOutput: true, outputKey: 'healthProjection' },
        { type: 'session.record', kind: 'health-feed', recordName: 'runtime-health', sourceKey: 'healthProjection', outputKey: 'healthRecord' }
      ]
    },
    {
      id: 'db-connection-test',
      name: 'DB connection test and query',
      category: 'database',
      readiness: 'local',
      description: 'Validate database connectivity and inspect basic workflow volume.',
      whenToUse: 'Use when bringing up a local environment or validating the runtime database.',
      outcome: 'Produces a shaped DB health payload and session record.',
      tags: ['db', 'health', 'ops'],
      input: 'Validate runtime database',
      steps: [
        { type: 'db.test_connection', label: 'runtime-db', query: 'SELECT 1 as ok', outputKey: 'dbHealth' },
        { type: 'db.read', query: 'SELECT COUNT(*) as workflow_total FROM workflows', outputKey: 'workflowCount' },
        { type: 'output.shape', shape: { db: '{{dbHealth.label}}', ok: '{{dbHealth.ok}}', totalWorkflows: '{{workflowCount.workflow_total}}' }, setAsOutput: true, outputKey: 'finalShape' },
        { type: 'session.record', kind: 'db-health', recordName: 'db-health', sourceKey: 'finalShape', outputKey: 'sessionDbHealth' }
      ]
    },
    {
      id: 'db-read-with-context',
      name: 'Database read with context carry',
      category: 'database',
      readiness: 'local',
      description: 'Read from the database, interpret the result, and save a report.',
      whenToUse: 'Use when you need a quick decision note based on a live query result.',
      outcome: 'Creates a DB-backed message, conditional check, and report file.',
      tags: ['db', 'report', 'conditional'],
      input: 'Account summary needed',
      steps: [
        { type: 'db.read', query: 'SELECT COUNT(*) as total_accounts FROM accounts', outputKey: 'accountStats' },
        { type: 'transform.template', template: '{{input}}: {{accountStats.total_accounts}} accounts exist', outputKey: 'dbMessage' },
        { type: 'transform.conditional', condition: 'parseInt(accountStats.total_accounts) > 0', ifTrue: 'DB has data', ifFalse: 'No accounts', outputKey: 'dbCheck' },
        { type: 'file.write_text', sourceKey: 'dbMessage', fileName: 'db-report.txt', outputKey: 'reportFile' },
        { type: 'artifact.emit', sourceKey: 'dbMessage', outputKey: 'final' }
      ]
    },
    {
      id: 'stored-procedure-style-exec',
      name: 'Stored procedure style execute',
      category: 'database',
      readiness: 'local',
      description: 'Execute a trusted database statement and capture the result.',
      whenToUse: 'Use when a statement or stored procedure needs to be executed from a workflow step.',
      outcome: 'Captures command metadata and writes the raw result to JSON.',
      tags: ['db', 'execute', 'runbook'],
      input: 'Execute trusted database statement',
      steps: [
        { type: 'db.execute', query: 'SELECT NOW() as executed_at', outputKey: 'executionResult' },
        { type: 'output.shape', shape: { command: '{{executionResult.command}}', rowCount: '{{executionResult.rowCount}}' }, setAsOutput: true, outputKey: 'execShape' },
        { type: 'file.write_json', sourceKey: 'executionResult', fileName: 'db-execute-output.json', outputKey: 'execFile' }
      ]
    },
    {
      id: 'regex-extraction-pipeline',
      name: 'Regex extraction and processing',
      category: 'transform',
      readiness: 'local',
      description: 'Extract structured values from text and summarize the findings.',
      whenToUse: 'Use when logs, emails, or pasted text need lightweight parsing before a later workflow step.',
      outcome: 'Extracts emails and amounts and writes a summary log.',
      tags: ['regex', 'extract', 'transform'],
      input: 'Transaction from alice@example.com for $150.50',
      steps: [
        { type: 'transform.regex', pattern: '[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\\.[a-z]{2,}', extract: true, outputKey: 'emails' },
        { type: 'transform.regex', pattern: '\\$([\\d.]+)', captureGroup: 1, extract: true, sourceKey: 'input', outputKey: 'amounts' },
        { type: 'transform.template', template: 'Extracted {{amounts.length}} amounts and {{emails.length}} emails', outputKey: 'extractSummary' },
        { type: 'file.write_text', sourceKey: 'extractSummary', fileName: 'extraction-log.txt', outputKey: 'logFile' }
      ]
    },
    {
      id: 'math-transform-chain',
      name: 'Math calculations with context',
      category: 'transform',
      readiness: 'local',
      description: 'Run simple trusted calculations across several steps.',
      whenToUse: 'Use for lightweight pricing, scoring, or threshold calculations.',
      outcome: 'Calculates derived values and emits a readable summary.',
      tags: ['math', 'pricing', 'transform'],
      input: '100',
      steps: [
        { type: 'transform.math', expression: 'parseInt(input) * 1.1', outputKey: 'withTax' },
        { type: 'transform.math', expression: 'parseInt(withTax) + 50', outputKey: 'withFee' },
        { type: 'transform.template', template: 'Original: {{input}}, After tax: {{withTax}}, Final: {{withFee}}', outputKey: 'calculation' },
        { type: 'artifact.emit', sourceKey: 'calculation', outputKey: 'final' }
      ]
    },
    {
      id: 'conditional-routing',
      name: 'Conditional routing with context',
      category: 'transform',
      readiness: 'local',
      description: 'Use live data and a trusted conditional to choose a routing path.',
      whenToUse: 'Use when workflow volume or a threshold should influence how work is routed.',
      outcome: 'Produces a routing decision file and final summary.',
      tags: ['conditional', 'routing', 'ops'],
      input: 'Process large order',
      steps: [
        { type: 'db.read', query: "SELECT COUNT(*) as count FROM workflows WHERE status = 'completed'", outputKey: 'workflowStats' },
        { type: 'transform.conditional', condition: 'parseInt(workflowStats.count) > 5', ifTrue: 'High volume detected - escalate', ifFalse: 'Normal volume - process normally', outputKey: 'volumeCheck' },
        { type: 'transform.template', template: '{{input}} | {{volumeCheck}}', outputKey: 'decision' },
        { type: 'file.write_text', sourceKey: 'decision', fileName: 'routing-decision.txt', outputKey: 'decisionFile' },
        { type: 'artifact.emit', sourceKey: 'decision', outputKey: 'final' }
      ]
    },
    {
      id: 'multi-source-aggregation',
      name: 'Aggregate from multiple sources',
      category: 'transform',
      readiness: 'local',
      description: 'Read sample data, create a summary, and save a combined report.',
      whenToUse: 'Use when several small pieces of runtime context need to be stitched into one report.',
      outcome: 'Creates a report file and final artifact.',
      tags: ['aggregation', 'report', 'db'],
      input: 'Create summary',
      steps: [
        { type: 'db.read', query: 'SELECT name, email, balance_cents FROM accounts LIMIT 2', outputKey: 'accounts' },
        { type: 'transform.template', template: '{{input}}: Found {{accounts.length}} sample accounts', outputKey: 'summary' },
        { type: 'transform.concat', parts: ['ID: {{input}}', 'Summary: {{summary}}', 'Timestamp: generated by Runtime Grid'], joinWith: ' | ', outputKey: 'fullReport' },
        { type: 'file.write_text', sourceKey: 'fullReport', fileName: 'aggregated-report.txt', outputKey: 'reportRef' },
        { type: 'artifact.emit', sourceKey: 'fullReport', outputKey: 'final' }
      ]
    },
    {
      id: 'parallel-review-compare',
      name: 'Parallel review compare',
      category: 'control',
      readiness: 'local',
      description: 'Run two review tracks in parallel and compare their outputs.',
      whenToUse: 'Use when you want side-by-side summaries or alternative treatments from the same input.',
      outcome: 'Runs parallel branches and writes a merged comparison note.',
      tags: ['parallel', 'compare', 'review'],
      input: 'Prepare a strict and a customer-friendly review of this request.',
      steps: [
        { type: 'transform.template', template: '{{input}}', outputKey: 'brief' },
        {
          type: 'parallel.group',
          outputKey: 'parallelReview',
          branches: [
            {
              name: 'strict_review',
              steps: [
                { type: 'prompt.generate', prompt: 'Write a strict operations review note for: {{brief}}', outputKey: 'strictReview' }
              ]
            },
            {
              name: 'friendly_review',
              steps: [
                { type: 'prompt.generate', prompt: 'Write a customer-friendly version of: {{brief}}', outputKey: 'friendlyReview' }
              ]
            }
          ]
        },
        { type: 'transform.template', template: 'Strict: {{strictReview}}\nFriendly: {{friendlyReview}}', outputKey: 'comparison' },
        { type: 'file.write_text', sourceKey: 'comparison', fileName: 'parallel-review-compare.txt', outputKey: 'comparisonFile' }
      ]
    },
    {
      id: 'wait-and-follow-up',
      name: 'Wait and follow-up',
      category: 'control',
      readiness: 'local',
      description: 'Pause briefly, then create a follow-up status note.',
      whenToUse: 'Use when a chain needs a short settle time before the next update or notification.',
      outcome: 'Creates a delayed follow-up note and session record.',
      tags: ['wait', 'follow-up', 'session'],
      input: 'Follow up on the deployment validation result.',
      steps: [
        { type: 'delay.wait', ms: 500, outputKey: 'waited' },
        { type: 'prompt.generate', prompt: 'Write a short follow-up note after a validation pause: {{input}}', outputKey: 'followUp' },
        { type: 'session.record', kind: 'follow-up', recordName: 'delayed-follow-up', sourceKey: 'followUp', outputKey: 'followUpRecord' }
      ]
    },
    {
      id: 'context-carry-forward',
      name: 'Context carry forward',
      category: 'context',
      readiness: 'local',
      description: 'Update workflow metadata, references, and shared docs in one chain.',
      whenToUse: 'Use when a workflow should enrich its own state for later steps or external subscribers.',
      outcome: 'Merges variables, docs, and references into durable workflow context.',
      tags: ['context', 'docs', 'references'],
      input: 'Capture context for later subscribers.',
      steps: [
        { type: 'context.merge', target: 'metadata', value: { owner: 'runtime-grid', stage: 'prepared' }, outputKey: 'metadataUpdate' },
        { type: 'context.merge', target: 'references', value: [{ type: 'workflow', name: 'source', reference: '{{input}}' }], outputKey: 'referenceUpdate' },
        { type: 'context.merge', target: 'sharedDocs', value: [{ key: 'carry-forward', content: 'Prepared context from: {{input}}' }], outputKey: 'docUpdate' }
      ]
    },
    {
      id: 'session-feed-bootstrap',
      name: 'Session feed bootstrap',
      category: 'context',
      readiness: 'local',
      description: 'Create a starter feed record for clients that subscribe to workflow updates.',
      whenToUse: 'Use when you want a frontend, another machine, or a scoped subscriber to have a clean initial payload.',
      outcome: 'Creates a frontend-ready session record and shaped output.',
      tags: ['session', 'frontend', 'feed'],
      input: 'Initialize the live dashboard feed.',
      steps: [
        { type: 'output.shape', shape: { headline: 'Live feed ready', message: '{{input}}', status: 'ready' }, setAsOutput: true, outputKey: 'feedView' },
        { type: 'session.record', kind: 'frontend-feed', recordName: 'initial-feed', sourceKey: 'feedView', outputKey: 'feedRecord' }
      ]
    },
    {
      id: 'web-research-brief',
      name: 'Web research brief',
      category: 'api',
      readiness: 'network',
      description: 'Search the web, keep the structured result, and emit a human summary.',
      whenToUse: 'Use when a workflow should gather outside context before the next decision or content step.',
      outcome: 'Creates a research summary and research feed record.',
      tags: ['research', 'web', 'summary'],
      input: 'runtime grid event sourced workflow patterns',
      steps: [
        { type: 'web.search', query: '{{input}}', outputKey: 'searchResults' },
        { type: 'transform.template', template: 'Research topic: {{input}} | Heading: {{searchResults.heading}} | Abstract: {{searchResults.abstract}}', outputKey: 'researchSummary' },
        { type: 'session.record', kind: 'research-brief', recordName: 'research-brief', sourceKey: 'searchResults', outputKey: 'researchRecord' },
        { type: 'artifact.emit', sourceKey: 'researchSummary', outputKey: 'final' }
      ]
    },
    {
      id: 'github-repo-dossier',
      name: 'GitHub REST repo dossier',
      category: 'api',
      readiness: 'network',
      description: 'Pull public GitHub repo details and shape them for a frontend or report.',
      whenToUse: 'Use when a workflow needs repo metadata or a lightweight engineering briefing.',
      outcome: 'Creates a repository shape and a session record.',
      tags: ['github', 'api', 'engineering'],
      input: 'openai/openai-cookbook',
      steps: [
        { type: 'api.call', url: 'https://api.github.com/repos/{{input}}', responseType: 'json', headers: { Accept: 'application/vnd.github+json' }, outputKey: 'repoInfo' },
        { type: 'output.shape', shape: { fullName: '{{repoInfo.body.full_name}}', stars: '{{repoInfo.body.stargazers_count}}', url: '{{repoInfo.body.html_url}}' }, setAsOutput: true, outputKey: 'repoShape' },
        { type: 'session.record', kind: 'github-repo', recordName: 'github-repo-dossier', sourceKey: 'repoShape', outputKey: 'repoRecord' }
      ]
    },
    {
      id: 'generic-ai-provider',
      name: 'AI provider request',
      category: 'prompt',
      readiness: 'credentials',
      requires: ['providerEndpoint', 'providerModel', 'providerApiKey'],
      description: 'Send a polished prompt to any configured provider endpoint.',
      whenToUse: 'Use when you already have a provider endpoint and want the orchestrator to call it directly.',
      outcome: 'Calls an external model provider and emits the provider response.',
      tags: ['ai', 'provider', 'external'],
      input: 'Summarize the workflow',
      steps: [
        { type: 'prompt.provider', endpoint: '{{providerEndpoint}}', model: '{{providerModel}}', apiKey: '{{providerApiKey}}', prompt: 'You are an expert workflow analyst. Summarize the following for an operations lead in a structured, action-oriented way: {{input}}', responsePath: 'body.choices.0.message.content', outputKey: 'providerSummary' },
        { type: 'artifact.emit', sourceKey: 'providerSummary', outputKey: 'final' }
      ]
    },
    {
      id: 'google-docs-fetch',
      name: 'Google Docs fetch',
      category: 'api',
      readiness: 'credentials',
      requires: ['googleDocsToken'],
      description: 'Fetch a Google Doc and shape the metadata for later steps.',
      whenToUse: 'Use when the workflow needs to read a Google Doc before generating a summary or handoff.',
      outcome: 'Creates a small document shape and session record.',
      tags: ['google-docs', 'api', 'docs'],
      input: 'document-id',
      steps: [
        { type: 'api.call', url: 'https://docs.googleapis.com/v1/documents/{{input}}', responseType: 'json', headers: { Authorization: 'Bearer {{googleDocsToken}}' }, outputKey: 'googleDoc' },
        { type: 'output.shape', shape: { documentId: '{{googleDoc.body.documentId}}', title: '{{googleDoc.body.title}}' }, setAsOutput: true, outputKey: 'docShape' },
        { type: 'session.record', kind: 'google-doc', recordName: 'google-doc-shape', sourceKey: 'docShape', outputKey: 'docRecord' }
      ]
    },
    {
      id: 'dom-table-feed',
      name: 'DOM and table subscription feed',
      category: 'frontend',
      readiness: 'local',
      description: 'Create a table-oriented payload for DOM or client-side rendering.',
      whenToUse: 'Use when a web client or dashboard table needs a frontend-ready data payload.',
      outcome: 'Creates a table projection, session record, and final artifact.',
      tags: ['frontend', 'table', 'session'],
      input: 'ops dashboard refresh',
      steps: [
        { type: 'db.read', query: 'SELECT name, email, balance_cents FROM accounts ORDER BY name LIMIT 3', outputKey: 'rows' },
        { type: 'output.shape', shape: { headline: 'Updated {{rows.length}} table rows', rows: '{{rows}}' }, setAsOutput: true, outputKey: 'tableProjection' },
        { type: 'session.record', kind: 'dom-table-feed', recordName: 'dom-table-feed', sourceKey: 'tableProjection', outputKey: 'tableRecord' },
        { type: 'artifact.emit', sourceKey: 'tableProjection', outputKey: 'final' }
      ]
    },
    {
      id: 'api-file-session-broadcast',
      name: 'API call to file and session broadcast',
      category: 'api',
      readiness: 'local',
      description: 'Call an API, save the result to a file, and expose it through a session record.',
      whenToUse: 'Use when the same output should be stored, inspected, and subscribed to by clients.',
      outcome: 'Creates a saved JSON file plus a live session feed.',
      tags: ['api', 'file', 'session'],
      input: 'health check',
      steps: [
        { type: 'api.call', url: 'http://api:3000/health', responseType: 'json', outputKey: 'healthResult' },
        { type: 'output.shape', shape: { ok: '{{healthResult.body.ok}}', checkedAt: '{{input}}' }, setAsOutput: true, outputKey: 'healthProjection' },
        { type: 'file.write_json', sourceKey: 'healthProjection', fileName: 'health-projection.json', outputKey: 'healthFile' },
        { type: 'session.record', kind: 'health-feed', recordName: 'health-feed', sourceKey: 'healthProjection', outputKey: 'healthRecord' }
      ]
    }
  ];
}
