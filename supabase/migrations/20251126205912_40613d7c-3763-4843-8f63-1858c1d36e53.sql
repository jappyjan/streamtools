-- Add timer state fields to existing widget configs
UPDATE widgets 
SET config = jsonb_set(
  jsonb_set(
    jsonb_set(
      config,
      '{start_timestamp}',
      'null'
    ),
    '{is_running}',
    'false'
  ),
  '{current_time}',
  (config->>'duration')::text::jsonb
)
WHERE type = 'timer' AND config->>'start_timestamp' IS NULL;