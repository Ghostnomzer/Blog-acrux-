-- Allow editors to create and update panel content using the existing role check.

create policy "seasons: editors insert" on public.seasons
  for insert to authenticated with check ((select private.is_editor()));

create policy "seasons: editors update" on public.seasons
  for update to authenticated using ((select private.is_editor())) with check ((select private.is_editor()));

create policy "team members: editors insert" on public.team_members
  for insert to authenticated with check ((select private.is_editor()));

create policy "team members: editors update" on public.team_members
  for update to authenticated using ((select private.is_editor())) with check ((select private.is_editor()));

create policy "team areas: editors insert" on public.team_areas
  for insert to authenticated with check ((select private.is_editor()));

create policy "team areas: editors update" on public.team_areas
  for update to authenticated using ((select private.is_editor())) with check ((select private.is_editor()));

create policy "projects: editors insert" on public.projects
  for insert to authenticated with check ((select private.is_editor()));

create policy "projects: editors update" on public.projects
  for update to authenticated using ((select private.is_editor())) with check ((select private.is_editor()));

create policy "competitions: editors insert" on public.competitions
  for insert to authenticated with check ((select private.is_editor()));

create policy "competitions: editors update" on public.competitions
  for update to authenticated using ((select private.is_editor())) with check ((select private.is_editor()));

create policy "robots: editors insert" on public.robots
  for insert to authenticated with check ((select private.is_editor()));

create policy "robots: editors update" on public.robots
  for update to authenticated using ((select private.is_editor())) with check ((select private.is_editor()));

create policy "achievements: editors insert" on public.achievements
  for insert to authenticated with check ((select private.is_editor()));

create policy "achievements: editors update" on public.achievements
  for update to authenticated using ((select private.is_editor())) with check ((select private.is_editor()));

create policy "galleries: editors insert" on public.galleries
  for insert to authenticated with check ((select private.is_editor()));

create policy "galleries: editors update" on public.galleries
  for update to authenticated using ((select private.is_editor())) with check ((select private.is_editor()));

create policy "sponsors: editors insert" on public.sponsors
  for insert to authenticated with check ((select private.is_editor()));

create policy "sponsors: editors update" on public.sponsors
  for update to authenticated using ((select private.is_editor())) with check ((select private.is_editor()));

create policy "robot team members: editors insert" on public.robot_team_members
  for insert to authenticated with check ((select private.is_editor()));

create policy "project team members: editors insert" on public.project_team_members
  for insert to authenticated with check ((select private.is_editor()));

create policy "competition team members: editors insert" on public.competition_team_members
  for insert to authenticated with check ((select private.is_editor()));

alter policy "about page: public published or admins read" on public.about_page
  using (is_published or (select private.is_editor()));
alter policy "about page: public published or admins read" on public.about_page
  rename to "about page: public published or editors read";
create policy "about page: editors insert" on public.about_page
  for insert to authenticated with check ((select private.is_editor()));
create policy "about page: editors update" on public.about_page
  for update to authenticated using ((select private.is_editor()))
  with check ((select private.is_editor()));
