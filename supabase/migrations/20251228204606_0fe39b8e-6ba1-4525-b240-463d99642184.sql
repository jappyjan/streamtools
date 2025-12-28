-- Create twitch_connections table to store OAuth tokens and app credentials per user
CREATE TABLE public.twitch_connections (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  twitch_user_id TEXT,
  twitch_username TEXT,
  client_id TEXT NOT NULL,
  client_secret TEXT NOT NULL,
  access_token TEXT,
  refresh_token TEXT,
  token_expires_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(user_id)
);

-- Enable RLS
ALTER TABLE public.twitch_connections ENABLE ROW LEVEL SECURITY;

-- Users can only view their own connection
CREATE POLICY "Users can view their own twitch connection"
ON public.twitch_connections
FOR SELECT
USING (auth.uid() = user_id);

-- Users can create their own connection
CREATE POLICY "Users can create their own twitch connection"
ON public.twitch_connections
FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- Users can update their own connection
CREATE POLICY "Users can update their own twitch connection"
ON public.twitch_connections
FOR UPDATE
USING (auth.uid() = user_id);

-- Users can delete their own connection
CREATE POLICY "Users can delete their own twitch connection"
ON public.twitch_connections
FOR DELETE
USING (auth.uid() = user_id);

-- Add trigger for updated_at
CREATE TRIGGER update_twitch_connections_updated_at
BEFORE UPDATE ON public.twitch_connections
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at();