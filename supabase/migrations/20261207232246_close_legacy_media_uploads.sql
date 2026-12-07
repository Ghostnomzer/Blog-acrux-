-- Apply after the panel uses the private bucket. Existing public files keep
-- their URLs; new browser uploads must use the private content-media bucket.
drop policy "storage: editors can upload" on storage.objects;
