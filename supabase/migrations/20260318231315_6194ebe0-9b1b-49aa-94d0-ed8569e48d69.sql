
-- Add label column to twitch_connections
ALTER TABLE public.twitch_connections ADD COLUMN IF NOT EXISTS label text NOT NULL DEFAULT 'primary';

-- Drop existing unique constraint on user_id (try common names)
ALTER TABLE public.twitch_connections DROP CONSTRAINT IF EXISTS twitch_connections_user_id_key;

-- Add new unique constraints
ALTER TABLE public.twitch_connections ADD CONSTRAINT twitch_connections_user_id_twitch_user_id_key UNIQUE (user_id, twitch_user_id);
ALTER TABLE public.twitch_connections ADD CONSTRAINT twitch_connections_user_id_label_key UNIQUE (user_id, label);
