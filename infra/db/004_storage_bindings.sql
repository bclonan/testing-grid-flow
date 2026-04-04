CREATE TABLE IF NOT EXISTS storage_bindings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  binding_key TEXT NOT NULL UNIQUE,
  storage_key TEXT NOT NULL,
  storage_workflow_id UUID NULL REFERENCES workflows(id) ON DELETE CASCADE,
  binding_workflow_id UUID NULL REFERENCES workflows(id) ON DELETE SET NULL,
  name TEXT NOT NULL DEFAULT '',
  access_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  metadata_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_storage_bindings_binding_key ON storage_bindings(binding_key);
CREATE INDEX IF NOT EXISTS idx_storage_bindings_storage_key ON storage_bindings(storage_key, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_storage_bindings_storage_workflow_id ON storage_bindings(storage_workflow_id);
CREATE INDEX IF NOT EXISTS idx_storage_bindings_binding_workflow_id ON storage_bindings(binding_workflow_id);
