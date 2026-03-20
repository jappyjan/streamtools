
-- Atomic RPC to increment a user's chat count in widget config's streamChatCounts JSONB field
-- and append to recentChatHistory, avoiding read-modify-write race conditions.
CREATE OR REPLACE FUNCTION public.increment_chat_count(
  p_widget_id uuid,
  p_chatter_id text,
  p_chat_entry jsonb
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_current_count integer;
  v_max_history integer;
  v_config jsonb;
BEGIN
  -- Lock the row to prevent concurrent modifications
  SELECT config INTO v_config FROM widgets WHERE id = p_widget_id FOR UPDATE;
  
  IF v_config IS NULL THEN
    RETURN 0;
  END IF;
  
  -- Increment chat count atomically
  v_current_count := COALESCE((v_config->'streamChatCounts'->>p_chatter_id)::integer, 0) + 1;
  v_config := jsonb_set(
    v_config,
    ARRAY['streamChatCounts', p_chatter_id],
    to_jsonb(v_current_count)
  );
  
  -- Append to recentChatHistory
  IF v_config->'recentChatHistory' IS NULL THEN
    v_config := jsonb_set(v_config, '{recentChatHistory}', '[]'::jsonb);
  END IF;
  v_config := jsonb_set(
    v_config,
    '{recentChatHistory}',
    (v_config->'recentChatHistory') || p_chat_entry
  );
  
  -- Trim history to max 50 entries (safe upper bound)
  v_max_history := 50;
  IF jsonb_array_length(v_config->'recentChatHistory') > v_max_history THEN
    v_config := jsonb_set(
      v_config,
      '{recentChatHistory}',
      (SELECT jsonb_agg(elem) FROM (
        SELECT elem FROM jsonb_array_elements(v_config->'recentChatHistory') AS elem
        ORDER BY (elem->>'timestamp')::bigint DESC
        LIMIT v_max_history
      ) sub)
    );
  END IF;
  
  UPDATE widgets SET config = v_config WHERE id = p_widget_id;
  
  RETURN v_current_count;
END;
$$;
