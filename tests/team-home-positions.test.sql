begin;

-- Isolate the podium for this test. The transaction is rolled back below.
update public.team_members set is_home_featured = false where is_home_featured;

insert into public.team_members (slug, name, is_published, is_home_featured, home_position)
values ('test-podium-first', 'First', true, true, 1),
       ('test-podium-second', 'Second', true, true, 2);

update public.team_members set home_position = 2 where slug = 'test-podium-first';
set constraints public.team_members_home_position_key immediate;

do $$
begin
  if (select array_agg(slug order by home_position) from public.team_members where is_home_featured)
      is distinct from array['test-podium-second', 'test-podium-first'] then
    raise exception 'Changing to an occupied position must swap both members';
  end if;

  begin
    insert into public.team_members (slug, name, is_published, is_home_featured, home_position)
    values ('test-podium-duplicate', 'Duplicate', true, true, 2);
    raise exception 'A new member must not take an occupied position';
  exception when unique_violation then
    null;
  end;
end;
$$;

-- Older clients still use the highlight checkbox without specifying a position.
insert into public.team_members (slug, name, is_published, is_home_featured)
values ('test-podium-legacy', 'Legacy', true, true);

update public.team_members set is_home_featured = false where slug = 'test-podium-first';

do $$
begin
  if (select array_agg(home_position order by slug) from public.team_members where slug in
      ('test-podium-first', 'test-podium-legacy', 'test-podium-second'))
      is distinct from array[null, 3, 1]::smallint[] then
    raise exception 'The legacy highlight checkbox must assign and release positions';
  end if;
end;
$$;

insert into auth.users (id, email) values
  ('da350000-0000-4000-a000-000000000001', 'team-update-editor@example.invalid'),
  ('da350000-0000-4000-a000-000000000002', 'team-update-visitor@example.invalid');
update public.profiles set role = 'editor' where id = 'da350000-0000-4000-a000-000000000001';

set constraints public.team_members_home_position_key deferred;
set local role authenticated;
set local request.jwt.claim.sub = 'da350000-0000-4000-a000-000000000001';

do $$
declare
  selected public.team_members;
  occupant public.team_members;
  saved public.team_members;
  moved public.team_members;
  changes jsonb;
begin
  select * into strict selected from public.team_members where slug = 'test-podium-second';
  select * into strict occupant from public.team_members where slug = 'test-podium-legacy';
  changes := to_jsonb(selected) || jsonb_build_object('home_position', occupant.home_position);

  begin
    perform public.update_team_member_podium(selected.id, selected.updated_at, null, changes);
    raise exception 'An unexpected occupant must not be displaced';
  exception when serialization_failure then
    if sqlerrm <> 'team_podium_changed' then raise; end if;
  end;

  select * into strict saved from public.update_team_member_podium(
    selected.id, selected.updated_at, occupant.id, changes
  );
  select * into strict moved from public.team_members where id = occupant.id;
  if saved.home_position is distinct from occupant.home_position
    or moved.home_position is distinct from selected.home_position
    or saved.updated_at <= selected.updated_at or moved.updated_at <= occupant.updated_at then
    raise exception 'Both sides of the swap must get a new version';
  end if;

  begin
    perform public.update_team_member_podium(occupant.id, occupant.updated_at, null,
      to_jsonb(occupant) || jsonb_build_object('home_position', 2));
    raise exception 'A displaced member must reject stale updates';
  exception when serialization_failure then
    if sqlerrm <> 'team_member_stale' then raise; end if;
  end;

  update public.team_members set name = 'Old form' where id = occupant.id and updated_at = occupant.updated_at;
  if found then raise exception 'An ordinary edit must not overwrite a displaced member'; end if;

  select * into strict saved from public.update_team_member_podium(saved.id, saved.updated_at, null,
    to_jsonb(saved) || jsonb_build_object('home_position', 2));
  if saved.home_position is distinct from 2 then
    raise exception 'Moving to the expected vacant position must succeed';
  end if;
end;
$$;

set local request.jwt.claim.sub = 'da350000-0000-4000-a000-000000000002';
do $$
begin
  perform public.update_team_member_podium(null, null, null, '{}'::jsonb);
  raise exception 'A visitor must not manage the podium';
exception when insufficient_privilege then
  null;
end;
$$;

rollback;
