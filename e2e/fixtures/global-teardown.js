/**
 * Global Teardown for Playwright Tests
 * Runs once after all tests complete
 */

export default async function globalTeardown(config) {
    console.log('\n========== PLAYWRIGHT GLOBAL TEARDOWN ==========\n');

    // Cleanup can go here if needed
    // For now, just verify tests are complete

    console.log('✅ Tests completed, cleaning up...\n');
}
