# Complete Guide

The previous version of this file had drifted away from the actual stack and ports.

Use these documents instead:

- [README.md](README.md)
- [docs/LOCAL_SETUP_AND_EXTENSION.md](docs/LOCAL_SETUP_AND_EXTENSION.md)
- [docs/API_REFERENCE.md](docs/API_REFERENCE.md)
- [docs/BUILDER_TRANSFORMS.md](docs/BUILDER_TRANSFORMS.md)
- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)

## Current reality

- Docs site runs on `3003`
- AI Task Bot is at `http://localhost:3003/ai-task-bot.html`
- Workflow Builder is at `http://localhost:3004`
- The AI Task Bot launches chains through `POST /api/builder/run`
- Builder chains now support `variables`, `references`, `docs`, `metadata`, `parallel.group`, and `context.merge`

## Start and verify

```powershell
.\START.ps1
node scripts/api-smoke-test.js
```
