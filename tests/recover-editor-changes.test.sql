-- Run against a disposable database. All fixtures and recovery changes roll back.
begin;

create function pg_temp.assert_result(ok boolean, message text) returns void
language plpgsql as $$
begin
  if ok is not true then raise exception '%', message; end if;
end;
$$;

insert into auth.users (id, email) values
  ('95000000-0000-0000-0000-000000000001', 'recovery-owner@example.invalid'),
  ('95000000-0000-0000-0000-000000000002', 'recovery-editor@example.invalid'),
  ('95000000-0000-0000-0000-000000000003', 'recovery-other-editor@example.invalid'),
  ('95000000-0000-0000-0000-000000000004', 'recovery-other-admin@example.invalid');
update public.profiles set role = 'admin' where id in
  ('95000000-0000-0000-0000-000000000001', '95000000-0000-0000-0000-000000000004');
update public.profiles set role = 'editor' where id in
  ('95000000-0000-0000-0000-000000000002', '95000000-0000-0000-0000-000000000003');
insert into private.content_notification_config (recipient_user_id)
values ('95000000-0000-0000-0000-000000000001')
on conflict (singleton) do update set recipient_user_id = excluded.recipient_user_id;

insert into public.projects (slug, title, category, body, is_published)
select 'test-recovery-' || item, 'Recovery ' || item, 'CAD', 'Original', true
from unnest(array['first', 'second', 'protected', 'unrelated', 'later']) item;

set constraints all immediate;
set constraints all deferred;
set local role authenticated;
set local request.jwt.claim.sub = '95000000-0000-0000-0000-000000000002';

with removed as (delete from public.projects where slug like 'test-recovery-%' returning id)
select pg_temp.assert_result(not exists (select 1 from removed), 'An editor deleted CMS records');
update public.projects set body = null, is_published = false where slug = 'test-recovery-first';
reset role;
set constraints all immediate;
update private.content_notification_undo set transaction_id = -11 where transaction_id = txid_current();
set constraints all deferred;

set local role authenticated;
update public.projects set title = 'Renamed afterward' where slug = 'test-recovery-first';
update public.projects set body = null where slug in ('test-recovery-second', 'test-recovery-protected');
insert into public.projects (slug, title, category, is_published)
values ('test-recovery-created', 'Recovery created', 'CAD', true);
reset role;
set constraints all immediate;
update private.content_notification_undo set transaction_id = case
  when notification_id in (select id from private.content_notifications where entity_label = 'Recovery protected') then -13
  when notification_id in (select id from private.content_notifications where entity_label = 'Recovery created') then -14
  else -12 end
where transaction_id = txid_current();
set constraints all deferred;

set local role authenticated;
set local request.jwt.claim.sub = '95000000-0000-0000-0000-000000000003';
update public.projects set body = 'Legitimate later edit' where slug in ('test-recovery-unrelated', 'test-recovery-protected');
reset role;
set constraints all immediate;
update private.content_notification_undo set transaction_id = -15 where transaction_id = txid_current();
set constraints all deferred;

set local role authenticated;
set local request.jwt.claim.sub = '95000000-0000-0000-0000-000000000004';
do $$
begin
  perform public.recover_editor_changes(1);
  raise exception 'Admin who does not own the inbox got recovery access';
exception when insufficient_privilege then null;
end;
$$;
set local request.jwt.claim.sub = '95000000-0000-0000-0000-000000000001';
do $$
declare
  v_start bigint;
  v_preview jsonb;
begin
  select (entry ->> 'id')::bigint into v_start
    from jsonb_array_elements(public.list_content_notifications(100) -> 'items') entry
    where entry ->> 'entity_label' = 'Recovery first' and entry ->> 'actor_role' = 'editor';
  v_preview := public.recover_editor_changes(v_start);
  perform pg_temp.assert_result((v_preview ->> 'eligible_saves')::int = 4,
    'The preview did not group same-save edits or scope recovery to the chosen editor');
  perform pg_temp.assert_result((
    select count(*) = 3 from jsonb_array_elements(v_preview -> 'items') entry where entry ->> 'status' = 'ready'
  ), 'The preview did not simulate newer saves before older dependent saves');
  perform pg_temp.assert_result((
    select count(*) = 1 from jsonb_array_elements(v_preview -> 'items') entry
    where entry ->> 'status' = 'changed' and entry -> 'changes' @> '[{"entity_label":"Recovery protected"}]'
  ), 'The preview did not identify the protected record');
  perform pg_temp.assert_result((
    select body is null and not is_published from public.projects where slug = 'test-recovery-first'
  ), 'The preview wrote to the project');
  perform pg_temp.assert_result((
    select is_published from public.projects where slug = 'test-recovery-created'
  ), 'The preview unpublished the new project');
  perform pg_temp.assert_result(not exists (
    select 1 from jsonb_array_elements(public.list_content_notifications(100) -> 'items') entry
    where entry ->> 'actor_role' = 'editor' and entry ->> 'undone_at' is not null
  ), 'The preview marked a notice as reverted');
  perform set_config('tests.recovery_start', v_start::text, true);
  perform set_config('tests.recovery_preview', v_preview::text, true);
end;
$$;

set local request.jwt.claim.sub = '95000000-0000-0000-0000-000000000002';
update public.projects set body = 'After preview' where slug = 'test-recovery-later';
reset role;
set constraints all immediate;
update private.content_notification_undo set transaction_id = -16 where transaction_id = txid_current();
set constraints all deferred;

set local role authenticated;
set local request.jwt.claim.sub = '95000000-0000-0000-0000-000000000001';
do $$
declare
  v_start bigint := current_setting('tests.recovery_start')::bigint;
  v_preview jsonb := current_setting('tests.recovery_preview')::jsonb;
  v_result jsonb;
  v_second_id bigint;
begin
  select (entry ->> 'notice_id')::bigint into strict v_second_id
  from jsonb_array_elements(v_preview -> 'items') entry
  where entry -> 'changes' @> '[{"entity_label":"Recovery second"}]';
  begin
    perform public.recover_editor_changes(v_start, (v_preview ->> 'end_id')::bigint,
      v_preview ->> 'selection', array[9223372036854775807::bigint]);
    raise exception 'A save outside the reviewed batch was allowed';
  exception when invalid_parameter_value then
    if sqlerrm <> 'invalid_recovery_selection' then raise; end if;
  end;
  begin
    v_result := public.recover_editor_changes(v_start, (v_preview ->> 'end_id')::bigint,
      v_preview ->> 'selection', array[v_second_id]);
    perform pg_temp.assert_result((v_result ->> 'restored_saves')::int = 1,
      'Recovery did not limit restoration to the selected save');
    perform pg_temp.assert_result(
      (select body = 'Original' from public.projects where slug = 'test-recovery-second'),
      'The selected project was not restored');
    perform pg_temp.assert_result(
      (select body is null and not is_published from public.projects where slug = 'test-recovery-first'),
      'An unchecked save was restored');
    raise exception using errcode = 'ZX002', message = 'rollback subset test';
  exception when sqlstate 'ZX002' then null;
  end;
  begin
    perform public.recover_editor_changes(v_start, (v_preview ->> 'end_id')::bigint, repeat('0', 64));
    raise exception 'Unreviewed selection was accepted';
  exception when raise_exception then
    if sqlerrm <> 'undo_selection_changed' then raise; end if;
  end;
  v_result := public.recover_editor_changes(v_start, (v_preview ->> 'end_id')::bigint, v_preview ->> 'selection');
  perform pg_temp.assert_result((v_result ->> 'restored_saves')::int = 3
    and jsonb_array_length(v_result -> 'skipped_notice_ids') = 1, 'Recovery did not preserve the conflicting save and restore the rest');
  perform pg_temp.assert_result(
    (select body = 'Original' and is_published and title = 'Recovery first' from public.projects where slug = 'test-recovery-first'),
    'Two successive saves on the same project were not undone in reverse order');
  perform pg_temp.assert_result(
    (select body = 'Original' from public.projects where slug = 'test-recovery-second'), 'A second project was not restored');
  perform pg_temp.assert_result(
    (select not is_published from public.projects where slug = 'test-recovery-created'), 'The created record did not return to draft');
  perform pg_temp.assert_result(
    (select count(*) = 2 from public.projects where slug in ('test-recovery-protected', 'test-recovery-unrelated')
        and body = 'Legitimate later edit'), 'Another editor’s work was overwritten');
  perform pg_temp.assert_result(
    (select body = 'After preview' from public.projects where slug = 'test-recovery-later'), 'An unreviewed change was reverted');
  begin
    perform public.recover_editor_changes(v_start, (v_preview ->> 'end_id')::bigint, v_preview ->> 'selection');
    raise exception 'An already used confirmation was accepted';
  exception when raise_exception then
    if sqlerrm <> 'undo_selection_changed' then raise; end if;
  end;
end;
$$;

rollback;
