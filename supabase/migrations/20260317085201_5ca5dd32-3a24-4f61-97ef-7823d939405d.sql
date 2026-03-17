-- Allow public read of user_settings for overlay channel resolution
CREATE POLICY "Anyone can view user settings"
  ON public.user_settings FOR SELECT
  TO public
  USING (true);