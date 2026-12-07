-- Apply the account protection at the database boundary. Trusted maintenance
-- without a signed-in user retains deliberate access to administrator roles.
create function private.protect_admin_profile_role()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    raise exception using errcode = '42501', message = 'admin_role_protected';
  end if;
  return new;
end;
$$;

create trigger protect_admin_profile_role
before update on public.profiles
for each row
when (old.role = 'admin' and old.role is distinct from new.role)
execute function private.protect_admin_profile_role();

-- Signed-in editors can edit the fields exposed in the image editor. Admin
-- operations and trusted database workflows also maintain the image links.
create function private.enforce_gallery_image_editor_update()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not private.is_admin()
    and (to_jsonb(new) - array['alt_text', 'caption', 'display_order'])
      is distinct from (to_jsonb(old) - array['alt_text', 'caption', 'display_order']) then
    raise exception using errcode = '42501', message = 'gallery_image_metadata_only';
  end if;
  return new;
end;
$$;

create trigger enforce_gallery_image_editor_update
before update on public.gallery_images
for each row execute function private.enforce_gallery_image_editor_update();

revoke all on function private.protect_admin_profile_role(),
  private.enforce_gallery_image_editor_update()
from public, anon, authenticated, service_role;
