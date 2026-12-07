create index content_notifications_editor_history_idx
  on private.content_notifications (recipient_user_id, actor_id, id desc)
  where actor_kind = 'user' and actor_role = 'editor';

-- The preview fixes both the end of the window and the set of original saves.
-- Recovery reuses the individual undo checks inside one database request.
create function private.recover_editor_changes(
  p_start_id bigint, p_end_id bigint, p_selection text
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid;
  v_end_id bigint;
  v_ids bigint[];
  v_selection text;
  v_id bigint;
  v_unavailable bigint;
  v_restored integer := 0;
  v_skipped bigint[] := '{}';
begin
  if not private.is_content_notification_owner() or not private.is_admin() then
    raise exception using errcode = '42501', message = 'undo_not_allowed';
  end if;

  select actor_id into v_actor
    from private.content_notifications
    where id = p_start_id and recipient_user_id = auth.uid()
      and actor_kind = 'user' and actor_role = 'editor';
  if v_actor is null then raise exception using errcode = 'P0001', message = 'undo_unavailable'; end if;

  if p_end_id is null and p_selection is null then
    select max(id) into v_end_id
      from private.content_notifications
      where recipient_user_id = auth.uid() and actor_id = v_actor
        and actor_kind = 'user' and actor_role = 'editor';
  elsif p_end_id >= p_start_id and p_selection is not null then
    v_end_id := p_end_id;
  else
    raise exception using errcode = '22023', message = 'invalid_recovery_window';
  end if;

  with notices as (
    select n.id, u.transaction_id, u.undone_at,
      u.mode is not null and not exists (
        select 1 from private.content_notification_undo peer
        join private.content_notifications source on source.id = peer.notification_id
        where peer.transaction_id = u.transaction_id and (
          peer.mode is null or source.recipient_user_id is distinct from auth.uid()
          or source.actor_id is distinct from v_actor
        )
      ) as reversible
    from private.content_notifications n
    left join private.content_notification_undo u on u.notification_id = n.id
    where n.recipient_user_id = auth.uid() and n.actor_id = v_actor
      and n.actor_kind = 'user' and n.actor_role = 'editor'
      and n.id between p_start_id and v_end_id
  ), saves as (
    select max(id) as id from notices
    where reversible and undone_at is null
    group by transaction_id
  )
  select coalesce((select array_agg(id order by id desc) from saves), '{}'::bigint[]),
    (select count(*) from notices where not reversible and undone_at is null)
  into v_ids, v_unavailable;

  v_selection := encode(sha256(convert_to(v_ids::text, 'UTF8')), 'hex');

  if p_selection is null then
    return jsonb_build_object('end_id', v_end_id, 'selection', v_selection,
      'eligible_saves', cardinality(v_ids), 'unavailable_notices', v_unavailable);
  end if;

  if p_selection is distinct from v_selection then
    raise exception using errcode = 'P0001', message = 'undo_selection_changed';
  end if;

  foreach v_id in array v_ids loop
    begin
      if private.undo_content_notification(v_id) then
        v_restored := v_restored + 1;
      else
        v_skipped := array_append(v_skipped, v_id);
      end if;
    exception
      when foreign_key_violation or unique_violation or check_violation or not_null_violation then
        v_skipped := array_append(v_skipped, v_id);
      when raise_exception then
        if sqlerrm not in ('undo_conflict', 'undo_missing_media', 'undo_unavailable') then raise; end if;
        v_skipped := array_append(v_skipped, v_id);
    end;
  end loop;

  return jsonb_build_object('restored_saves', v_restored, 'skipped_notice_ids', v_skipped);
end;
$$;

create function public.recover_editor_changes(
  p_start_id bigint, p_end_id bigint default null, p_selection text default null
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.recover_editor_changes(p_start_id, p_end_id, p_selection);
$$;

revoke all on function private.recover_editor_changes(bigint, bigint, text),
  public.recover_editor_changes(bigint, bigint, text)
from public, anon, authenticated, service_role;
grant execute on function private.recover_editor_changes(bigint, bigint, text),
  public.recover_editor_changes(bigint, bigint, text) to authenticated;

notify pgrst, 'reload schema';
