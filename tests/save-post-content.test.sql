-- Run on a disposable Supabase database after applying the migrations.
begin;

insert into auth.users (id) values
  ('75000000-0000-0000-0000-000000000001'),
  ('75000000-0000-0000-0000-000000000002');
update public.profiles set role = 'editor' where id = '75000000-0000-0000-0000-000000000001';
update public.profiles set role = 'admin' where id = '75000000-0000-0000-0000-000000000002';
insert into private.content_notification_config (recipient_user_id)
values ('75000000-0000-0000-0000-000000000002')
on conflict (singleton) do update set recipient_user_id = excluded.recipient_user_id;
set constraints all immediate;
set constraints all deferred;
set local role authenticated;
set local request.jwt.claim.sub = '75000000-0000-0000-0000-000000000001';

do $$
declare
  v_post public.posts%rowtype;
  v_blocks jsonb := '[{"type":"text","text":"Primeiro"},{"type":"image","path":"posts/robo.jpg","alt":"Robô"},{"type":"text","text":"Segundo"}]';
begin
  select * into strict v_post from public.save_post(null, null, 'Legacy post', 'test-blog-blocks-draft',
    'Summary', 'Legacy body', null, '{}', '{}', 'draft', false, null, '{}');
  if v_post.content_blocks is not null then raise exception 'Legacy callers lost the legacy format'; end if;

  select * into strict v_post from public.save_post(v_post.id, v_post.updated_at, 'Legacy post', 'test-blog-blocks-draft',
    'Summary', E'Primeiro\n\nSegundo', 'posts/robo.jpg', '{posts/robo.jpg}', '{}', 'draft', false, null, '{}', v_blocks);
  if v_post.content_blocks is distinct from v_blocks then raise exception 'The draft lost its block order'; end if;

  begin
    perform * from public.save_post(v_post.id, v_post.updated_at, v_post.title, v_post.slug, v_post.excerpt,
      v_post.body, v_post.cover_path, v_post.image_paths, '{}', 'draft', false, null, '{}');
    raise exception 'An old editor discarded structured content';
  exception when invalid_parameter_value then null;
  end;

  begin
    perform * from public.save_post(v_post.id, v_post.updated_at, v_post.title, v_post.slug, v_post.excerpt,
      v_post.body, v_post.cover_path, '{}', '{}', 'draft', false, null, '{}', v_blocks);
    raise exception 'Mismatched image references were accepted';
  exception when invalid_parameter_value then null;
  end;

  select * into strict v_post from public.save_post(null, null, 'Mixed post', 'test-blog-blocks-published',
    'Summary', E'Primeiro\n\nSegundo', 'posts/robo.jpg', '{posts/robo.jpg}', '{}', 'published', false, now(), '{}', v_blocks);
  if v_post.status <> 'published' or v_post.content_blocks is distinct from v_blocks then
    raise exception 'The editor could not publish mixed content';
  end if;

  begin
    perform * from public.save_post(v_post.id, v_post.updated_at, v_post.title, v_post.slug, v_post.excerpt,
      v_post.body, v_post.cover_path, v_post.image_paths, '{}', 'draft', false, null, '{}', v_blocks);
    raise exception 'An editor edited an already published post';
  exception when insufficient_privilege then null;
  end;
end;
$$;
rollback;
