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

rollback;
