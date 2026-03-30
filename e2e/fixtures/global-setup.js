import { chromium } from '@playwright/test';
import fetch from 'node-fetch';

/**
 * Global Setup for Playwright Tests
 * Runs once before all tests begin
 */

const apiURL = process.env.API_URL || 'http://localhost:3000';
const maxRetries = 30;
const retryDelay = 1000;

async function waitForAPI() {
    console.log('🔍 Waiting for API to be ready...');

    for (let i = 0; i < maxRetries; i++) {
        try {
            const response = await fetch(`${apiURL}/api/workflows`, {
                timeout: 5000
            });

            if (response.ok) {
                console.log('✅ API is ready');
                return true;
            }
        } catch (error) {
            if (i < maxRetries - 1) {
                console.log(`⏳ API not ready yet (${i + 1}/${maxRetries}), retrying...`);
                await new Promise(r => setTimeout(r, retryDelay));
            }
        }
    }

    throw new Error(`API failed to start after ${maxRetries * retryDelay / 1000}s`);
}

async function seedTestData() {
    console.log('🌱 Seeding test data...');

    try {
        // Create test workflow
        const workflowRes = await fetch(`${apiURL}/api/workflows`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                type: 'transaction_approval',
                accountId: null,
                amountCents: 50000,
                merchant: 'Test Merchant',
                scenario: 'normal',
                senderId: 'test-setup'
            })
        });

        if (!workflowRes.ok) {
            console.warn('⚠️ Failed to seed test workflow');
        } else {
            console.log('✅ Test data seeded');
        }
    } catch (error) {
        console.warn('⚠️ Could not seed test data:', error.message);
    }
}

export default async function globalSetup(config) {
    console.log('\n========== PLAYWRIGHT GLOBAL SETUP ==========\n');

    try {
        // Wait for API to be ready
        await waitForAPI();

        // Seed test data
        await seedTestData();

        console.log('\n========== SETUP COMPLETE ==========\n');
    } catch (error) {
        console.error('❌ Global setup failed:', error);
        process.exit(1);
    }
}
