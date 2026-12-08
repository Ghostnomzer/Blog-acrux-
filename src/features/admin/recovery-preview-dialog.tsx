"use client";

import { useState } from "react";

import { ConfirmationDialog, type ConfirmationRequest } from "@/components/admin/confirmation-dialog";
import { notificationDate, notificationSection, type RecoveryPreview } from "@/features/admin/notification-model";

const outcomeLabels = {
  ready: "Pode ser revertido",
  changed: "Preservado por alteração posterior",
  conflict: "Preservado por conflito",
  missing_media: "Preservado por falta de arquivo",
  unavailable: "Reversão indisponível",
};

export function RecoveryPreviewDialog({ actor, preview, busy, onCancel, onApply }: {
  actor: string;
  preview: RecoveryPreview;
  busy: boolean;
  onCancel: () => void;
  onApply: (ids: number[]) => void;
}) {
  const [selected, setSelected] = useState(() => new Set(preview.items.filter((item) => item.status === "ready").map((item) => item.notice_id)));
  const [request] = useState<ConfirmationRequest>(() => ({
    title: "Prévia da reversão em lote",
    description: `Revise os salvamentos de ${actor}, do mais recente ao mais antigo. Ao desmarcar um salvamento, ações anteriores que dependam dele também podem ficar protegidas.`,
    confirmLabel: "Reverter selecionados",
    tone: "danger",
    onConfirm: () => {},
  }));

  function toggle(id: number, checked: boolean) {
    setSelected((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <ConfirmationDialog busy={busy} confirmDisabled={selected.size === 0} onCancel={onCancel}
      onConfirm={() => onApply([...selected])} request={request}>
      {preview.items.length === 0 && <p className="text-sm text-acrux-muted">Nenhum salvamento desse período tem reversão disponível.</p>}
      <ol aria-label="Salvamentos do lote" className="grid min-w-0 gap-2">
        {preview.items.map((item) => {
          const ready = item.status === "ready";
          const details = <>
            <span className={ready ? "font-semibold text-acrux-cyan-bright" : "font-semibold text-amber-200"}>{outcomeLabels[item.status]}</span>
            <span className="block text-xs text-acrux-muted">{notificationDate(item.occurred_at)}</span>
            {item.changes.map((change, index) => (
              <span className="block [overflow-wrap:anywhere]" key={index}>
                {notificationSection(change.entity_table)} · {change.entity_label}
                {change.mode === "draft" && " (volta a rascunho)"}
              </span>
            ))}
          </>;
          return (
            <li className="min-w-0 rounded-xl border border-white/15 bg-[#020817]/55 text-sm leading-6" key={item.notice_id}>
              {ready ? (
                <label className="flex min-h-11 cursor-pointer items-start gap-3 p-3">
                  <input checked={selected.has(item.notice_id)} className="mt-1 size-5 shrink-0 accent-cyan-400"
                    disabled={busy} onChange={(event) => toggle(item.notice_id, event.target.checked)} type="checkbox" />
                  <span className="min-w-0">{details}</span>
                </label>
              ) : <div className="p-3">{details}</div>}
            </li>
          );
        })}
      </ol>
      {preview.unavailable > 0 && <p className="text-sm text-acrux-muted">{preview.unavailable} aviso(s) adicional(is) sem reversão disponível.</p>}
      <p aria-live="polite" className="text-sm font-semibold">{selected.size} salvamento(s) selecionado(s)</p>
    </ConfirmationDialog>
  );
}
