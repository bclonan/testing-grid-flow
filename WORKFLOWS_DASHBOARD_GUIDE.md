# ⚡ Live Workflows Dashboard Guide

**Available at:** http://localhost:3003/workflows.html

## Overview

The Live Workflows Dashboard provides real-time monitoring, management, and creation of workflows in the system. It connects directly to the API to display active workflows, their status, and processing history.

## Features

### 📊 Real-Time Statistics
- **Total Workflows** - Count of all workflows in system
- **Processing** - Currently active workflows
- **Completed** - Successfully finished workflows
- **Failed** - Workflows that encountered errors

Statistics update automatically every 5 seconds.

### 📋 Workflow List
Each workflow card shows:
- **Summary** - High-level description of the workflow
- **ID** - Unique identifier
- **Status badge** - Color-coded status (Processing/Completed/Failed/Pending)
- **Created/Updated timestamps** - When the workflow was created and last modified
- **Head Commits** - Number of state changes
- **Context info** - Associated account, amount, merchant details
- **Action buttons** - Interact with the workflow

### 🔍 Search & Filter
- Real-time search by workflow ID or summary
- Results update as you type
- Case-insensitive matching

### 🔄 Auto-Refresh
Workflows automatically refresh every 5 seconds to show latest status.

Manual refresh available via **🔄 Refresh** button.

### ➕ Create Test Task
Click **+ Create Test Task** to open the task creation dialog.

**Required fields:**
- **Account ID** - UUID of the account (default: test account)
- **Amount** - Transaction amount in dollars
- **Merchant** - Name of merchant
- **Scenario** - Processing scenario:
  - `standard` - Normal processing
  - `delayed_credit` - Credit check takes longer
  - `low_credit` - Triggers manual review requirement

**Example:**
```
Account ID: 11111111-1111-1111-1111-111111111111
Amount: 150.50
Merchant: Amazon.com
Scenario: standard
```

After submission, the task appears in the workflow list and begins processing.

### 📋 Workflow Details
Click **📋 Details** on any workflow to see:
- Complete workflow object as JSON
- Full context and metadata
- Current state information

### 📊 Timeline View
Click **📊 Timeline** on any workflow to see:
- Workflow creation timestamp
- Current status
- Head commit count
- Event timeline (when available)

### ✓ Approve Workflow
Click **✓ Approve** to manually approve a pending workflow.

Only available for workflows in `processing` status.

### ✗ Reject Workflow
Click **✗ Reject** to manually reject a pending workflow.

Only available for workflows in `processing` status.

## How It Works

```
User Interface (workflows.html)
    ↓
Fetch /api/workflows (JSON array)
    ↓
Display in real-time dashboard
    ↓
Auto-refresh every 5 seconds
    ↓
Allow user actions (create, approve, reject)
    ↓
Send requests to /api/transactions, /api/workflows/:id/manual-approve, etc.
```

## API Integration

Behind the scenes, the dashboard uses these endpoints:

| Method | Endpoint | Purpose |
|--------|----------|---------|
| GET | `/api/workflows` | Fetch all workflows |
| GET | `/api/workflows/:id` | Get workflow details |
| POST | `/api/transactions` | Create transaction workflow |
| POST | `/api/workflows/:id/manual-approve` | Approve workflow |
| POST | `/api/workflows/:id/manual-reject` | Reject workflow |

## Workflow Status Guide

### 🔵 Processing
- Workflow is actively being processed
- Intents are being executed
- Status may change to Completed or Failed
- Actions available: Approve, Reject

### 🟢 Completed
- Workflow finished successfully
- All intents processed
- No more actions available

### 🔴 Failed
- Workflow encountered an error
- Processing stopped
- No more actions available

### 🟡 Pending
- Workflow created but not started
- Waiting for processing to begin
- Rare status in normal operation

## Example Workflow

1. **Create task** with Account: `11111111-1111-1111-1111-111111111111`, Amount: `$100`
2. **Dashboard updates** showing new workflow in `processing` status
3. **Worker processes** intents:
   - `transaction.submit` → checks account exists
   - `credit_check.requested` → validates credit score
   - `balance_check.requested` → verifies sufficient funds
4. **Workflow completes** with status `completed`
5. **Stats update** - Completed count increases

## Tips & Tricks

### Monitor High-Volume Processing
With auto-refresh every 5 seconds, you can see workflows being created and processed in real-time.

### Create Multiple Tasks
Submit several transactions quickly to see parallel processing.

### Test Scenarios
Try different scenario types (standard, delayed_credit, low_credit) to see different processing paths.

### Check for Errors
Failed workflows will show in red with `FAILED` badge. Click Details to see error information.

### Bulk Operations
You can manually approve/reject workflows one at a time using the dashboard buttons.

## Troubleshooting

### No workflows showing
1. Click **+ Create Test Task** to create a sample workflow
2. Wait 1-2 seconds for it to appear
3. Check browser console for any errors (F12)

### Refresh not working
1. Click **🔄 Refresh** button
2. Check that API is running: `docker compose ps` should show `api-1` as `Up`
3. Check API health: http://localhost:3000/api/workflows

### Create task fails
1. Verify all fields are filled with valid data
2. Account ID must be a valid UUID format
3. Amount must be greater than 0
4. Check browser console for specific error message

### Performance is slow
1. If many workflows exist, search to filter them
2. The dashboard handles 100+ workflows smoothly
3. Auto-refresh every 5 seconds - adjust if needed

## Connected Pages

- **Main Hub:** http://localhost:3003/
- **Customer App:** http://localhost:3001/
- **Bank Ops:** http://localhost:3002/
- **Workflow Builder:** http://localhost:3004/
- **API Endpoints:** http://localhost:3000/api/

## Next Steps

1. ✅ Open the dashboard: http://localhost:3003/workflows.html
2. ✅ Create a test task
3. ✅ Watch it process in real-time
4. ✅ Test approve/reject functionality
5. ✅ Explore other connected apps from the hub

---

**Status:** ⚡ Live Workflows Dashboard fully operational and ready to use!

