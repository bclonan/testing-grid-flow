INSERT INTO accounts (id, name, email, balance_cents, credit_score)
VALUES
  ('11111111-1111-1111-1111-111111111111', 'Avery Chen', 'avery@example.com', 250000, 740),
  ('22222222-2222-2222-2222-222222222222', 'Jordan Banks', 'jordan@example.com', 65000, 615),
  ('33333333-3333-3333-3333-333333333333', 'Morgan Lee', 'morgan@example.com', 120000, 560)
ON CONFLICT (id) DO NOTHING;

INSERT INTO grid_dictionary (key, kind, x, y, z, channel, version)
VALUES
  ('transaction.submit', 'intent_type', 1, 1, 0, 'R', 'v1'),
  ('credit_check', 'intent_type', 2, 3, 0, 'G', 'v1'),
  ('balance_check', 'intent_type', 5, 8, 0, 'B', 'v1'),
  ('approved', 'status', 13, 4, 0, 'G', 'v1'),
  ('needs_review', 'status', 7, 11, 0, 'D', 'v1'),
  ('schedule_slot', 'schedule_slot', 5, 9, 1, 'D', 'v1')
ON CONFLICT (key) DO NOTHING;

INSERT INTO grid_regions (name, grid_id, x, y, z, w, h, role, version)
VALUES
  ('transaction_status', 'base-100x100', 1, 1, 0, 5, 5, 'status', 'v1'),
  ('transaction_timeline', 'base-100x100', 8, 13, 0, 10, 10, 'timeline', 'v1'),
  ('schedule_meta', 'base-100x100', 5, 9, 1, 8, 8, 'schedule', 'v1')
ON CONFLICT (name) DO NOTHING;

INSERT INTO grid_projection_manifests (artifact_type, source_region_ids, projection_type, version)
SELECT 'workflow.summary', to_jsonb(ARRAY[id]::uuid[]), 'json', 'v1'
FROM grid_regions WHERE name='transaction_status'
ON CONFLICT DO NOTHING;
