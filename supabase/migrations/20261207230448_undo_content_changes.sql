-- Keep exact restoration data private. The inbox and e-mails still use excerpts.
create table private.content_notification_undo (
  notification_id bigint primary key references private.content_notifications(id) on delete cascade,
  transaction_id bigint not null,
  mode text check (mode in ('restore', 'draft')),
  before_snapshot jsonb,
  after_snapshot jsonb,
  undone_at timestamptz
);

create index content_notification_undo_transaction_idx
  on private.content_notification_undo (transaction_id);

alter table private.content_notification_undo enable row level security;
revoke all on private.content_notification_undo from public, anon, authenticated, service_role;

create function private.capture_content_notification_undo()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_before jsonb;
  v_after jsonb;
  v_mode text;
begin
  select before_snapshot into v_before
    from private.content_change_batches
    where transaction_id = txid_current() and entity_table = new.entity_table and entity_id = new.entity_id;
  if not found then return new; end if;

  if new.entity_table in ('posts', 'categories', 'team_members', 'team_areas', 'projects',
    'robots', 'competitions', 'seasons', 'galleries', 'sponsors', 'achievements', 'about_page', 'media_assets') then
    v_after := private.content_entity_snapshot(new.entity_table, new.entity_id);
    if new.action = 'update' then
      v_mode := 'restore';
    elsif new.action = 'create' and (
      v_after ->> 'is_published' = 'true' or
      (new.entity_table = 'seasons' and v_after ->> 'is_current' = 'true') or
      (new.entity_table = 'posts' and v_after ->> 'status' = 'published')
    ) then
      v_mode := 'draft';
    end if;
  end if;

  insert into private.content_notification_undo
    (notification_id, transaction_id, mode, before_snapshot, after_snapshot)
  values (new.id, txid_current(), v_mode,
    case when v_mode = 'restore' then v_before end,
    case when v_mode is not null then v_after end);
  return new;
end;
$$;

create trigger capture_content_notification_undo
after insert on private.content_notifications
for each row when (new.actor_role = 'editor' and new.actor_kind = 'user')
execute function private.capture_content_notification_undo();

create or replace function private.list_content_notifications(p_limit integer default 30,
  p_before_id bigint default null, p_unread_only boolean default false)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_result jsonb; v_limit integer := least(greatest(coalesce(p_limit, 30), 1), 100);
begin
  if not private.is_content_notification_owner() then
    raise exception using errcode = '42501', message = 'This inbox belongs exclusively to its configured owner';
  end if;
  select jsonb_build_object('items', coalesce(jsonb_agg(item order by id desc), '[]'::jsonb),
    'next_cursor', case when count(*) = v_limit then min(id) else null end)
  into v_result from (
    select n.id, to_jsonb(n) - 'recipient_user_id' || jsonb_build_object(
      'read_at', r.read_at, 'email_status', o.status, 'email_error', o.last_error,
      'undo_mode', case when private.is_admin() and not exists (
        select 1 from private.content_notification_undo peer
        where peer.transaction_id = u.transaction_id and peer.mode is null
      ) then u.mode end,
      'undone_at', u.undone_at) as item
    from private.content_notifications n
    left join private.content_notification_receipts r on r.notification_id = n.id
    left join private.content_notification_email_outbox o on o.notification_id = n.id
    left join private.content_notification_undo u on u.notification_id = n.id
    where n.recipient_user_id = auth.uid() and (p_before_id is null or n.id < p_before_id)
      and (not coalesce(p_unread_only, false) or r.notification_id is null)
    order by n.id desc limit v_limit
  ) page;
  return v_result;
end;
$$;

create function private.content_undo_relation(p_table text)
returns table (relation_table text, parent_column text, child_column text, snapshot_field text)
language sql immutable security invoker set search_path = '' as $$
  select relations.relation_table, relations.parent_column, relations.child_column, relations.snapshot_field from (values
    ('posts', 'post_categories', 'post_id', 'category_id', 'categories'),
    ('robots', 'robot_team_members', 'robot_id', 'team_member_id', 'team_members'),
    ('projects', 'project_team_members', 'project_id', 'team_member_id', 'team_members'),
    ('competitions', 'competition_team_members', 'competition_id', 'team_member_id', 'team_members'),
    ('galleries', 'gallery_images', 'gallery_id', 'id', 'images')
  ) as relations(entity_table, relation_table, parent_column, child_column, snapshot_field)
  where entity_table = p_table;
$$;

create function private.restore_content_undo_relation(p_table text, p_id uuid, p_before jsonb, p_after jsonb)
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
        where object.bucket_id = previous.storage_bucket and object.name = previous.storage_path)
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

create function private.undo_content_notification(p_id bigint)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_group bigint;
  v_change record;
  v_table text;
  v_key text;
  v_key_type text;
  v_patch jsonb;
  v_columns text;
  v_values text;
begin
  if not private.is_content_notification_owner() or not private.is_admin() then
    raise exception using errcode = '42501', message = 'undo_not_allowed';
  end if;

  select u.transaction_id into v_group
    from private.content_notification_undo u
    join private.content_notifications n on n.id = u.notification_id
    where n.id = p_id and n.recipient_user_id = auth.uid() and u.mode is not null;
  if not found then raise exception using errcode = 'P0001', message = 'undo_unavailable'; end if;

  -- Lock only the tables this action changed, including its relation tables.
  -- NOWAIT allows ordinary edits to complete instead of waiting on a reversal.
  for v_table in
    select distinct target
    from private.content_notification_undo u
    join private.content_notifications n on n.id = u.notification_id
    left join lateral private.content_undo_relation(n.entity_table) rel on true
    cross join lateral (values (n.entity_table), (rel.relation_table)) as targets(target)
    where u.transaction_id = v_group and u.mode is not null and target is not null
    order by target
  loop
    execute format('lock table public.%I in share row exclusive mode nowait', v_table);
  end loop;

  if exists (select 1 from private.content_notification_undo u
    join private.content_notifications n on n.id = u.notification_id
    where u.transaction_id = v_group and (u.mode is null or n.recipient_user_id is distinct from auth.uid()))
  then raise exception using errcode = 'P0001', message = 'undo_unavailable'; end if;

  if exists (select 1 from private.content_notification_undo where transaction_id = v_group and undone_at is not null)
  then return false; end if;

  for v_change in
    select n.entity_table, n.entity_id, u.after_snapshot, u.before_snapshot, u.mode
    from private.content_notification_undo u
    join private.content_notifications n on n.id = u.notification_id
    where u.transaction_id = v_group
    order by n.id
  loop
    if private.content_entity_snapshot(v_change.entity_table, v_change.entity_id)
      is distinct from v_change.after_snapshot then
      raise exception using errcode = 'P0001', message = 'undo_conflict';
    end if;

    -- A position that was subsequently assigned outside this action belongs to that member.
    if v_change.entity_table = 'team_members' and v_change.mode = 'restore' and exists (
      select 1 from public.team_members m
      where m.home_position = (v_change.before_snapshot ->> 'home_position')::smallint
        and not exists (
          select 1 from private.content_notification_undo peer
          join private.content_notifications n on n.id = peer.notification_id
          where peer.transaction_id = v_group and n.entity_table = 'team_members' and n.entity_id = m.id::text
        )
    ) then raise exception using errcode = 'P0001', message = 'undo_conflict'; end if;
  end loop;

  if exists (
    select 1 from private.content_notification_undo u
    join private.content_notifications n on n.id = u.notification_id
    where u.transaction_id = v_group and u.mode = 'restore' and n.entity_table = 'galleries'
      and 'images' = any(n.changed_fields)
  ) then
    -- Restore moves between albums of the same save without changing a photo's
    -- creation timestamp. Both the source and destination were checked above.
    update public.gallery_images as image
    set gallery_id = original.entity_id::uuid
    from private.content_notification_undo u
    join private.content_notifications original on original.id = u.notification_id
    cross join lateral jsonb_array_elements(u.before_snapshot -> 'images') previous_image
    where u.transaction_id = v_group and u.mode = 'restore' and original.entity_table = 'galleries'
      and 'images' = any(original.changed_fields)
      and image.id = (previous_image ->> 'id')::uuid and image.gallery_id <> original.entity_id::uuid
      and exists (
        select 1 from private.content_notification_undo peer
        join private.content_notifications destination on destination.id = peer.notification_id
        where peer.transaction_id = v_group and peer.mode = 'restore'
          and destination.entity_table = 'galleries' and destination.entity_id = image.gallery_id::text
          and 'images' = any(destination.changed_fields)
      );

    -- Remove only links added by the original save. Keep their Storage files.
    for v_change in
      select n.entity_id, u.before_snapshot -> 'images' as previous_images
      from private.content_notification_undo u
      join private.content_notifications n on n.id = u.notification_id
      where u.transaction_id = v_group and u.mode = 'restore' and n.entity_table = 'galleries'
        and 'images' = any(n.changed_fields)
    loop
      delete from public.gallery_images
      where gallery_id = v_change.entity_id::uuid
        and id not in (
          select (entry ->> 'id')::uuid from jsonb_array_elements(v_change.previous_images) entry
        );
    end loop;
  end if;

  for v_change in
    select n.entity_table, n.entity_id, n.changed_fields, u.before_snapshot, u.after_snapshot, u.mode
    from private.content_notification_undo u
    join private.content_notifications n on n.id = u.notification_id
    where u.transaction_id = v_group
    order by case when u.before_snapshot ->> 'is_current' = 'true'
      or u.before_snapshot ->> 'is_home_featured' = 'true' then 1 else 0 end, n.id
  loop
    v_table := v_change.entity_table;
    v_key := case when v_table = 'team_areas' then 'name' else 'id' end;
    v_key_type := case when v_table in ('team_areas', 'about_page') then 'text' else 'uuid' end;
    if v_change.mode = 'draft' then
      v_patch := case when v_table = 'posts' then '{"status":"draft","is_featured":false,"published_at":null}'::jsonb
        when v_table in ('team_members', 'galleries') then '{"is_published":false,"is_home_featured":false}'::jsonb
        when v_table = 'seasons' then '{"is_published":false,"is_current":false}'::jsonb
        else '{"is_published":false}'::jsonb end;
    else
      v_patch := v_change.before_snapshot;
      if v_table = 'galleries' and v_patch ->> 'is_home_featured' = 'true'
        and v_change.after_snapshot ->> 'is_home_featured' = 'false'
        and (select count(*) from public.galleries where is_home_featured) >= 6 then
        raise exception using errcode = 'P0001', message = 'undo_conflict';
      end if;
      if exists (select 1 from private.content_undo_relation(v_table) rel
        where rel.snapshot_field = any(v_change.changed_fields)) then
        perform private.restore_content_undo_relation(v_table, v_change.entity_id::uuid, v_patch, v_change.after_snapshot);
      end if;
    end if;

    select string_agg(format('%I', a.attname), ', ' order by a.attnum),
      string_agg(format('previous.%I', a.attname), ', ' order by a.attnum)
    into v_columns, v_values
    from pg_attribute a
    where a.attrelid = to_regclass(format('public.%I', v_table)) and a.attnum > 0
      and not a.attisdropped and a.attgenerated = '' and a.attidentity = ''
      and a.attname not in (v_key, 'created_at', 'updated_at') and v_patch ? a.attname
      and (v_change.mode = 'draft' or a.attname = any(v_change.changed_fields)
        or (v_table = 'galleries' and a.attname = 'cover_path' and 'images' = any(v_change.changed_fields)));

    if v_columns is not null then
      execute format(
        'update public.%I set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1) previous)
         where %I = $2::%s',
        v_table, v_columns, v_values, v_table, v_key, v_key_type
      ) using v_patch, v_change.entity_id;
    end if;
  end loop;

  -- Roll back the whole reversal if database constraints or normalizers changed the result.
  if exists (select 1 from private.content_notification_undo u
    join private.content_notifications n on n.id = u.notification_id
    where u.transaction_id = v_group and u.mode = 'restore'
      and private.content_entity_snapshot(n.entity_table, n.entity_id) is distinct from u.before_snapshot)
  then raise exception using errcode = 'P0001', message = 'undo_conflict'; end if;

  update private.content_notification_undo set undone_at = clock_timestamp() where transaction_id = v_group;
  return true;
end;
$$;

create function public.undo_content_notification(p_id bigint)
returns boolean language sql security invoker set search_path = '' as $$
  select private.undo_content_notification(p_id);
$$;

revoke all on function private.capture_content_notification_undo(),
  private.content_undo_relation(text), private.restore_content_undo_relation(text, uuid, jsonb, jsonb),
  private.undo_content_notification(bigint), public.undo_content_notification(bigint)
  from public, anon, authenticated, service_role;
grant execute on function private.undo_content_notification(bigint),
  public.undo_content_notification(bigint) to authenticated;
