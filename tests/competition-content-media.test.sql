-- Run on a disposable Supabase database after migrations have been applied.
begin;

create function pg_temp.assert_result(ok boolean, message text) returns void
language plpgsql as $$
begin
  if ok is not true then raise exception '%', message; end if;
end;
$$;

insert into auth.users (id, email) values
  ('79000000-0000-0000-0000-000000000001', 'competition-editor@example.invalid'),
  ('79000000-0000-0000-0000-000000000002', 'competition-visitor@example.invalid');
update public.profiles set role = 'editor' where id = '79000000-0000-0000-0000-000000000001';

set local role authenticated;
set local request.jwt.claim.sub = '79000000-0000-0000-0000-000000000001';
insert into storage.objects (bucket_id, name, owner_id) values
  ('content-media', 'private/competitions/reports/79000000-0000-0000-0000-000000000003.png', auth.uid()::text),
  ('content-media', 'private/competitions/reports/79000000-0000-0000-0000-000000000004.png', auth.uid()::text);

insert into public.competitions (slug, event_name, report, content_blocks, cover_path)
values ('test-competition-report', 'Test competition', 'The report',
  '[{"type":"text","text":"The report"},{"type":"image","path":"private/competitions/reports/79000000-0000-0000-0000-000000000003.png","alt":"Arena"}]',
  'private/competitions/reports/79000000-0000-0000-0000-000000000003.png');

set local role anon;
set local request.jwt.claim.sub = '';
select pg_temp.assert_result(not exists (select 1 from storage.objects
  where bucket_id = 'content-media' and name like 'private/competitions/reports/79000000-%'),
  'The report photo was visible before publication');

set local role authenticated;
set local request.jwt.claim.sub = '79000000-0000-0000-0000-000000000001';
select pg_temp.assert_result((select count(*) = 2 from storage.objects
  where bucket_id = 'content-media' and name like 'private/competitions/reports/79000000-%'),
  'The uploader cannot preview the selected photos');
update public.competitions set is_published = true where slug = 'test-competition-report';

set local role anon;
set local request.jwt.claim.sub = '';
select pg_temp.assert_result((select count(*) = 1 from storage.objects
  where bucket_id = 'content-media' and name like 'private/competitions/reports/79000000-%'),
  'Publication must only expose the linked photo');

set local role authenticated;
set local request.jwt.claim.sub = '79000000-0000-0000-0000-000000000002';
do $$
begin
  insert into storage.objects (bucket_id, name, owner_id) values
    ('content-media', 'private/competitions/reports/79000000-0000-0000-0000-000000000005.png', auth.uid()::text);
  raise exception 'A visitor could upload a competition photo';
exception when insufficient_privilege then null;
end;
$$;

set local request.jwt.claim.sub = '79000000-0000-0000-0000-000000000001';
do $$
begin
  update public.competitions set cover_path = 'private/competitions/reports/79000000-0000-0000-0000-000000000004.png'
  where slug = 'test-competition-report';
  raise exception 'An unlinked cover was saved';
exception when check_violation then null;
end;
$$;
update public.competitions set is_published = false where slug = 'test-competition-report';
set local role anon;
set local request.jwt.claim.sub = '';
select pg_temp.assert_result(not exists (select 1 from storage.objects
  where bucket_id = 'content-media' and name like 'private/competitions/reports/79000000-%'),
  'Unpublication left a photo visible');

rollback;
