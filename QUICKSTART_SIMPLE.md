# Quick Start

Use this if you want the shortest path to a working local stack.

## Start

```powershell
.\START.ps1
```

Or:

```powershell
cd infra
docker compose up -d --build
```

## Open

- `http://localhost:3003/ai-task-bot.html`
- `http://localhost:3004`
- `http://localhost:3000/health`

## Verify

```powershell
node scripts/api-smoke-test.js
```

## Stop

```powershell
.\STOP.ps1
```

## Canonical docs

- [README.md](README.md)
- [docs/LOCAL_SETUP_AND_EXTENSION.md](docs/LOCAL_SETUP_AND_EXTENSION.md)
