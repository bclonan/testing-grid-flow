import fetch from 'node-fetch';

const apiURL = process.env.API_URL || 'http://localhost:3000';
const maxRetries = 30;
const retryDelay = 1000;

async function waitForAPI() {
    console.log('\n========== PLAYWRIGHT GLOBAL SETUP ==========\n');
    console.log('Waiting for API to be ready...');

    for (let i = 0; i < maxRetries; i++) {
        try {
            const response = await fetch(`${apiURL}/health`, { timeout: 5000 });
            if (response.ok) {
                console.log('API is ready');
                return;
            }
        } catch {
            // retry below
        }
        if (i < maxRetries - 1) {
            await new Promise((resolve) => setTimeout(resolve, retryDelay));
        }
    }

    throw new Error(`API failed to start after ${maxRetries * retryDelay / 1000}s`);
}

async function seedTestData() {
    console.log('Seeding test data...');
    try {
        const accountsRes = await fetch(`${apiURL}/api/accounts`);
        const accounts = await accountsRes.json();
        const accountId = accounts?.[0]?.id;
        if (!accountId) {
            console.warn('No account available for seed data');
            return;
        }

        const workflowRes = await fetch(`${apiURL}/api/transactions`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                accountId,
                amount: 500,
                merchant: 'Playwright Seed Merchant',
                scenario: 'normal',
                senderId: 'test-setup'
            })
        });

        if (!workflowRes.ok) {
            console.warn('Failed to seed test workflow');
        } else {
            console.log('Test data seeded');
        }
    } catch (error) {
        console.warn('Could not seed test data:', error.message);
    }
}

export default async function globalSetup() {
    await waitForAPI();
    await seedTestData();
    console.log('\n========== SETUP COMPLETE ==========\n');
}
