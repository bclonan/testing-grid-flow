import 'dotenv/config';
import { RuntimeStore, getPool } from '@runtime-grid/core';

const runtime = new RuntimeStore();

async function seedScenarios() {
    console.log('Seeding AI scenarios...');

    // 1. Code Review Assistant Scenario
    await runtime.createAIScenario({
        scenarioKey: 'code-reviewer-assistant',
        type: 'ai_assistant',
        context: {
            expertise: ['JavaScript', 'Node.js', 'TypeScript', 'SQL'],
            role: 'Code Review AI',
            focus: 'Code quality, security, performance'
        },
        instructions: `You are an expert code reviewer. When analyzing code:
1. Identify security vulnerabilities
2. Check for performance issues
3. Verify SQL injection prevention
4. Look for memory leaks
5. Suggest best practices
6. Rate code quality 1-5`,
        senderId: 'seed-system'
    });
    console.log('✓ Code Review Assistant created');

    // 2. GitHub Repository Learning Scenario
    await runtime.storeGitHubRepo({
        repoId: 'runtime-grid-core',
        owner: 'gridtwo',
        repo: 'runtime-grid-core',
        url: 'https://github.com/gridtwo/runtime-grid-core',
        topics: ['workflow', 'runtime', 'event-sourcing', 'intent-based'],
        description: 'Core runtime engine with intent-based workflow orchestration using event sourcing and claim-based concurrency',
        senderId: 'seed-system'
    });
    console.log('✓ GitHub Repo (runtime-grid-core) ingested');

    // 3. Implementation Guide Scenario
    await runtime.createAIScenario({
        scenarioKey: 'implementation-guide',
        type: 'ai_assistant',
        context: {
            framework: 'Express.js + PostgreSQL',
            architecture: 'Intent-based workflow orchestration',
            patterns: ['Event sourcing', 'CQRS', 'Claim-based concurrency']
        },
        instructions: `You are an implementation guide for building scalable APIs. Guide developers on:
1. Database schema design (workflows, intents, artifacts)
2. Event-sourced architecture patterns
3. API endpoint structure
4. Error handling strategies
5. Performance optimization
6. Testing approaches`,
        senderId: 'seed-system'
    });
    console.log('✓ Implementation Guide created');

    // 4. Python Data Processing Scenario
    await runtime.createCodeAnalysisWorkflow({
        codeId: 'pandas-data-processor',
        filePath: 'src/data_processor.py',
        code: `import pandas as pd
import numpy as np
from datetime import datetime

class DataProcessor:
    def __init__(self, data_source):
        self.data = pd.read_csv(data_source)
        self.processed = None
    
    def clean_data(self):
        """Remove nulls and duplicates"""
        self.data = self.data.dropna()
        self.data = self.data.drop_duplicates()
        return self
    
    def aggregate_by_date(self, groupby_col):
        """Group and aggregate data"""
        return self.data.groupby(groupby_col).agg({
            'amount': ['sum', 'mean', 'count'],
            'date': ['min', 'max']
        })
    
    def export(self, format='csv'):
        """Export processed data"""
        if format == 'csv':
            self.data.to_csv('output.csv', index=False)
        elif format == 'json':
            self.data.to_json('output.json')
        return self`,
        senderId: 'seed-system'
    });
    console.log('✓ Python Data Processor code analysis created');

    // 5. Database Schema Documentation Scenario
    await runtime.createAIScenario({
        scenarioKey: 'database-schema-guide',
        type: 'ai_assistant',
        context: {
            database: 'PostgreSQL 16',
            tables: [
                'workflows - Core workflow records',
                'intents - Pending/claimed work items',
                'artifacts - Immutable snapshots',
                'heads - Workflow state versions',
                'events - Append-only event log'
            ],
            relationships: {
                workflow_id: 'Foreign key across most tables',
                state_hash: 'Content-addressable storage key',
                idempotency_key: 'Duplicate prevention'
            }
        },
        instructions: `Document database schema patterns:
1. ACID compliance guarantees
2. Foreign key relationships
3. Index optimization strategy
4. Query performance tuning
5. Data archival policies
6. Backup and recovery`,
        senderId: 'seed-system'
    });
    console.log('✓ Database Schema Guide created');

    // 6. API Endpoint Design Scenario
    await runtime.createAIScenario({
        scenarioKey: 'rest-api-design',
        type: 'ai_assistant',
        context: {
            framework: 'Express.js',
            patterns: [
                'POST /api/workflows - Create workflow',
                'GET /api/workflows/:id - Fetch workflow by ID',
                'GET /events/stream - Server-sent events',
                'POST /api/intents - Create intent'
            ],
            httpStatus: {
                201: 'Resource created',
                202: 'Accepted for async processing',
                400: 'Invalid request',
                404: 'Not found',
                500: 'Server error'
            }
        },
        instructions: `Guide REST API design:
1. Endpoint naming conventions
2. HTTP method selection
3. Status code usage
4. Error response formats
5. Rate limiting strategy
6. Caching headers`,
        senderId: 'seed-system'
    });
    console.log('✓ REST API Design Guide created');

    // 7. Workflow Builder Template Scenario
    await runtime.createAIScenario({
        scenarioKey: 'workflow-builder-templates',
        type: 'ai_assistant',
        context: {
            availableSteps: [
                'db.read - Query database',
                'transform.math - Evaluate expressions',
                'transform.conditional - Branch logic',
                'transform.regex - Pattern matching',
                'file.write_text - Persist output'
            ],
            chainPatterns: [
                'Query → Transform → Decide → Execute',
                'Input → Validate → Process → Output',
                'Data → Analyze → Report → Store'
            ]
        },
        instructions: `Help build workflow chains:
1. Step type selection
2. Context variable mapping
3. Error handling paths
4. Output formatting
5. File generation
6. Integration patterns`,
        senderId: 'seed-system'
    });
    console.log('✓ Workflow Builder Templates created');

    // 8. GitHub Repo - Contracts/Constants
    await runtime.storeGitHubRepo({
        repoId: 'runtime-grid-contracts',
        owner: 'gridtwo',
        repo: 'runtime-grid-contracts',
        url: 'https://github.com/gridtwo/runtime-grid-contracts',
        topics: ['constants', 'types', 'schemas'],
        description: 'Shared constants and types for workflow types, intent types, events, and statuses',
        senderId: 'seed-system'
    });
    console.log('✓ GitHub Repo (contracts) ingested');

    // 9. GitHub Repo - Grid Engine
    await runtime.storeGitHubRepo({
        repoId: 'runtime-grid-engine',
        owner: 'gridtwo',
        repo: 'runtime-grid-engine',
        url: 'https://github.com/gridtwo/runtime-grid-engine',
        topics: ['text-encoding', 'compression', 'tokens'],
        description: 'Dictionary-based text encoding and token compression engine for workflow serialization',
        senderId: 'seed-system'
    });
    console.log('✓ GitHub Repo (grid-engine) ingested');

    console.log('\n✅ All scenarios seeded successfully!');
    process.exit(0);
}

seedScenarios().catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
});
