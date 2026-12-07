-- Run against a disposable Supabase database. All fixtures are rolled back.
begin;

create function pg_temp.assert_result(ok boolean, message text) returns void
language plpgsql as $$
begin
  if ok is not true then raise exception '%', message; end if;
end;
$$;

select pg_temp.assert_result(
  not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'storage: editors can upload')
  and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'content media: editors upload images')
  and exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
    and policyname = 'storage: public assets can be read'),
  'New uploads must use the private bucket while old public image links still work');

insert into auth.users (id, email) values
  ('98000000-0000-0000-0000-000000000001', 'media-owner@example.invalid'),
  ('98000000-0000-0000-0000-000000000002', 'media-editor@example.invalid'),
  ('98000000-0000-0000-0000-000000000003', 'media-admin@example.invalid');
update public.profiles set role = 'editor' where id in (
  '98000000-0000-0000-0000-000000000001', '98000000-0000-0000-0000-000000000002');
update public.profiles set role = 'admin' where id = '98000000-0000-0000-0000-000000000003';

insert into storage.objects (bucket_id, name, owner_id)
select 'content-media', path, '98000000-0000-0000-0000-000000000001' from unnest(array[
  'private/projects/covers/98000000-0000-0000-0000-000000000011.png',
  'private/projects/content/98000000-0000-0000-0000-000000000012.png',
  'private/blog/posts/98000000-0000-0000-0000-000000000013.png',
  'private/gallery/albums/98000000-0000-0000-0000-000000000014.png',
  'private/projects/covers/98000000-0000-0000-0000-000000000015.png'
]) path;

insert into public.projects (slug, title, category, cover_path, content_blocks, is_published)
values ('test-private-media-project', 'Media project', 'CAD',
  'private/projects/covers/98000000-0000-0000-0000-000000000011.png',
  '[{"type":"image","path":"private/projects/content/98000000-0000-0000-0000-000000000012.png"}]', true);

insert into public.galleries (id, slug, title, is_published)
values ('98000000-0000-0000-0000-000000000010', 'test-private-media-album', 'Media album', true);
insert into public.gallery_images (gallery_id, storage_path, alt_text)
values ('98000000-0000-0000-0000-000000000010',
  'private/gallery/albums/98000000-0000-0000-0000-000000000014.png', 'Album fixture');

set local request.jwt.claim.sub = '98000000-0000-0000-0000-000000000003';
insert into public.posts (slug, title, excerpt, body, author_id, image_paths)
values ('test-private-media-post', 'Media post', 'Excerpt', 'Body', '98000000-0000-0000-0000-000000000001',
  array['private/blog/posts/98000000-0000-0000-0000-000000000013.png']);

set local request.jwt.claim.sub = '';
set local role anon;
select pg_temp.assert_result((
  select count(*) = 3 from storage.objects
  where bucket_id = 'content-media' and name like '%98000000-0000-0000-0000-00000000001%.png'
), 'A public session must see only media referenced by published content');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '98000000-0000-0000-0000-000000000001';
select pg_temp.assert_result((
  select count(*) = 5 from storage.objects
  where bucket_id = 'content-media' and name like '%98000000-0000-0000-0000-00000000001%.png'
), 'The uploader must be able to preview owned images and a blog draft');
set local request.jwt.claim.sub = '98000000-0000-0000-0000-000000000002';
select pg_temp.assert_result((
  select count(*) = 3 from storage.objects
  where bucket_id = 'content-media' and name like '%98000000-0000-0000-0000-00000000001%.png'
), 'A different editor must not see the private blog draft or unlinked upload');

set local request.jwt.claim.sub = '98000000-0000-0000-0000-000000000003';
update public.projects set is_published = false where slug = 'test-private-media-project';
update public.posts set status = 'published', published_at = now() where slug = 'test-private-media-post';

set local request.jwt.claim.sub = '';
set local role anon;
select pg_temp.assert_result((
  select array_agg(split_part(name, '/', 2) order by name) = array['blog', 'gallery']
  from storage.objects
  where bucket_id = 'content-media' and name like '%98000000-0000-0000-0000-00000000001%.png'
), 'Publication and unpublication must change anonymous visibility');
reset role;

rollback;
