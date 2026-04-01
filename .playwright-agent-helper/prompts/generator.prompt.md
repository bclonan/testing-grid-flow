Use the Playwright generator agent for this repository.

Input:
- Read .playwright-agent-helper/test-plan.md.
- Use tests/agent.seed.spec.ts as the seed pattern.

Output:
- Generate or update Playwright tests under ./tests.
- Reuse fixtures and helpers that already exist in this package.
- Avoid brittle selectors and avoid hard waits.
