-- Create storage bucket for scene widget images
INSERT INTO storage.buckets (id, name, public)
VALUES ('scene-images', 'scene-images', true);

-- Allow authenticated users to upload their own images
CREATE POLICY "Users can upload scene images"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'scene-images' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

-- Allow anyone to view scene images (for overlay display)
CREATE POLICY "Scene images are publicly viewable"
ON storage.objects
FOR SELECT
USING (bucket_id = 'scene-images');

-- Allow users to delete their own images
CREATE POLICY "Users can delete their own scene images"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'scene-images' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);