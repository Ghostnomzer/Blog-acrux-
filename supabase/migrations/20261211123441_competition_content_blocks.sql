alter table public.competitions
  add column content_blocks jsonb,
  add column cover_path text,
  add constraint competitions_content_blocks_array
    check (content_blocks is null or jsonb_typeof(content_blocks) = 'array'),
  add constraint competitions_content_linked_cover
    check (cover_path is null or (
      cover_path like 'private/competitions/%'
      and coalesce(content_blocks @> jsonb_build_array(jsonb_build_object('type', 'image', 'path', cover_path)), false)
    ));

-- Keep the shape of existing undo snapshots comparable to unchanged competitions.
update private.content_notification_undo u
set before_snapshot = u.before_snapshot || '{"content_blocks":null,"cover_path":null}'::jsonb,
    after_snapshot = u.after_snapshot || '{"content_blocks":null,"cover_path":null}'::jsonb
from private.content_notifications n
where n.id = u.notification_id and n.entity_table = 'competitions';

create or replace function private.can_read_content_media(p_name text, p_owner_id text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_editor boolean := private.is_editor();
begin
  if private.is_admin() or (v_editor and p_owner_id = v_user::text) then
    return true;
  end if;

  case split_part(p_name, '/', 2)
    when 'avatars' then
      return exists (select 1 from public.team_members m
        where m.photo_path = p_name and (m.is_published or v_editor));
    when 'blog' then
      return exists (select 1 from public.posts p
        where (p.cover_path = p_name or p.image_paths @> array[p_name])
          and ((p.status = 'published' and p.published_at <= now())
            or (v_editor and p.author_id = v_user)));
    when 'competitions' then
      return exists (select 1 from public.competitions c
        where (c.is_published or v_editor)
          and c.content_blocks @> jsonb_build_array(jsonb_build_object('type', 'image', 'path', p_name)));
    when 'gallery' then
      return exists (select 1 from public.galleries g
        where (g.is_published or v_editor)
          and (g.cover_path = p_name or exists (
            select 1 from public.gallery_images i
            where i.gallery_id = g.id and i.storage_bucket = 'gallery' and i.storage_path = p_name
          )));
    when 'projects' then
      return exists (select 1 from public.projects p
        where (p.is_published or v_editor)
          and (p.cover_path = p_name or p.content_blocks @> jsonb_build_array(jsonb_build_object('type', 'image', 'path', p_name))));
    when 'robots' then
      return exists (select 1 from public.robots r
        where r.cover_path = p_name and (r.is_published or v_editor));
    when 'sponsors' then
      return exists (select 1 from public.sponsors s
        where s.logo_path = p_name and (s.is_published or v_editor));
    else
      return false;
  end case;
end;
$$;

alter policy "content media: editors upload images" on storage.objects
with check (
  bucket_id = 'content-media' and (select private.is_editor())
  and name ~ '^private/(avatars|blog|competitions|gallery|projects|robots|sponsors)/([A-Za-z0-9_-]+/)+[0-9a-f-]{36}[.](avif|gif|jpe?g|png|webp)$'
);

notify pgrst, 'reload schema';
