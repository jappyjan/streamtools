
INSERT INTO storage.buckets (id, name, public) VALUES ('alert-media', 'alert-media', true);

CREATE POLICY "Authenticated users can upload alert media"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'alert-media' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Authenticated users can update their alert media"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'alert-media' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Authenticated users can delete their alert media"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'alert-media' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Anyone can view alert media"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'alert-media');
