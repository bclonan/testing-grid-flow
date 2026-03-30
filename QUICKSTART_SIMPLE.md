# 🚀 Quick Start - 30 Seconds to Running

## Option 1: Automated (Recommended) ✅ **EASIEST**

```powershell
# In project root, run:
.\START.ps1
```

That's it! The script will:
1. ✅ Start Docker containers (database, Redis)
2. ✅ Start API server (port 3000)
3. ✅ Start docs site (port 8080)
4. ✅ Start worker (background tasks)
5. ✅ Open 3 new Windows automatically
6. ✅ Show you the URLs when ready

**When you see green checkmarks, open:**
```
http://localhost:8080/ai-task-bot.html
```

**To stop everything:**
```powershell
.\STOP.ps1
```

---

## Option 2: Manual (4 Terminal Windows) 

If you prefer to see what's happening in each service:

**Terminal 1 - Docker (Database & Redis)**
```powershell
cd infra
docker compose up --build
```
Wait for: `✅ database is healthy`

**Terminal 2 - API Service**
```powershell
cd apps/api
npm install
npm start
```
Wait for: `Server is running on port 3000`

**Terminal 3 - Documentation Site**
```powershell
cd apps/docs-site
npm install
npm start
```
Wait for: `Server is running on port 8080`

**Terminal 4 - Worker (Optional)**
```powershell
cd apps/worker
npm install
npm start
```

---

## ✅ Verify It's Working

```powershell
# Quick health check
curl http://localhost:3000/health

# Should show:
# {"status":"ok"}
```

---

## 🌐 Open the UI

```
http://localhost:8080/ai-task-bot.html
```

---

## 🎯 First Task (2 minutes)

1. **Select AI Helpers**: Click checkboxes
   - ☑ Code Analyzer
   - ☑ AI Suggester

2. **Describe Task**:
   ```
   Analyze the API module for performance issues
   ```

3. **Click: Launch Task**

4. **Watch**: Messages appear in real-time

---

## 🐛 Troubleshooting

| Problem | Solution |
|---------|----------|
| **Port already in use** | `.\STOP.ps1` then `.\START.ps1` |
| **Docker not running** | Start Docker Desktop first |
| **npm install fails** | Delete `node_modules`, retry |
| **Database errors** | `docker compose down -v && .\START.ps1` |
| **Services won't start** | Check no terminals are stuck |

---

## 📊 Service Status

```powershell
# See all running containers
docker compose ps

# View logs for database
docker compose logs db

# View all logs
docker compose logs -f
```

---

## 🎓 What You Get

- **API**: REST + SSE streaming (http://localhost:3000)
- **Docs**: Files & UI (http://localhost:8080)
- **Database**: PostgreSQL with seed data
- **Cache**: Redis for performance
- **Worker**: Background task processor

---

## 📚 Next Steps

1. ✅ Run `.\START.ps1`
2. ✅ Open http://localhost:8080/ai-task-bot.html
3. ✅ Launch first task
4. 📖 Read [docs/AI_TASK_BOT_QUICKSTART.md](docs/AI_TASK_BOT_QUICKSTART.md)
5. 🏗️ Explore [docs/MULTI_CHANNEL_SUBSCRIBERS.md](docs/MULTI_CHANNEL_SUBSCRIBERS.md)

---

**That's it! You're ready to go. 🚀**
