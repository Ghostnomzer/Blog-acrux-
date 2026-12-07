-- Run on a disposable Supabase database after applying the policy migration.
begin;

do $$
declare
  v_policy record;
  v_count integer := 0;
begin
  for v_policy in
    select policyname, cmd, case when cmd = 'INSERT' then with_check else qual end as predicate
    from pg_policies
    where schemaname = 'public' and tablename = 'post_categories'
      and cmd in ('ALL', 'INSERT', 'UPDATE', 'DELETE')
  loop
    if v_policy.policyname = 'post categories: admins manage' then
      if v_policy.cmd <> 'ALL' or v_policy.predicate is distinct from 'private.is_admin()' then
        raise exception 'Administrator write permissions changed';
      end if;
      continue;
    end if;

    if v_policy.cmd not in ('INSERT', 'DELETE')
      or v_policy.predicate is null
      or v_policy.predicate not like '%private.is_editor()%'
      or v_policy.predicate not like '%p.author_id%auth.uid()%'
      or v_policy.predicate not like '%p.status = ''draft''%'
      or v_policy.predicate not like '%NOT p.is_featured%'
      or v_policy.predicate not ilike '%for share of p%'
      or v_policy.predicate like '%''published''%' then
      raise exception 'Unexpected category write policy: %', v_policy.policyname;
    end if;
    v_count := v_count + 1;
  end loop;

  if v_count <> 2 then raise exception 'Expected draft-only category insert and delete policies'; end if;
end
$$;

-- Category validation must roll back the whole draft-to-published save.
insert into auth.users (id, email)
values ('96000000-0000-0000-0000-000000000001', 'category-policy-editor@example.invalid');
update public.profiles set role = 'editor'
where id = '96000000-0000-0000-0000-000000000001';
insert into public.categories (id, slug, name)
values ('96000000-0000-0000-0000-000000000002', 'category-policy-check', 'Category policy check');

set local role authenticated;
set local request.jwt.claim.sub = '96000000-0000-0000-0000-000000000001';

do $$
declare
  v_post public.posts%rowtype;
  v_after public.posts%rowtype;
  v_category constant uuid := '96000000-0000-0000-0000-000000000002';
  v_missing constant uuid := '96000000-0000-0000-0000-000000000099';
begin
  select * into strict v_post from public.save_post(null, null, 'Draft', 'category-policy-draft',
    'Excerpt', 'Body', null, '{}', '{}', 'draft', false, null, array[v_category]);
  begin
    perform * from public.save_post(v_post.id, v_post.updated_at, 'New title', v_post.slug,
      v_post.excerpt, v_post.body, null, '{}', '{}', 'published', false, now(), array[v_missing]);
    raise exception 'Publication accepted a missing category';
  exception when foreign_key_violation then null;
  end;

  select * into strict v_after from public.posts where id = v_post.id;
  if v_after is distinct from v_post or
      (select array_agg(category_id) from public.post_categories where post_id = v_post.id)
        is distinct from array[v_category] then
    raise exception 'Failed publication changed either the draft or its category links';
  end if;
end
$$;

reset role;

rollback;
