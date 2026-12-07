-- Run against a disposable database with all migrations applied.
begin;

create function pg_temp.assert_result(ok boolean, message text) returns void
language plpgsql as $$
begin
  if ok is not true then raise exception '%', message; end if;
end;
$$;

insert into auth.users (id, email) values
  ('94000000-0000-0000-0000-000000000001', 'undo-owner@example.invalid'),
  ('94000000-0000-0000-0000-000000000002', 'undo-editor@example.invalid'),
  ('94000000-0000-0000-0000-000000000003', 'undo-admin@example.invalid');

update public.profiles set role = 'admin'
where id in ('94000000-0000-0000-0000-000000000001', '94000000-0000-0000-0000-000000000003');
update public.profiles set role = 'editor' where id = '94000000-0000-0000-0000-000000000002';

insert into private.content_notification_config (recipient_user_id)
values ('94000000-0000-0000-0000-000000000001')
on conflict (singleton) do update set recipient_user_id = excluded.recipient_user_id;

insert into public.projects (slug, title, category, body)
values ('test-undo-project', 'Undo project', 'CAD', repeat('x', 3000) || 'Original');

insert into public.team_members (slug, name, is_published, is_home_featured, home_position)
values ('test-undo-team-a', 'Undo team A', true, true, 1),
       ('test-undo-team-b', 'Undo team B', true, true, 2);

insert into public.galleries (slug, title, cover_path)
values ('test-undo-gallery', 'Undo gallery', 'test-undo/capa.jpg');
insert into public.gallery_images (gallery_id, storage_path, alt_text)
select id, 'test-undo/capa.jpg', 'Original alt text' from public.galleries where slug = 'test-undo-gallery';

insert into public.galleries (slug, title, cover_path)
values ('test-undo-move-source', 'Undo move source', 'test-undo/move.jpg'),
       ('test-undo-move-target', 'Undo move target', null);
insert into public.gallery_images (gallery_id, storage_path, alt_text, created_at)
select id, 'test-undo/move.jpg', 'Moved photo', '2026-01-01T00:00:00Z'
from public.galleries where slug = 'test-undo-move-source';
update public.seasons set is_current = false where is_current;

update public.galleries set is_home_featured = false where is_home_featured;
insert into public.galleries (slug, title, is_published, is_home_featured)
select 'test-undo-slot-' || n, 'Undo slot ' || n, true, true from generate_series(1, 6) n;

set constraints all immediate;
set constraints all deferred;
set local role authenticated;
set local request.jwt.claim.sub = '94000000-0000-0000-0000-000000000002';

update public.projects set body = repeat('x', 3000) || 'Edited' where slug = 'test-undo-project';
insert into public.project_team_members (project_id, team_member_id)
select p.id, m.id from public.projects p cross join public.team_members m
where p.slug = 'test-undo-project' and m.slug = 'test-undo-team-a';

reset role;
set constraints all immediate;
-- Separate simulated commits while keeping all fixtures in one rollback.
update private.content_notification_undo set transaction_id = -1 where transaction_id = txid_current();
set constraints all deferred;

set local role authenticated;
insert into public.projects (slug, title, category, is_published)
values ('test-undo-creation', 'Undo created project', 'CAD', true);
reset role;
set constraints all immediate;
update private.content_notification_undo set transaction_id = -2 where transaction_id = txid_current();
set constraints all deferred;

set local role authenticated;
update public.team_members set home_position = 2 where slug = 'test-undo-team-a';
reset role;
set constraints all immediate;
update private.content_notification_undo set transaction_id = -3 where transaction_id = txid_current();
set constraints all deferred;

set local role authenticated;
update public.gallery_images set alt_text = 'Edited alt text'
where storage_path = 'test-undo/capa.jpg';
reset role;
set constraints all immediate;
update private.content_notification_undo set transaction_id = -4 where transaction_id = txid_current();
set constraints all deferred;

-- Seed a recorded move with privileged fixtures, keeping the actor simulated.
update public.gallery_images set gallery_id = (select id from public.galleries where slug = 'test-undo-move-target')
where storage_path = 'test-undo/move.jpg';
update public.galleries set cover_path = null where slug = 'test-undo-move-source';
update public.galleries set cover_path = 'test-undo/move.jpg' where slug = 'test-undo-move-target';
set constraints all immediate;
update private.content_notification_undo set transaction_id = -5 where transaction_id = txid_current();
set constraints all deferred;

set local role authenticated;
insert into public.seasons (slug, label, year, is_published, is_current)
values ('test-undo-current-season', 'Undo current season', 2026, true, true);
reset role;
set constraints all immediate;
update private.content_notification_undo set transaction_id = -6 where transaction_id = txid_current();
set constraints all deferred;

set local role authenticated;
update public.galleries set is_home_featured = false where slug = 'test-undo-slot-6';
reset role;
set constraints all immediate;
update private.content_notification_undo set transaction_id = -7 where transaction_id = txid_current();
set constraints all deferred;
set local request.jwt.claim.sub = '';
insert into public.galleries (slug, title, is_published, is_home_featured)
values ('test-undo-slot-replacement', 'Replacement highlight', true, true);
set constraints all immediate;
set constraints all deferred;

set local role authenticated;
set local request.jwt.claim.sub = '94000000-0000-0000-0000-000000000003';
do $$
begin
  perform public.undo_content_notification(1);
  raise exception 'An admin who does not own the inbox was allowed to undo';
exception when insufficient_privilege then null;
end;
$$;

set local request.jwt.claim.sub = '94000000-0000-0000-0000-000000000001';
do $$
declare
  v_items jsonb := public.list_content_notifications(100) -> 'items';
  v_edit bigint;
  v_creation bigint;
  v_swap bigint;
  v_gallery bigint;
  v_move bigint;
  v_season bigint;
  v_highlight bigint;
begin
  select (entry ->> 'id')::bigint into v_edit from jsonb_array_elements(v_items) entry
    where entry ->> 'entity_label' = 'Undo project' and entry ->> 'undo_mode' = 'restore';
  select (entry ->> 'id')::bigint into v_creation from jsonb_array_elements(v_items) entry
    where entry ->> 'entity_label' = 'Undo created project' and entry ->> 'undo_mode' = 'draft';
  select (entry ->> 'id')::bigint into v_swap from jsonb_array_elements(v_items) entry
    where entry ->> 'entity_label' = 'Undo team A' and entry ->> 'undo_mode' = 'restore';
  select (entry ->> 'id')::bigint into v_gallery from jsonb_array_elements(v_items) entry
    where entry ->> 'entity_label' = 'Undo gallery' and entry ->> 'undo_mode' = 'restore';
  select (entry ->> 'id')::bigint into v_move from jsonb_array_elements(v_items) entry
    where entry ->> 'entity_label' = 'Undo move source' and entry ->> 'undo_mode' = 'restore';
  select (entry ->> 'id')::bigint into v_season from jsonb_array_elements(v_items) entry
    where entry ->> 'entity_label' = 'Undo current season' and entry ->> 'undo_mode' = 'draft';
  select (entry ->> 'id')::bigint into v_highlight from jsonb_array_elements(v_items) entry
    where entry ->> 'entity_label' = 'Undo slot 6' and entry ->> 'undo_mode' = 'restore';
  perform pg_temp.assert_result(v_edit is not null and v_creation is not null and v_swap is not null and v_gallery is not null,
    'Reversible actions were absent from the inbox');
  perform pg_temp.assert_result(not exists (select 1 from jsonb_array_elements(v_items) entry
    where entry ? 'before_snapshot' or entry ? 'after_snapshot'), 'Exact snapshots leaked into the inbox');

  perform pg_temp.assert_result(public.undo_content_notification(v_edit), 'Exact edit restoration failed');
  perform pg_temp.assert_result((select body = repeat('x', 3000) || 'Original'
    from public.projects where slug = 'test-undo-project'), 'The complete original text was not restored');
  perform pg_temp.assert_result(not exists (select 1 from public.project_team_members m
    join public.projects p on p.id = m.project_id where p.slug = 'test-undo-project'),
    'The added membership was not reversed');
  perform pg_temp.assert_result(not public.undo_content_notification(v_edit), 'The same edit could be undone twice');

  update public.projects set title = 'Changed afterward' where slug = 'test-undo-creation';
  begin
    perform public.undo_content_notification(v_creation);
    raise exception 'A newer edit was overwritten';
  exception when raise_exception then
    if sqlerrm <> 'undo_conflict' then raise; end if;
  end;
  perform pg_temp.assert_result((select is_published from public.projects where slug = 'test-undo-creation'),
    'An unsuccessful undo affected publication');
  update public.projects set title = 'Undo created project' where slug = 'test-undo-creation';
  perform pg_temp.assert_result(public.undo_content_notification(v_creation), 'Draft reversal failed');
  perform pg_temp.assert_result((select not is_published from public.projects where slug = 'test-undo-creation'),
    'Published creation was not kept as a draft');

  perform pg_temp.assert_result(public.undo_content_notification(v_swap), 'Atomic swap restoration failed');
  perform pg_temp.assert_result((select array_agg(home_position order by slug)
    from public.team_members where slug in ('test-undo-team-a', 'test-undo-team-b')) = array[1, 2]::smallint[],
    'Both podium positions must be restored');

  perform pg_temp.assert_result(public.undo_content_notification(v_gallery), 'Gallery reversal failed');
  perform pg_temp.assert_result((select alt_text = 'Original alt text'
    from public.gallery_images where storage_path = 'test-undo/capa.jpg'), 'Gallery image metadata was not restored');

  perform pg_temp.assert_result(public.undo_content_notification(v_move), 'Album transfer was not restored');
  perform pg_temp.assert_result((select g.slug = 'test-undo-move-source' and g.cover_path = i.storage_path
    and i.created_at = '2026-01-01T00:00:00Z'::timestamptz from public.gallery_images i
    join public.galleries g on g.id = i.gallery_id where i.storage_path = 'test-undo/move.jpg'),
    'The transfer must preserve the original row and restore the source cover');
  perform pg_temp.assert_result((select cover_path is null from public.galleries where slug = 'test-undo-move-target'),
    'The destination cover was not restored');

  perform pg_temp.assert_result(public.undo_content_notification(v_season), 'Season reversal failed');
  perform pg_temp.assert_result((select not is_current and not is_published
    from public.seasons where slug = 'test-undo-current-season'), 'A season kept the current slot after returning to draft');
  begin
    perform public.undo_content_notification(v_highlight);
    raise exception 'An occupied highlight slot was overwritten';
  exception when raise_exception then
    if sqlerrm <> 'undo_conflict' then raise; end if;
  end;
end;
$$;

reset role;
set constraints all immediate;
select pg_temp.assert_result((select count(*) >= 1 from private.content_notifications
  where entity_label = 'Undo project' and actor_role = 'admin' and action = 'update'),
  'The reversal was not recorded in the audit history');

rollback;
