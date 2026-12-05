alter policy "posts: editors create drafts" on public.posts
  with check ((select private.is_editor()) and author_id = (select auth.uid())
    and not is_featured and (
      (status = 'draft' and published_at is null)
      or (status = 'published' and published_at <= now() + interval '5 minutes')
    ));
alter policy "posts: editors create drafts" on public.posts
  rename to "posts: editors create own posts";

alter policy "posts: editors update own drafts" on public.posts
  with check ((select private.is_editor()) and author_id = (select auth.uid())
    and not is_featured and (
      (status = 'draft' and published_at is null)
      or (status = 'published' and published_at <= now() + interval '5 minutes')
    ));

-- save_post writes category links after updating the publication state.
alter policy "post categories: editors add to own drafts" on public.post_categories
  with check ((select private.is_editor()) and exists (
    select 1 from public.posts p where p.id = post_id
      and p.author_id = (select auth.uid())
      and p.status in ('draft', 'published') and not p.is_featured
  ));
alter policy "post categories: editors add to own drafts" on public.post_categories
  rename to "post categories: editors add to own posts";

alter policy "post categories: editors remove from own drafts" on public.post_categories
  using ((select private.is_editor()) and exists (
    select 1 from public.posts p where p.id = post_id
      and p.author_id = (select auth.uid())
      and p.status in ('draft', 'published') and not p.is_featured
  ));
alter policy "post categories: editors remove from own drafts" on public.post_categories
  rename to "post categories: editors remove from own posts";

create or replace function public.enforce_editor_post_mutation()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if private.is_admin() then
    return new;
  end if;

  if not private.is_editor() then
    raise exception using errcode = '42501', message = 'Editor role required';
  end if;

  if tg_op = 'UPDATE' then
    if old.author_id is distinct from auth.uid() or old.status <> 'draft' then
      raise exception using errcode = '42501', message = 'Editors can only update their own drafts';
    end if;
  end if;

  if new.author_id is distinct from auth.uid() or new.is_featured
    or not coalesce(
      (new.status = 'draft' and new.published_at is null)
      or (new.status = 'published' and new.published_at <= now() + interval '5 minutes'), false
    ) then
    raise exception using errcode = '42501', message = 'Editors can only save or publish their own non-featured posts';
  end if;

  return new;
end;
$$;
