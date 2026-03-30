const API = 'http://localhost:3000';

async function seedScenariosViaAPI() {
    console.log('🌱 Seeding AI scenarios via API...\n');

    const scenarios = [
        {
            endpoint: '/api/scenarios/store',
            data: {
                scenarioKey: 'code-reviewer-assistant',
                type: 'ai_assistant',
                context: { expertise: ['JavaScript', 'Node.js', 'TypeScript', 'SQL'], role: 'Code Review AI' },
                instructions: `Expert code reviewer analyzing for security, performance, and best practices.
        Check: SQL injection, memory leaks, type safety, test coverage.`
            }
        },
        {
            endpoint: '/api/scenarios/store',
            data: {
                scenarioKey: 'implementation-guide',
                type: 'ai_assistant',
                context: { framework: 'Express.js + PostgreSQL', architecture: 'Intent-based orchestration' },
                instructions: `Guide developers on intent-based workflow systems, event sourcing, and claim-based concurrency patterns.`
            }
        },
        {
            endpoint: '/api/scenarios/store',
            data: {
                scenarioKey: 'database-schema-guide',
                type: 'ai_assistant',
                context: { database: 'PostgreSQL 16', pattern: 'Event-sourced workflows' },
                instructions: `Document database schema patterns: ACID compliance, foreign keys, indexing, optimization.`
            }
        },
        {
            endpoint: '/api/scenarios/store',
            data: {
                scenarioKey: 'rest-api-design',
                type: 'ai_assistant',
                context: { framework: 'Express.js', pattern: 'RESTful workflows' },
                instructions: `Guide REST API design: endpoint naming, HTTP methods, status codes, error handling, rate limiting.`
            }
        },
        {
            endpoint: '/api/scenarios/store',
            data: {
                scenarioKey: 'workflow-builder-templates',
                type: 'ai_assistant',
                context: { framework: 'Workflow Builder', steps: ['db.read', 'transform.*', 'conditional', 'file.write'] },
                instructions: `Help design workflow chains: query → transform → decide → execute patterns.`
            }
        },
        {
            endpoint: '/api/github-repo/ingest',
            data: {
                repoId: 'runtime-grid-core',
                owner: 'gridtwo',
                repo: 'runtime-grid-core',
                url: 'https://github.com/gridtwo/runtime-grid-core',
                topics: ['workflow', 'runtime', 'event-sourcing'],
                description: 'Core runtime engine with intent-based workflow orchestration'
            }
        },
        {
            endpoint: '/api/github-repo/ingest',
            data: {
                repoId: 'runtime-grid-contracts',
                owner: 'gridtwo',
                repo: 'runtime-grid-contracts',
                url: 'https://github.com/gridtwo/runtime-grid-contracts',
                topics: ['constants', 'types', 'schemas'],
                description: 'Shared constants and types for workflows'
            }
        },
        {
            endpoint: '/api/github-repo/ingest',
            data: {
                repoId: 'runtime-grid-engine',
                owner: 'gridtwo',
                repo: 'runtime-grid-engine',
                url: 'https://github.com/gridtwo/runtime-grid-engine',
                topics: ['text-encoding', 'compression'],
                description: 'Dictionary-based text encoding and token compression'
            }
        }
    ];

    for (const scenario of scenarios) {
        try {
            const res = await fetch(`${API}${scenario.endpoint}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(scenario.data)
            });
            const result = await res.json();
            const key = scenario.data.scenarioKey || scenario.data.repoId;
            console.log(`✓ ${key}`);
        } catch (err) {
            console.error(`✗ Failed to seed ${scenario.data.scenarioKey || scenario.data.repoId}`);
        }
    }

    console.log('\n🔍 Seeding codebase analysis...\n');

    // Codebase 1: Simple Express API
    const apiCodebase = await fetch(`${API}/api/codebase/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            projectId: 'express-api-demo',
            projectName: 'Express API Demo',
            metadata: { framework: 'Express.js', language: 'JavaScript', version: '1.0' },
            files: [
                { path: 'src/index.js', content: 'const express = require("express");\nconst app = express();\napp.use(express.json());\napp.listen(3000);' },
                { path: 'src/routes.js', content: 'function setupRoutes(app) { app.get("/api/data", getData); app.post("/api/data", createData); }\nfunction getData(req, res) { res.json({}); }\nfunction createData(req, res) { res.json({});}' },
                { path: 'src/middleware.js', content: 'function errorHandler(err, req, res, next) { res.status(500).json({error: err}); }\nmodule.exports = { errorHandler };' }
            ]
        })
    }).then(r => r.json());
    console.log(`✓ express-api-demo (${apiCodebase.fileCount} files)`);

    // Codebase 2: Database utilities
    const dbCodebase = await fetch(`${API}/api/codebase/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            projectId: 'pg-utils-lib',
            projectName: 'PostgreSQL Utilities Library',
            metadata: { database: 'PostgreSQL', language: 'JavaScript', module: 'utility' },
            files: [
                { path: 'lib/connection.js', content: 'const pg = require("pg");\nclass Database {\n  async connect() { this.pool = new pg.Pool(); }\n  async query(sql, params) { return this.pool.query(sql, params); }\n}' },
                { path: 'lib/transactions.js', content: 'async function withTransaction(client, callback) { await client.query("BEGIN"); try { const result = await callback(client); await client.query("COMMIT"); return result; } catch (e) { await client.query("ROLLBACK"); throw e; } }' },
                { path: 'lib/migrations.js', content: 'async function runMigrations(db) { const migrations = [{version: 1, sql: "CREATE TABLE..."}]; for (const m of migrations) { await db.query(m.sql); } }' }
            ]
        })
    }).then(r => r.json());
    console.log(`✓ pg-utils-lib (${dbCodebase.fileCount} files)`);

    // Codebase 3: Workflow builder
    const builderCodebase = await fetch(`${API}/api/codebase/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            projectId: 'workflow-builder-sdk',
            projectName: 'Workflow Builder SDK',
            metadata: { framework: 'Runtime Grid', language: 'JavaScript', module: 'sdk' },
            files: [
                { path: 'src/builder.js', content: 'class WorkflowBuilder { addStep(type, config) { this.steps.push({type, config}); return this; } run() { return this.execute(); } async execute() { for(const s of this.steps) { await s.handler(s.config); } } }' },
                { path: 'src/steps/db.js', content: 'class DBStep { constructor(query) { this.query = query; } async execute(context) { const result = await context.db.query(this.query); context[this.outputKey] = result.rows; } }' },
                { path: 'src/steps/transform.js', content: 'class TransformStep { async execute(context) { const input = context[this.inputKey]; context[this.outputKey] = this.transform(input); } }' },
                { path: 'src/index.js', content: 'module.exports = { WorkflowBuilder, steps: { DBStep, TransformStep } };' }
            ]
        })
    }).then(r => r.json());
    console.log(`✓ workflow-builder-sdk (${builderCodebase.fileCount} files)`);

    console.log('\n✅ Codebase seeding complete!');
    console.log('\nAvailable codebases (queryable by projectId/fileId):');
    console.log('  • express-api-demo → /api/codebase/express-api-demo');
    console.log('  • pg-utils-lib → /api/codebase/pg-utils-lib');
    console.log('  • workflow-builder-sdk → /api/codebase/workflow-builder-sdk');
    console.log('\nFile query pattern: /api/codebase/{projectId}/{fileId}');
    console.log('Example: /api/codebase/express-api-demo/file-0');
}

seedScenariosViaAPI().catch(console.error);
