CREATE TABLE IF NOT EXISTS session_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  observer_id TEXT NOT NULL,
  role TEXT NOT NULL,
  display_name TEXT NOT NULL,
  policy_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workflow_id, observer_id)
);
CREATE INDEX IF NOT EXISTS idx_session_participants_workflow_role ON session_participants(workflow_id, role);

CREATE TABLE IF NOT EXISTS session_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  observer_id TEXT NOT NULL,
  transport TEXT NOT NULL DEFAULT 'sse',
  screen_id TEXT NULL,
  last_event_id BIGINT NULL,
  last_projection_hash TEXT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (workflow_id, observer_id, transport)
);
CREATE INDEX IF NOT EXISTS idx_session_subscriptions_workflow_observer ON session_subscriptions(workflow_id, observer_id);

CREATE TABLE IF NOT EXISTS session_receipts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  intent_id UUID NULL REFERENCES intents(id) ON DELETE SET NULL,
  observer_id TEXT NOT NULL,
  action_key TEXT NOT NULL,
  state_hash TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_session_receipts_workflow_created ON session_receipts(workflow_id, created_at DESC);

CREATE TABLE IF NOT EXISTS session_checkpoints (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workflow_id UUID NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
  head_id UUID NULL REFERENCES heads(id) ON DELETE SET NULL,
  label TEXT NOT NULL,
  state_hash TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_session_checkpoints_workflow_created ON session_checkpoints(workflow_id, created_at DESC);
