-- New uploads keep their original bytes private. Published references authorize
-- short-lived signed URLs without changing previously published media URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('content-media', 'content-media', false, 10485760,
  array['image/avif', 'image/gif', 'image/jpeg', 'image/png', 'image/webp']);

create function private.can_read_content_media(p_name text, p_owner_id text)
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

revoke all on function private.can_read_content_media(text, text) from public, anon, authenticated;
grant execute on function private.can_read_content_media(text, text) to anon, authenticated;

create policy "content media: read allowed references" on storage.objects
for select to anon, authenticated
using (bucket_id = 'content-media' and (select private.can_read_content_media(name, owner_id)));

create policy "content media: editors upload images" on storage.objects
for insert to authenticated
with check (
  bucket_id = 'content-media' and (select private.is_editor())
  and name ~ '^private/(avatars|blog|gallery|projects|robots|sponsors)/([A-Za-z0-9_-]+/)+[0-9a-f-]{36}[.](avif|gif|jpe?g|png|webp)$'
);

create policy "content media: admins delete images" on storage.objects
for delete to authenticated
using (bucket_id = 'content-media' and (select private.is_admin()));

-- Gallery undo still checks that each restored photo exists in Storage.
create or replace function private.restore_content_undo_relation(p_table text, p_id uuid, p_before jsonb, p_after jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  v_relation record;
  v_previous jsonb;
begin
  select * into v_relation from private.content_undo_relation(p_table);
  if not found or p_before -> v_relation.snapshot_field is not distinct from p_after -> v_relation.snapshot_field
    then return;
  end if;
  v_previous := p_before -> v_relation.snapshot_field;

  if p_table = 'galleries' and exists (
    select 1 from jsonb_populate_recordset(null::public.gallery_images, v_previous) previous
    where not exists (select 1 from public.gallery_images current_image
      where current_image.id = previous.id and current_image.gallery_id = p_id
        and current_image.storage_bucket = previous.storage_bucket
        and current_image.storage_path = previous.storage_path)
      and not exists (select 1 from storage.objects object
        where object.bucket_id = case when previous.storage_path like 'private/gallery/%'
          then 'content-media' else previous.storage_bucket end
          and object.name = previous.storage_path)
  ) then
    raise exception using errcode = 'P0001', message = 'undo_missing_media';
  end if;

  if p_table = 'galleries' then
    insert into public.gallery_images (id, gallery_id, storage_bucket, storage_path, alt_text, caption, display_order)
    select id, p_id, storage_bucket, storage_path, alt_text, caption, display_order
    from jsonb_populate_recordset(null::public.gallery_images, v_previous)
    on conflict (id) do update set storage_bucket = excluded.storage_bucket,
      storage_path = excluded.storage_path, alt_text = excluded.alt_text,
      caption = excluded.caption, display_order = excluded.display_order
    where gallery_images.gallery_id = p_id;
  else
    execute format(
      'delete from public.%I where %I = $1 and %I not in
        (select (entry ->> ''id'')::uuid from jsonb_array_elements($2) entry)',
      v_relation.relation_table, v_relation.parent_column, v_relation.child_column
    ) using p_id, v_previous;
    execute format(
      'insert into public.%I (%I, %I) select $1, (entry ->> ''id'')::uuid
       from jsonb_array_elements($2) entry on conflict do nothing',
      v_relation.relation_table, v_relation.parent_column, v_relation.child_column
    ) using p_id, v_previous;
  end if;
end;
$$;
