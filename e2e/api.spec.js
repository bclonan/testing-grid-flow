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

    test('should support connection-scoped observers and participant-addressed execution on the same session id', async ({ api }) => {
        const created = await api.post('/api/session-kernel/sessions', {
            name: 'Connection scoped session',
            request: {
                customerName: 'Jordan',
                merchant: 'Northwind',
                amountCents: 4200,
                requestText: 'Please review this expense.'
            },
            participants: [
                { observerId: 'customer-1', role: 'customer', displayName: 'Customer Observer' },
                { observerId: 'ops-1', role: 'ops', displayName: 'Ops Observer' }
            ]
        });

        expect(created.status).toBe(201);
        const sessionId = created.data.workflowId;

        const participants = await api.get(`/api/session-kernel/sessions/${sessionId}/participants`);
        expect(participants.ok).toBe(true);
        const customerParticipant = participants.data.participants.find((participant) => participant.observer_id === 'customer-1');
        const opsParticipant = participants.data.participants.find((participant) => participant.observer_id === 'ops-1');
        expect(customerParticipant?.id).toBeTruthy();
        expect(opsParticipant?.id).toBeTruthy();

        const connection = await api.post(`/api/session-kernel/sessions/${sessionId}/subscriptions`, {
            observerId: 'customer-1',
            observerRole: 'customer',
            connectionId: 'playwright-customer-tab',
            view: 'customer-shell',
            transport: 'sse'
        });
        expect(connection.status).toBe(201);
        expect(connection.data.connection_id).toBe('playwright-customer-tab');
        expect(connection.data.participant_id).toBe(customerParticipant.id);

        const recovered = await api.get(`/api/session-kernel/sessions/${sessionId}/observe?connectionId=playwright-customer-tab&view=customer-shell`);
        expect(recovered.ok).toBe(true);
        expect(recovered.data.observerId).toBe('customer-1');
        expect(recovered.data.intentSurface.observer.participantId).toBe(customerParticipant.id);
        expect(recovered.data.projection.screen.id).toBe('customer-request');

        const anonymous = await api.get(`/api/session-kernel/sessions/${sessionId}/observe?connectionId=public-wallboard&view=wallboard`);
        expect(anonymous.ok).toBe(true);
        expect(anonymous.data.intentSurface.intents).toEqual([]);
        expect(anonymous.data.intentSurface.observer.observerKind).toBe('connection');

        const requestInfo = await api.post(`/api/session-kernel/sessions/${sessionId}/intents/session.approval.request_info`, {
            participantId: opsParticipant.id,
            inputs: {
                question: 'What project is this for?',
                internalNote: 'Validate business context'
            }
        });
        expect(requestInfo.status).toBe(202);
        expect(requestInfo.data.intentId).toBeTruthy();

        const customerWaiting = await waitFor(async () => {
            const snapshot = await api.get(`/api/session-kernel/sessions/${sessionId}/observe?connectionId=playwright-customer-tab&view=customer-shell`);
            return snapshot.data?.projection?.summary?.status === 'waiting_for_customer' ? snapshot.data : null;
        });
        expect(customerWaiting.intentSurface.intents.some((intent) => intent.intentKey === 'session.approval.provide_info')).toBe(true);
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

    test('should create idempotent machine runs and expose observer-friendly machine payloads', async ({ api }) => {
        const idempotencyKey = `playwright-machine-${Date.now()}`;
        const first = await api.post('/api/machines/runs', {
            machineId: 'playwright-machine',
            scopeKey: 'playwright/tests',
            templateId: 'api-file-session-broadcast',
            name: 'Playwright machine run',
            input: 'health check',
            idempotencyKey
        });
        expect(first.status).toBe(202);
        expect(first.data.workflowId).toBeTruthy();

        const second = await api.post('/api/machines/runs', {
            machineId: 'playwright-machine',
            scopeKey: 'playwright/tests',
            templateId: 'api-file-session-broadcast',
            name: 'Playwright machine run',
            input: 'health check',
            idempotencyKey
        });
        expect(second.status).toBe(200);
        expect(second.data.reused).toBe(true);
        expect(second.data.workflowId).toBe(first.data.workflowId);

        const completed = await waitFor(async () => {
            const current = await api.get(`/api/workflows/${first.data.workflowId}`);
            return current.data?.status === 'completed' ? current.data : null;
        });
        expect(completed.status).toBe('completed');

        const observe = await api.get(`/api/machines/runs/${first.data.workflowId}/observe?observerId=machine-panel&observerRole=machine`);
        expect(observe.ok).toBe(true);
        expect(observe.data.resourceKind).toBe('machine_run');
        expect(observe.data.projection.machine.machineRunKey).toBe(idempotencyKey);

        const affordances = await api.get(`/api/machines/runs/${first.data.workflowId}/affordances?observerId=machine-panel&observerRole=machine&includeHistory=true`);
        expect(affordances.ok).toBe(true);
        expect(affordances.data.projection.machine.machineRunKey).toBe(idempotencyKey);
    });

    test('should return errors for invalid workflow ids', async ({ api }) => {
        const invalid = await api.get('/api/workflows/not-a-uuid');
        expect(invalid.status).toBeGreaterThanOrEqual(400);

        const missing = await api.get('/api/workflows/00000000-0000-0000-0000-000000000000');
        expect(missing.status).toBe(404);
    });
});
