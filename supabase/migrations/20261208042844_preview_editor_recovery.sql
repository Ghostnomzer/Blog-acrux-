create function private.recover_editor_changes(
  p_start_id bigint, p_end_id bigint, p_selection text, p_notice_ids bigint[]
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid;
  v_end_id bigint;
  v_ids bigint[];
  v_selection text;
  v_id bigint;
  v_group bigint;
  v_status text;
  v_items jsonb := '[]'::jsonb;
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

  if p_end_id is null and p_selection is null and p_notice_ids is null then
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

  if p_selection is not null then
    if p_selection is distinct from v_selection then
      raise exception using errcode = 'P0001', message = 'undo_selection_changed';
    end if;
    if p_notice_ids is not null then
      if cardinality(p_notice_ids) = 0 or array_position(p_notice_ids, null) is not null
        or not (p_notice_ids <@ v_ids) then
        raise exception using errcode = '22023', message = 'invalid_recovery_selection';
      end if;
      select array_agg(id order by id desc) into v_ids
        from unnest(v_ids) id where id = any(p_notice_ids);
    end if;
  end if;

  -- Use the actual undo rules in order. An older save can be restorable once
  -- a newer save on the same record is reverted. Roll back the entire rehearsal.
  begin
    foreach v_id in array v_ids loop
      begin
        v_status := case when private.undo_content_notification(v_id) then 'ready' else 'unavailable' end;
      exception
        when foreign_key_violation or unique_violation or check_violation or not_null_violation then
          v_status := 'conflict';
        when raise_exception then
          case sqlerrm
            when 'undo_conflict' then v_status := 'conflict';
            when 'undo_missing_media' then v_status := 'missing_media';
            when 'undo_unavailable' then v_status := 'unavailable';
            else raise;
          end case;
      end;

      if v_status = 'ready' then
        v_restored := v_restored + 1;
      else
        v_skipped := array_append(v_skipped, v_id);
      end if;

      if p_selection is null then
        select transaction_id into v_group from private.content_notification_undo where notification_id = v_id;
        if v_status = 'conflict' and exists (
          select 1 from private.content_notification_undo u
          join private.content_notifications n on n.id = u.notification_id
          where u.transaction_id = v_group
            and private.content_entity_snapshot(n.entity_table, n.entity_id) is distinct from u.after_snapshot
        ) then
          v_status := 'changed';
        end if;
        v_items := v_items || (
          select jsonb_build_array(jsonb_build_object(
            'notice_id', v_id,
            'status', v_status,
            'occurred_at', max(n.occurred_at),
            'changes', jsonb_agg(jsonb_build_object(
              'entity_label', n.entity_label, 'entity_table', n.entity_table, 'mode', u.mode
            ) order by n.id)
          ))
          from private.content_notification_undo u
          join private.content_notifications n on n.id = u.notification_id
          where u.transaction_id = v_group
        );
      end if;
    end loop;

    if p_selection is null then
      raise exception using errcode = 'ZX001', message = 'rollback_recovery_preview';
    end if;
  exception
    when sqlstate 'ZX001' then
      if p_selection is not null or sqlerrm <> 'rollback_recovery_preview' then raise; end if;
  end;

  if p_selection is null then
    return jsonb_build_object('end_id', v_end_id, 'selection', v_selection,
      'eligible_saves', cardinality(v_ids), 'unavailable_notices', v_unavailable, 'items', v_items);
  end if;

  return jsonb_build_object('restored_saves', v_restored, 'skipped_notice_ids', v_skipped);
end;
$$;

create or replace function private.recover_editor_changes(
  p_start_id bigint, p_end_id bigint, p_selection text
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.recover_editor_changes(p_start_id, p_end_id, p_selection, null);
$$;

create function public.recover_editor_changes(
  p_start_id bigint, p_end_id bigint, p_selection text, p_notice_ids bigint[]
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.recover_editor_changes(p_start_id, p_end_id, p_selection, p_notice_ids);
$$;

revoke all on function private.recover_editor_changes(bigint, bigint, text, bigint[]),
  public.recover_editor_changes(bigint, bigint, text, bigint[])
from public, anon, authenticated, service_role;
grant execute on function private.recover_editor_changes(bigint, bigint, text, bigint[]),
  public.recover_editor_changes(bigint, bigint, text, bigint[]) to authenticated;

notify pgrst, 'reload schema';
