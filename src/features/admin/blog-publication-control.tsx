"use client";

import { FunctionsHttpError } from "@supabase/supabase-js";
import { useState } from "react";

import { useAdminConfirm } from "@/components/admin/admin-confirmation-provider";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const workflowUrl = "https://github.com/Ghostnomzer/Blog-acrux-/actions/workflows/deploy-pages.yml";

export function BlogPublicationControl({ disabled, unsaved }: { disabled: boolean; unsaved: boolean }) {
  const confirm = useAdminConfirm();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ message: string; error?: boolean }>();

  async function publish() {
    if (busy || disabled) return;
    const approved = await confirm({
      title: "Republicar o blog?",
      description: "O site será atualizado com as matérias publicadas e salvas no momento da atualização. Matérias retiradas sairão dos endereços públicos após a conclusão.",
      confirmLabel: "Solicitar republicação",
    });
    if (!approved) return;

    setBusy(true);
    setResult(undefined);
    try {
      const supabase = createSupabaseBrowserClient();
      if (!supabase) throw new Error("Supabase unavailable");
      const { data, error } = await supabase.functions.invoke<{ code: string }>("admin-publish-blog", { body: {} });
      if (error instanceof FunctionsHttpError) {
        if (error.context.status === 401 || error.context.status === 403) {
          setResult({ message: "Sua sessão não tem autorização para republicar o blog. Entre novamente com uma conta administradora.", error: true });
          return;
        }
        const response = await error.context.json().catch(() => null);
        if (response?.code === "github_not_configured") {
          setResult({ message: "A publicação direta aguarda a configuração da integração com o GitHub. Para publicar agora, abra o GitHub e selecione Run workflow.", error: true });
          return;
        }
      }
      if (error || data?.code !== "publication_requested") throw error ?? new Error("Unexpected publication response");
      setResult({ message: "Republicação solicitada. Acompanhe a conclusão no GitHub." });
    } catch {
      setResult({ message: "Não foi possível confirmar a solicitação. Confira se há uma publicação em andamento no GitHub antes de tentar novamente.", error: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="glass-panel mt-6 flex min-w-0 flex-wrap items-center justify-between gap-x-5 gap-y-3 rounded-2xl p-4 sm:p-5">
      <div className="min-w-0">
        <h2 className="font-bold text-white">Publicação do blog</h2>
        <p className="mt-1 text-sm text-acrux-muted">{unsaved ? "Salve ou descarte as alterações antes de republicar." : "Atualize os links públicos após salvar ou retirar uma matéria."}</p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
        <button className="button-secondary min-h-11" disabled={disabled || busy} onClick={() => void publish()} type="button">
          {busy ? "Solicitando…" : "Republicar blog"}
        </button>
        <a className="inline-flex min-h-11 items-center text-sm font-semibold text-acrux-cyan-bright underline" href={workflowUrl} rel="noreferrer" target="_blank">
          Abrir publicação no GitHub
        </a>
      </div>
      {result && <p className="w-full break-words text-sm text-acrux-muted" role={result.error ? "alert" : "status"}>{result.message}</p>}
    </div>
  );
}
