create function private.bump_team_member_updated_at()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  -- A swap also updates the displaced member, including within the same transaction.
  new.updated_at := greatest(pg_catalog.clock_timestamp(), old.updated_at + interval '1 microsecond');
  return new;
end;
$$;

revoke all on function private.bump_team_member_updated_at() from public, anon, authenticated;

drop trigger team_members_set_updated_at on public.team_members;
create trigger team_members_set_updated_at
before update on public.team_members
for each row execute function private.bump_team_member_updated_at();

create function public.update_team_member_podium(
  p_member_id uuid,
  p_expected_updated_at timestamptz,
  p_expected_occupant_id uuid,
  p_changes jsonb
)
returns setof public.team_members language plpgsql security invoker set search_path = ''
as $$
declare
  v_changes public.team_members;
  v_member public.team_members;
  v_occupant_id uuid;
begin
  if auth.uid() is null or private.is_editor() is not true then
    raise exception using errcode = '42501', message = 'An editor or administrator session is required';
  end if;

  v_changes := pg_catalog.jsonb_populate_record(null::public.team_members, p_changes);
  if v_changes.home_position is null or v_changes.home_position not between 1 and 3 then
    raise exception using errcode = '22023', message = 'A valid podium position is required';
  end if;

  -- Protect the observed occupant, including an empty destination, against
  -- inserts and direct updates through other existing save paths.
  lock table public.team_members in share row exclusive mode;

  select * into v_member from public.team_members where id = p_member_id;
  if not found or v_member.updated_at is distinct from p_expected_updated_at then
    raise exception using errcode = '40001', message = 'team_member_stale';
  end if;

  select id into v_occupant_id from public.team_members
  where home_position = v_changes.home_position and id <> p_member_id;
  if v_occupant_id is distinct from p_expected_occupant_id then
    raise exception using errcode = '40001', message = 'team_podium_changed';
  end if;

  return query update public.team_members set
    name = v_changes.name,
    slug = v_changes.slug,
    area = v_changes.area,
    role_title = v_changes.role_title,
    short_bio = v_changes.short_bio,
    photo_path = v_changes.photo_path,
    display_order = v_changes.display_order,
    is_published = v_changes.is_published,
    is_home_featured = true,
    home_position = v_changes.home_position
  where id = p_member_id
  returning *;
end;
$$;

revoke all on function public.update_team_member_podium(uuid, timestamptz, uuid, jsonb) from public, anon;
grant execute on function public.update_team_member_podium(uuid, timestamptz, uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
