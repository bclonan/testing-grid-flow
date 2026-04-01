Use the Playwright healer agent for this repository.

Goal:
- Run the Playwright suite in this package and repair failing tests without changing business intent.

Guardrails:
- Keep assertions meaningful.
- Prefer better setup, locators, and waiting strategy over weakening tests.
- Summarize what changed and why.
