alter table public.posts add column content_blocks jsonb
  check (content_blocks is null or jsonb_typeof(content_blocks) = 'array');

-- Older undo snapshots must compare equal to posts with a null content_blocks field.
update private.content_notification_undo u
set before_snapshot = u.before_snapshot || '{"content_blocks":null}'::jsonb,
    after_snapshot = u.after_snapshot || '{"content_blocks":null}'::jsonb
from private.content_notifications n
where n.id = u.notification_id and n.entity_table = 'posts';

create function public.save_post(
  p_post_id uuid,
  p_expected_updated_at timestamptz,
  p_title text,
  p_slug text,
  p_excerpt text,
  p_body text,
  p_cover_path text,
  p_image_paths text[],
  p_tags text[],
  p_status public.publication_status,
  p_is_featured boolean,
  p_published_at timestamptz,
  p_category_ids uuid[],
  p_content_blocks jsonb
)
returns setof public.posts
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_post public.posts%rowtype;
  v_body text;
  v_image_paths text[];
  v_publish_after_categories boolean;
  v_save_status public.publication_status;
  v_save_published_at timestamptz;
begin
  if auth.uid() is null or not private.is_editor() then
    raise exception using errcode = '42501', message = 'An editor or administrator session is required';
  end if;

  if coalesce(btrim(p_title), '') = ''
    or coalesce(btrim(p_slug), '') = ''
    or coalesce(btrim(p_excerpt), '') = ''
    or coalesce(btrim(p_body), '') = ''
    or p_status is null
    or p_is_featured is null
    or p_image_paths is null
    or p_tags is null
    or p_category_ids is null then
    raise exception using errcode = '22023', message = 'The post payload is incomplete';
  end if;

  if exists (select 1 from unnest(p_image_paths) as image(path) where coalesce(btrim(path), '') = '')
    or array_position(p_tags, null) is not null
    or array_position(p_category_ids, null) is not null
    or cardinality(p_category_ids) <> (select count(distinct id) from unnest(p_category_ids) as category(id)) then
    raise exception using errcode = '22023', message = 'Image paths and category IDs must be valid; category IDs must be distinct';
  end if;

  if p_content_blocks is not null then
    if jsonb_typeof(p_content_blocks) is distinct from 'array' then
      raise exception using errcode = '22023', message = 'Post content blocks must be an array';
    end if;
    if exists (
      select 1 from jsonb_array_elements(p_content_blocks) as entry(block)
      where case block ->> 'type'
        when 'text' then jsonb_typeof(block -> 'text') is distinct from 'string'
          or coalesce(btrim(block ->> 'text'), '') = ''
        when 'image' then jsonb_typeof(block -> 'path') is distinct from 'string'
          or coalesce(btrim(block ->> 'path'), '') = ''
          or jsonb_typeof(block -> 'alt') is distinct from 'string'
        else true
      end
    ) then
      raise exception using errcode = '22023', message = 'Invalid post content block';
    end if;

    select string_agg(block ->> 'text', E'\n\n' order by position) filter (where block ->> 'type' = 'text'),
      coalesce(array_agg(block ->> 'path' order by position) filter (where block ->> 'type' = 'image'), '{}'::text[])
    into v_body, v_image_paths
    from jsonb_array_elements(p_content_blocks) with ordinality as entry(block, position);

    if v_body is distinct from btrim(p_body) or v_image_paths is distinct from p_image_paths
      or (p_cover_path is not null and not (p_cover_path = any(v_image_paths))) then
      raise exception using errcode = '22023', message = 'Post content and media must match their blocks';
    end if;
  end if;

  -- Editor-owned posts remain drafts while the category policies run.
  v_publish_after_categories := p_status = 'published' and not private.is_admin();
  v_save_status := case when v_publish_after_categories then 'draft' else p_status end;
  v_save_published_at := case when not v_publish_after_categories then p_published_at end;

  if p_post_id is null then
    insert into public.posts (
      author_id, title, slug, excerpt, body, content_blocks, cover_path, image_paths,
      tags, status, is_featured, published_at
    ) values (
      auth.uid(), btrim(p_title), btrim(p_slug), btrim(p_excerpt), btrim(p_body), p_content_blocks,
      p_cover_path, p_image_paths, p_tags, v_save_status, p_is_featured, v_save_published_at
    ) returning * into v_post;
  else
    if p_expected_updated_at is null then
      raise exception using errcode = '22023', message = 'The original update timestamp is required';
    end if;

    -- Serialize concurrent saves before replacing category links. Never hold
    -- this lock across uploads or client requests: all work stays in this RPC.
    select * into v_post from public.posts where id = p_post_id for update;
    if not found then
      raise exception using errcode = '42501', message = 'The post is unavailable for editing';
    end if;
    if v_post.updated_at is distinct from p_expected_updated_at then
      raise exception using errcode = '40001', message = 'The post was changed by another session';
    end if;

    if v_post.content_blocks is not null and p_content_blocks is null then
      raise exception using errcode = '22023', message = 'Refresh the editor before saving a post with content blocks';
    end if;

    update public.posts set
      title = btrim(p_title),
      slug = btrim(p_slug),
      excerpt = btrim(p_excerpt),
      body = btrim(p_body),
      content_blocks = p_content_blocks,
      cover_path = p_cover_path,
      image_paths = p_image_paths,
      tags = p_tags,
      status = v_save_status,
      is_featured = p_is_featured,
      published_at = v_save_published_at
    where id = p_post_id
    returning * into v_post;

    if not found then
      raise exception using errcode = '42501', message = 'The post is unavailable for editing';
    end if;
  end if;

  delete from public.post_categories where post_id = v_post.id;
  insert into public.post_categories (post_id, category_id)
    select v_post.id, id from unnest(p_category_ids) as category(id);

  if v_publish_after_categories then
    update public.posts set status = 'published', published_at = p_published_at
    where id = v_post.id
    returning * into v_post;
    if not found then
      raise exception using errcode = '42501', message = 'The post is unavailable for publication';
    end if;
  end if;

  -- Constraint/RLS errors propagate to PostgREST, rolling back both the post
  -- mutation and the replacement of its links. No partial save can succeed.
  return next v_post;
end;
$$;

create or replace function public.save_post(
  p_post_id uuid,
  p_expected_updated_at timestamptz,
  p_title text,
  p_slug text,
  p_excerpt text,
  p_body text,
  p_cover_path text,
  p_image_paths text[],
  p_tags text[],
  p_status public.publication_status,
  p_is_featured boolean,
  p_published_at timestamptz,
  p_category_ids uuid[]
)
returns setof public.posts
language sql
security invoker
set search_path = ''
as $$
  select * from public.save_post(p_post_id, p_expected_updated_at, p_title, p_slug,
    p_excerpt, p_body, p_cover_path, p_image_paths, p_tags, p_status, p_is_featured,
    p_published_at, p_category_ids, null);
$$;

revoke all on function public.save_post(uuid, timestamptz, text, text, text, text,
  text, text[], text[], public.publication_status, boolean, timestamptz, uuid[], jsonb)
from public, anon, authenticated, service_role;
grant execute on function public.save_post(uuid, timestamptz, text, text, text, text,
  text, text[], text[], public.publication_status, boolean, timestamptz, uuid[], jsonb) to authenticated;

notify pgrst, 'reload schema';
