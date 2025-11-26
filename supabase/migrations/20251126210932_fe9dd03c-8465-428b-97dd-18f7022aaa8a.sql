-- Add default values for completion behavior fields in existing widgets
UPDATE widgets 
SET config = jsonb_set(
  jsonb_set(
    jsonb_set(
      jsonb_set(
        config,
        '{completion_behavior}',
        '"keep"'
      ),
      '{completion_message}',
      '"Time''s up!"'
    ),
    '{completion_blink}',
    'false'
  ),
  '{completion_color}',
  '"#ff0000"'
)
WHERE type = 'timer' AND config->>'completion_behavior' IS NULL;