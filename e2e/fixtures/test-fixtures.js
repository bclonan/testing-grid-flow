import { test as base, expect } from '@playwright/test';
import fetch from 'node-fetch';

/**
 * Custom fixtures for Runtime Grid tests
 * Provides utilities for API calls, workflow creation, etc.
 */

const apiURL = process.env.API_URL || 'http://localhost:3000';

/**
 * API Helper Fixture
 * Provides methods for making API calls
 */
export const apiFixture = base.extend({
    api: async ({ }, use) => {
        const api = {
            async request(method, path, body = null) {
                const options = {
                    method,
                    headers: { 'Content-Type': 'application/json' }
                };

                if (body) {
                    options.body = JSON.stringify(body);
                }

                const response = await fetch(`${apiURL}${path}`, options);

                return {
                    status: response.status,
                    ok: response.ok,
                    data: await response.json().catch(() => null)
                };
            },

            get(path) {
                return this.request('GET', path);
            },

            post(path, body) {
                return this.request('POST', path, body);
            },

            put(path, body) {
                return this.request('PUT', path, body);
            },

            delete(path) {
                return this.request('DELETE', path);
            }
        };

        await use(api);
    }
});

/**
 * Workflow Helper Fixture
 * Provides utilities for creating and managing workflows
 */
export const workflowFixture = apiFixture.extend({
    workflow: async ({ api }, use) => {
        const workflows = [];

        const workflowHelper = {
            async create(options = {}) {
                const body = {
                    type: options.type || 'transaction_approval',
                    accountId: options.accountId || null,
                    amountCents: options.amountCents || 50000,
                    merchant: options.merchant || 'Test Merchant',
                    scenario: options.scenario || 'normal',
                    senderId: options.senderId || 'test-user'
                };

                const response = await api.post('/api/workflows', body);

                if (!response.ok) {
                    throw new Error(`Failed to create workflow: ${response.data?.error}`);
                }

                const workflowId = response.data.workflowId;
                workflows.push(workflowId);

                return workflowId;
            },

            async get(workflowId) {
                const response = await api.get(`/api/workflows/${workflowId}`);
                if (!response.ok) {
                    throw new Error(`Failed to fetch workflow: ${response.data?.error}`);
                }
                return response.data;
            },

            async list() {
                const response = await api.get('/api/workflows');
                if (!response.ok) {
                    throw new Error(`Failed to list workflows: ${response.data?.error}`);
                }
                return response.data;
            },

            async submitIntent(workflowId, intent) {
                const body = {
                    workflowId,
                    type: intent.type,
                    payload: intent.payload || {}
                };

                const response = await api.post('/api/intents', body);

                if (!response.ok) {
                    throw new Error(`Failed to submit intent: ${response.data?.error}`);
                }

                return response.data;
            },

            async waitForStatus(workflowId, expectedStatus, maxWaitMs = 10000) {
                const startTime = Date.now();

                while (Date.now() - startTime < maxWaitMs) {
                    const workflow = await this.get(workflowId);

                    if (workflow.status === expectedStatus) {
                        return workflow;
                    }

                    await new Promise(r => setTimeout(r, 500));
                }

                throw new Error(`Workflow did not reach status "${expectedStatus}" within ${maxWaitMs}ms`);
            }
        };

        await use(workflowHelper);

        // Cleanup: delete created workflows (if needed)
        console.log(`✓ Created ${workflows.length} test workflows`);
    }
});

export { expect };
export const test = workflowFixture;
