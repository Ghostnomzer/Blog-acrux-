-- Run only against a disposable database after applying the hardening migration.
begin;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.profiles'::regclass and tgname = 'protect_admin_profile_role'
  ) or not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.gallery_images'::regclass and tgname = 'enforce_gallery_image_editor_update'
  ) then
    raise exception 'The permission guards must be installed before running this test';
  end if;
end;
$$;

insert into auth.users (id, email) values
  ('ab100000-0000-0000-0000-000000000001', 'permission-admin@example.invalid'),
  ('ab100000-0000-0000-0000-000000000002', 'permission-other-admin@example.invalid'),
  ('ab100000-0000-0000-0000-000000000003', 'permission-editor@example.invalid');

update public.profiles set role = 'admin'
where id in ('ab100000-0000-0000-0000-000000000001', 'ab100000-0000-0000-0000-000000000002');
update public.profiles set role = 'editor'
where id = 'ab100000-0000-0000-0000-000000000003';

insert into public.galleries (id, slug, title) values
  ('ab100000-0000-0000-0000-000000000004', 'permissions-original', 'Permission original'),
  ('ab100000-0000-0000-0000-000000000005', 'permissions-destination', 'Permission destination');

set local role authenticated;
set local request.jwt.claim.sub = 'ab100000-0000-0000-0000-000000000001';

do $$
begin
  update public.profiles set display_name = 'Profile metadata still editable'
  where id = 'ab100000-0000-0000-0000-000000000002';
  if not found then raise exception 'Ordinary administrator profile edits must still work'; end if;

  begin
    update public.profiles set role = 'editor'
    where id = 'ab100000-0000-0000-0000-000000000002';
    raise exception 'A signed-in account was able to demote an administrator';
  exception when insufficient_privilege then
    if sqlerrm <> 'admin_role_protected' then raise; end if;
  end;

  update public.profiles set role = 'visitor'
  where id = 'ab100000-0000-0000-0000-000000000003';
  if not found then raise exception 'Administrators must be able to suspend editors'; end if;
  update public.profiles set role = 'editor'
  where id = 'ab100000-0000-0000-0000-000000000003';
  if not found then raise exception 'Administrators must be able to reinstate editors'; end if;
end;
$$;

set local request.jwt.claim.sub = 'ab100000-0000-0000-0000-000000000003';

do $$
begin
  insert into public.gallery_images (gallery_id, storage_path, alt_text)
  values ('ab100000-0000-0000-0000-000000000004', 'permissions/original.jpg', 'Original description');
  update public.gallery_images
  set alt_text = 'Updated description', caption = 'A caption', display_order = 2
  where storage_path = 'permissions/original.jpg';
  if not found then raise exception 'Editors must be able to update image metadata'; end if;

  begin
    update public.gallery_images set gallery_id = 'ab100000-0000-0000-0000-000000000005'
    where storage_path = 'permissions/original.jpg';
    raise exception 'An editor was able to reassign an image';
  exception when insufficient_privilege then
    if sqlerrm <> 'gallery_image_metadata_only' then raise; end if;
  end;
  begin
    update public.gallery_images set storage_path = 'permissions/replacement.jpg'
    where storage_path = 'permissions/original.jpg';
    raise exception 'An editor was able to replace an image file reference';
  exception when insufficient_privilege then
    if sqlerrm <> 'gallery_image_metadata_only' then raise; end if;
  end;
end;
$$;

set local request.jwt.claim.sub = 'ab100000-0000-0000-0000-000000000001';

do $$
begin
  update public.gallery_images set gallery_id = 'ab100000-0000-0000-0000-000000000005'
  where storage_path = 'permissions/original.jpg';
  if not found then raise exception 'Administrator gallery maintenance must still work'; end if;
end;
$$;

reset role;
set local request.jwt.claim.sub = '';

do $$
begin
  update public.profiles set role = 'editor'
  where id = 'ab100000-0000-0000-0000-000000000002';
  if not found then raise exception 'Trusted administrator role maintenance must still work'; end if;
end;
$$;

rollback;
