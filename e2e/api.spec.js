import { test, expect } from './fixtures/test-fixtures.js';

async function waitFor(predicate, timeoutMs = 15000, intervalMs = 500) {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
        const value = await predicate();
        if (value) return value;
        await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    throw new Error(`Timed out after ${timeoutMs}ms`);
}

test.describe('API: Current Runtime Endpoints', () => {
    test('should list workflows', async ({ api }) => {
        const response = await api.get('/api/workflows');
        expect(response.status).toBe(200);
        expect(response.ok).toBe(true);
        expect(Array.isArray(response.data)).toBe(true);
    });

    test('should create and retrieve a transaction workflow', async ({ workflow }) => {
        const workflowId = await workflow.create({ merchant: 'Fixture Merchant', amountCents: 12345 });
        expect(workflowId).toBeTruthy();

        const fetched = await workflow.get(workflowId);
        expect(fetched.id).toBe(workflowId);
        expect(fetched.context_json.merchant).toBe('Fixture Merchant');
    });

    test('should expose deterministic launch affordances for ops and customer', async ({ api, workflow }) => {
        const workflowId = await workflow.create({ merchant: 'Needs Review', scenario: 'low_credit', amountCents: 2500 });

        const reviewWorkflow = await waitFor(async () => {
            const current = await workflow.get(workflowId);
            return current.status === 'needs_review' ? current : null;
        });
        expect(reviewWorkflow.status).toBe('needs_review');

        const customerSurface = await api.get(`/api/workflows/${workflowId}/affordances?observerId=customer-ui&observerRole=customer`);
        const opsSurface = await api.get(`/api/workflows/${workflowId}/affordances?observerId=ops-ui&observerRole=ops&includeHistory=true`);

        expect(customerSurface.ok).toBe(true);
        expect(opsSurface.ok).toBe(true);
        expect(Array.isArray(customerSurface.data.intentSurface.intents)).toBe(true);
        expect(customerSurface.data.intentSurface.intents.length).toBe(0);
        expect(opsSurface.data.intentSurface.intents.some((intent) => intent.intentKey === 'review.add_note')).toBe(true);
        expect(opsSurface.data.intentSurface.intents.some((intent) => intent.intentKey === 'review.override_approve')).toBe(true);
        expect(opsSurface.data.intentSurface.intents[0].execution.href).toContain(`/api/workflows/${workflowId}/intents/`);
    });

    test('should execute production launch intents through the canonical runtime', async ({ api, workflow }) => {
        const workflowId = await workflow.create({ merchant: 'Launch Review', scenario: 'low_credit', amountCents: 5400 });

        await waitFor(async () => {
            const current = await workflow.get(workflowId);
            return current.status === 'needs_review' ? current : null;
        });

        const noteResponse = await workflow.submitIntent(workflowId, {
            type: 'review.add_note',
            inputs: { message: 'Playwright note from deterministic surface' }
        });
        expect(noteResponse.intentId).toBeTruthy();

        const approveResponse = await workflow.submitIntent(workflowId, {
            type: 'review.override_approve',
            inputs: { reason: 'Approved during Playwright validation' }
        });
        expect(approveResponse.intentId).toBeTruthy();

        const approved = await waitFor(async () => {
            const current = await workflow.get(workflowId);
            return current.status === 'approved' ? current : null;
        });
        expect(approved.context_json.approval.status).toBe('approved');
        expect(approved.context_json.approval.reason).toContain('Playwright');
    });

    test('should expose session-kernel affordances with observer-relative intent differences', async ({ api }) => {
        const created = await api.post('/api/session-kernel/sessions', {
            name: 'Playwright approval session',
            request: {
                customerName: 'Taylor',
                merchant: 'Acme Supplies',
                amountCents: 9900,
                requestText: 'Please approve this request.'
            },
            participants: [
                { observerId: 'customer-1', role: 'customer', displayName: 'Customer Observer' },
                { observerId: 'ops-1', role: 'ops', displayName: 'Ops Observer' }
            ]
        });

        expect(created.status).toBe(201);
        const sessionId = created.data.workflowId;

        const customer = await api.get(`/api/workflows/${sessionId}/affordances?observerId=customer-1&includeHistory=true`);
        const ops = await api.get(`/api/workflows/${sessionId}/affordances?observerId=ops-1&includeHistory=true`);

        expect(customer.ok).toBe(true);
        expect(ops.ok).toBe(true);
        expect(customer.data.projection.screen.id).toBe('customer-request');
        expect(ops.data.projection.screen.id).toBe('ops-review');
        expect(customer.data.intentSurface.intents.some((intent) => intent.intentKey === 'session.approval.request_info')).toBe(false);
        expect(ops.data.intentSurface.intents.some((intent) => intent.intentKey === 'session.approval.request_info')).toBe(true);
    });

    test('should handle concurrent transaction creation', async ({ api, workflow }) => {
        const accountId = await workflow.getAccountId();
        const results = await Promise.all(
            Array.from({ length: 4 }, (_, index) => api.post('/api/transactions', {
                accountId,
                amount: 10 + index,
                merchant: `Concurrent Merchant ${index}`,
                scenario: 'normal',
                senderId: `concurrent-${index}`
            }))
        );

        results.forEach((result) => {
            expect(result.ok).toBe(true);
            expect(result.data.workflowId).toBeTruthy();
        });
        const ids = new Set(results.map((result) => result.data.workflowId));
        expect(ids.size).toBe(results.length);
    });

    test('should return errors for invalid workflow ids', async ({ api }) => {
        const invalid = await api.get('/api/workflows/not-a-uuid');
        expect(invalid.status).toBeGreaterThanOrEqual(400);

        const missing = await api.get('/api/workflows/00000000-0000-0000-0000-000000000000');
        expect(missing.status).toBe(404);
    });
});
