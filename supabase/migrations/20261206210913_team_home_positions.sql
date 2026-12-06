alter table public.team_members
  add column home_position smallint;

with ranked as (
  select id, row_number() over (order by display_order, name, id) as position
  from public.team_members
  where is_home_featured
)
update public.team_members as member
set home_position = ranked.position
from ranked
where member.id = ranked.id;

alter table public.team_members
  add constraint team_members_home_position_range check (home_position between 1 and 3),
  add constraint team_members_home_position_featured
    check (is_home_featured = (home_position is not null) and (not is_home_featured or is_published)),
  -- The two rows can temporarily share a position while the swap trigger runs.
  add constraint team_members_home_position_key unique (home_position) deferrable initially deferred;

create or replace function public.enforce_team_home_featured_limit()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if not new.is_home_featured then
    new.home_position := null;
    return new;
  end if;

  if not new.is_published then
    raise exception 'Um integrante precisa estar publicado para aparecer na Home';
  end if;

  -- Older clients set only is_home_featured.
  if new.home_position is null then
    select slot into new.home_position
    from generate_series(1, 3) as available(slot)
    where not exists (
      select 1 from public.team_members
      where home_position = available.slot and id <> new.id
    )
    order by slot
    limit 1;

    if new.home_position is null then
      raise exception 'A Home já possui três integrantes em destaque';
    end if;
  end if;

  return new;
end;
$$;

create function private.swap_team_home_position()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  update public.team_members
  set home_position = old.home_position
  where home_position = new.home_position and id <> new.id;
  return null;
end;
$$;

create trigger team_members_swap_home_position
after update of home_position on public.team_members
for each row
when (old.home_position is not null and new.home_position is not null
  and old.home_position <> new.home_position)
execute function private.swap_team_home_position();
