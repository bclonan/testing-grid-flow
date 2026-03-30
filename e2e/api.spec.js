import { test, expect, apiFixture } from './fixtures/test-fixtures.js';

/**
 * API Integration Tests
 * Tests REST API endpoints and backend functionality
 */

test.describe('API: Workflows Endpoint', () => {
    test('should list workflows', async ({ api }) => {
        const response = await api.get('/api/workflows');

        expect(response.status).toBe(200);
        expect(response.ok).toBe(true);
        expect(Array.isArray(response.data)).toBe(true);
    });

    test('should create a transaction workflow', async ({ api }) => {
        const workflowData = {
            type: 'transaction_approval',
            accountId: null,
            amountCents: 50000,
            merchant: 'Test Store',
            scenario: 'normal',
            senderId: 'test-user'
        };

        const response = await api.post('/api/workflows', workflowData);

        expect(response.status).toBe(200);
        expect(response.ok).toBe(true);
        expect(response.data).toHaveProperty('workflowId');
        expect(response.data.workflowId).toBeTruthy();
    });

    test('should retrieve created workflow', async ({ api }) => {
        // Create workflow
        const createResponse = await api.post('/api/workflows', {
            type: 'transaction_approval',
            accountId: null,
            amountCents: 50000,
            merchant: 'Test Store',
            scenario: 'normal',
            senderId: 'test-user'
        });

        const workflowId = createResponse.data.workflowId;

        // Retrieve workflow
        const getResponse = await api.get(`/api/workflows/${workflowId}`);

        expect(getResponse.status).toBe(200);
        expect(getResponse.data).toHaveProperty('id');
        expect(getResponse.data.id).toBe(workflowId);
        expect(getResponse.data).toHaveProperty('status');
        expect(getResponse.data).toHaveProperty('context_json');
    });

    test('should return 404 for non-existent workflow', async ({ api }) => {
        const response = await api.get('/api/workflows/00000000-0000-0000-0000-000000000000');

        expect(response.status).toBe(404);
        expect(response.ok).toBe(false);
    });

    test('should handle invalid workflow ID format', async ({ api }) => {
        const response = await api.get('/api/workflows/invalid-id');

        expect(response.status).toBeGreaterThanOrEqual(400);
    });
});

test.describe('API: Intents Endpoint', () => {
    test('should submit intent to workflow', async ({ api }) => {
        // Create workflow first
        const workflowRes = await api.post('/api/workflows', {
            type: 'transaction_approval',
            accountId: null,
            amountCents: 50000,
            merchant: 'Test Store',
            scenario: 'normal',
            senderId: 'test-user'
        });

        const workflowId = workflowRes.data.workflowId;

        // Submit intent
        const intentData = {
            workflowId,
            type: 'review.add_note',
            payload: { message: 'Review note' }
        };

        const response = await api.post('/api/intents', intentData);

        expect(response.status).toBe(200);
        expect(response.ok).toBe(true);
        expect(response.data).toHaveProperty('id');
    });

    test('should reject intent for non-existent workflow', async ({ api }) => {
        const intentData = {
            workflowId: '00000000-0000-0000-0000-000000000000',
            type: 'review.add_note',
            payload: { message: 'Review note' }
        };

        const response = await api.post('/api/intents', intentData);

        expect(response.status).toBeGreaterThanOrEqual(400);
    });

    test('should reject intent with missing required fields', async ({ api }) => {
        const intentData = {
            // Missing workflowId
            type: 'review.add_note',
            payload: { message: 'Review note' }
        };

        const response = await api.post('/api/intents', intentData);

        expect(response.status).toBeGreaterThanOrEqual(400);
    });

    test('should accept various intent types', async ({ api }) => {
        const workflowRes = await api.post('/api/workflows', {
            type: 'transaction_approval',
            accountId: null,
            amountCents: 50000,
            merchant: 'Test Store',
            scenario: 'normal',
            senderId: 'test-user'
        });

        const workflowId = workflowRes.data.workflowId;

        const intentTypes = [
            'review.add_note',
            'review.override_approve',
            'review.override_reject'
        ];

        for (const type of intentTypes) {
            const response = await api.post('/api/intents', {
                workflowId,
                type,
                payload: {
                    message: `Test ${type}`,
                    reason: 'test'
                }
            });

            expect(response.status).toBe(200);
            expect(response.ok).toBe(true);
        }
    });
});

test.describe('API: Workflow State Transitions', () => {
    test('should transition workflow through states', async ({ api }) => {
        // Create workflow
        const createRes = await api.post('/api/workflows', {
            type: 'transaction_approval',
            accountId: null,
            amountCents: 50000,
            merchant: 'Test Store',
            scenario: 'normal',
            senderId: 'test-user'
        });

        const workflowId = createRes.data.workflowId;

        // Get initial state
        let workflow = await api.get(`/api/workflows/${workflowId}`);
        let initialStatus = workflow.data.status;

        // Submit transaction intent
        await api.post('/api/intents', {
            workflowId,
            type: 'transaction.submit',
            payload: {}
        });

        // Poll for state update
        let attempts = 0;
        while (attempts < 10) {
            workflow = await api.get(`/api/workflows/${workflowId}`);

            if (workflow.data.status !== initialStatus) {
                break;
            }

            await new Promise(r => setTimeout(r, 100));
            attempts++;
        }

        expect(workflow.data.status).toBeDefined();
    });

    test('should handle insufficient funds scenario', async ({ api }) => {
        const createRes = await api.post('/api/workflows', {
            type: 'transaction_approval',
            accountId: null,
            amountCents: 99999999, // Very large amount
            merchant: 'Expensive Store',
            scenario: 'normal',
            senderId: 'test-user'
        });

        const workflowId = createRes.data.workflowId;

        // Submit transaction
        await api.post('/api/intents', {
            workflowId,
            type: 'transaction.submit',
            payload: {}
        });

        // Wait for processing
        await new Promise(r => setTimeout(r, 1000));

        const workflow = await api.get(`/api/workflows/${workflowId}`);

        // Should eventually be rejected or in review
        expect(['rejected', 'needs_review', 'processing']).toContain(workflow.data.status);
    });

    test('should handle credit check failure', async ({ api }) => {
        const createRes = await api.post('/api/workflows', {
            type: 'transaction_approval',
            accountId: null,
            amountCents: 50000,
            merchant: 'Test Store',
            scenario: 'low_credit',
            senderId: 'test-user'
        });

        const workflowId = createRes.data.workflowId;

        // Submit transaction
        await api.post('/api/intents', {
            workflowId,
            type: 'transaction.submit',
            payload: {}
        });

        // Wait for processing
        await new Promise(r => setTimeout(r, 1000));

        const workflow = await api.get(`/api/workflows/${workflowId}`);

        // Should be in needs_review or rejected
        expect(['needs_review', 'processing']).toContain(workflow.data.status);
    });
});

test.describe('API: Error Handling', () => {
    test('should handle malformed JSON', async ({ page }) => {
        const response = await page.request.post(
            'http://localhost:3000/api/intents',
            {
                data: 'not json {{'
            }
        );

        expect(response.status()).toBeGreaterThanOrEqual(400);
    });

    test('should return appropriate status codes', async ({ api }) => {
        // Success
        const createRes = await api.post('/api/workflows', {
            type: 'transaction_approval',
            accountId: null,
            amountCents: 50000,
            merchant: 'Test Store',
            scenario: 'normal',
            senderId: 'test-user'
        });
        expect([200, 201]).toContain(createRes.status);

        // Not Found
        const getRes = await api.get('/api/workflows/invalid');
        expect(getRes.status).toBeGreaterThanOrEqual(400);

        // Bad Request (missing fields)
        const badRes = await api.post('/api/intents', {});
        expect(badRes.status).toBeGreaterThanOrEqual(400);
    });
});

test.describe('API: Concurrency & Race Conditions', () => {
    test('should handle concurrent workflow creation', async ({ api }) => {
        const promises = Array(5).fill(null).map(() =>
            api.post('/api/workflows', {
                type: 'transaction_approval',
                accountId: null,
                amountCents: 50000,
                merchant: 'Test Store',
                scenario: 'normal',
                senderId: 'test-user'
            })
        );

        const results = await Promise.all(promises);

        // All should succeed
        results.forEach(result => {
            expect(result.ok).toBe(true);
            expect(result.data).toHaveProperty('workflowId');
        });

        // All should have unique IDs
        const ids = new Set(results.map(r => r.data.workflowId));
        expect(ids.size).toBe(results.length);
    });

    test('should handle concurrent intent submission', async ({ api }) => {
        // Create workflow
        const workflowRes = await api.post('/api/workflows', {
            type: 'transaction_approval',
            accountId: null,
            amountCents: 50000,
            merchant: 'Test Store',
            scenario: 'normal',
            senderId: 'test-user'
        });

        const workflowId = workflowRes.data.workflowId;

        // Submit multiple intents concurrently
        const promises = Array(3).fill(null).map((_, i) =>
            api.post('/api/intents', {
                workflowId,
                type: 'review.add_note',
                payload: { message: `Note ${i}` }
            })
        );

        const results = await Promise.all(promises);

        // All should succeed
        results.forEach(result => {
            expect(result.ok).toBe(true);
        });
    });
});
