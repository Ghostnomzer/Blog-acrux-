"use client";

import type { ChangeEvent, FormEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { AdminWorkspace } from "@/components/admin/admin-workspace";
import { useAdminConfirm } from "@/components/admin/admin-confirmation-provider";
import { useAdminDraftProtection } from "@/components/admin/admin-draft-protection";
import type { AdminSession } from "@/components/admin/admin-gate";
import { ConfirmationDialog, type ConfirmationRequest } from "@/components/admin/confirmation-dialog";
import { slugify } from "@/lib/content/slug";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { uploadPublicImage } from "@/lib/supabase/storage";
import { useContentImageUrl } from "@/lib/supabase/use-content-image-url";
import type { Database } from "@/types/database";
import { focusAdminEditor } from "@/utils/focus-admin-editor";

type TeamMemberRow = Database["public"]["Tables"]["team_members"]["Row"];
type TeamAreaRow = Database["public"]["Tables"]["team_areas"]["Row"];

interface TeamDraft {
  area: string;
  displayOrder: string;
  id: string | null;
  isPublished: boolean;
  homePosition: number | null;
  name: string;
  photoPath: string | null;
  roleTitle: string;
  shortBio: string;
  slug: string;
}

const emptyDraft: TeamDraft = {
  id: null,
  name: "",
  slug: "",
  area: "",
  roleTitle: "",
  shortBio: "",
  photoPath: null,
  displayOrder: "0",
  isPublished: false,
  homePosition: null,
};

function toDraft(member: TeamMemberRow): TeamDraft {
  return {
    id: member.id,
    name: member.name,
    slug: member.slug,
    area: member.area ?? "",
    roleTitle: member.role_title ?? "",
    shortBio: member.short_bio ?? "",
    photoPath: member.photo_path,
    displayOrder: String(member.display_order),
    isPublished: member.is_published,
    homePosition: member.home_position,
  };
}

function getNumber(value: string) {
  const result = Number.parseInt(value, 10);
  return Number.isFinite(result) && result >= 0 ? result : 0;
}

interface TeamManagerProps {
  session: AdminSession;
}

export function TeamManager({ session }: TeamManagerProps) {
  const confirm = useAdminConfirm();
  const listRef = useRef<HTMLElement>(null);
  const editorRef = useRef<HTMLFormElement>(null);
  const [members, setMembers] = useState<TeamMemberRow[]>([]);
  const [areas, setAreas] = useState<TeamAreaRow[]>([]);
  const [areaOrders, setAreaOrders] = useState<Record<string, string>>({});
  const [newArea, setNewArea] = useState("");
  const [draft, setDraft] = useState<TeamDraft>(emptyDraft);
  const [originalMember, setOriginalMember] = useState<TeamMemberRow | null>(null);
  const [memberStale, setMemberStale] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isSavingAreas, setIsSavingAreas] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<ConfirmationRequest | null>(null);

  const canManage = session.role === "admin" || session.role === "editor";
  const canDelete = session.role === "admin";
  const isBusy = isSaving || isUploading || isSavingAreas;
  const memberDirty = canManage && JSON.stringify(draft) !== JSON.stringify(originalMember ? toDraft(originalMember) : emptyDraft);
  const latestMember = memberStale ? members.find((member) => member.id === originalMember?.id && member.updated_at !== originalMember.updated_at) : null;
  const areasDirty = areas.some((area) => areaOrders[area.name] !== String(area.display_order)) || Boolean(newArea.trim());
  useAdminDraftProtection({ dirty: memberDirty || (canManage && areasDirty), busy: isBusy, discardDescription: "As alterações deste integrante e das áreas da equipe serão descartadas." });
  const podium = new Map(members.map((member) => [member.home_position, member]));
  podium.delete(null);
  const selectedOccupant = podium.get(draft.homePosition);
  const swapsPosition = selectedOccupant && selectedOccupant.id !== draft.id;
  const browserClient = createSupabaseBrowserClient();
  const photoUrl = useContentImageUrl(browserClient, "avatars", draft.photoPath);

  const loadMembers = useCallback(async (preserveAreaOrders = false) => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("A conexão com o Supabase não está disponível neste ambiente.");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const [{ data, error: loadError }, { data: areaData, error: areaError }] = await Promise.all([
      supabase.from("team_members").select("*").order("display_order").order("name"),
      supabase.from("team_areas").select("*").order("display_order").order("name"),
    ]);

    if (loadError) {
      setError("Não foi possível carregar os integrantes.");
    } else {
      setMembers(data ?? []);
    }
    if (areaError) {
      setError("Não foi possível carregar as áreas da equipe.");
    } else {
      setAreas(areaData ?? []);
      setAreaOrders((current) => Object.fromEntries((areaData ?? []).map((area) => [area.name, preserveAreaOrders ? current[area.name] ?? String(area.display_order) : String(area.display_order)])));
    }

    setIsLoading(false);
  }, []);

  async function saveAreaOrders(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || isBusy) return;
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    setError(null);
    setFeedback(null);
    setIsSavingAreas(true);
    try {
      const { error: saveError } = await supabase.from("team_areas").upsert(
        areas.map((area) => ({ name: area.name, display_order: getNumber(areaOrders[area.name] ?? "0") })),
        { onConflict: "name" },
      );
      if (saveError) throw saveError;
      setFeedback("Ordem das áreas atualizada.");
      await loadMembers();
    } catch {
      setError("Não foi possível salvar a ordem das áreas.");
    } finally {
      setIsSavingAreas(false);
    }
  }

  async function addArea() {
    if (!canManage || isBusy) return;
    const name = newArea.trim();
    if (!name) return;
    if (areas.some((area) => area.name.toLocaleLowerCase("pt-BR") === name.toLocaleLowerCase("pt-BR"))) {
      setError("Essa área já está cadastrada.");
      return;
    }
    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;
    setError(null);
    setFeedback(null);
    setIsSavingAreas(true);
    try {
      const { error: addError } = await supabase.from("team_areas").insert({
        name,
        display_order: Math.max(0, ...areas.map((area) => area.display_order)) + 1,
      });
      if (addError) throw addError;
      setNewArea("");
      setFeedback("Área adicionada. Agora você pode selecioná-la no perfil de um integrante.");
      await loadMembers(true);
    } catch {
      setError("Não foi possível adicionar a área.");
    } finally {
      setIsSavingAreas(false);
    }
  }

  function askDeleteArea(name: string) {
    if (!canDelete || isBusy || members.some((member) => member.area === name)) return;
    setConfirmation({
      title: `Excluir a área ${name}?`,
      description: "A área será removida da lista de classificação. Nenhum integrante será excluído.",
      confirmLabel: "Excluir área",
      tone: "danger",
      onConfirm: async () => {
        const supabase = createSupabaseBrowserClient();
        if (!supabase) return;
        setError(null);
        setFeedback(null);
        setIsSavingAreas(true);
        try {
          const { error: deleteError, count } = await supabase.from("team_areas").delete({ count: "exact" }).eq("name", name);
          if (deleteError) {
            setError(deleteError.code === "23503" ? `A área ${name} possui integrantes. Mova-os para outra área antes de excluí-la.` : "Não foi possível excluir a área.");
            return;
          }
          if (count !== 1) {
            setError("A área não foi encontrada. Atualize a página e tente novamente.");
            return;
          }
          setDraft((current) => current.area === name ? { ...current, area: "" } : current);
          setFeedback(`Área ${name} excluída.`);
          await loadMembers(true);
        } finally {
          setIsSavingAreas(false);
        }
      },
    });
  }

  async function confirmAreaAction() {
    if (!confirmation || isBusy) return;
    try {
      await confirmation.onConfirm();
    } catch {
      setError("Não foi possível excluir a área. Tente novamente.");
    } finally {
      setConfirmation(null);
    }
  }

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  function updateName(name: string) {
    setDraft((current) => ({
      ...current,
      name,
      slug: current.slug === slugify(current.name) ? slugify(name) : current.slug,
    }));
  }

  async function selectMember(next: TeamMemberRow | null) {
    if (isBusy || isLoading) return;
    if (memberDirty && !await confirm({ title: "Descartar alterações?", description: "As alterações não salvas deste integrante serão perdidas.", confirmLabel: "Descartar alterações", tone: "danger" })) return;
    setDraft(next ? toDraft(next) : emptyDraft);
    setOriginalMember(next);
    setMemberStale(false);
    setError(null);
    setFeedback(null);
    focusAdminEditor(editorRef.current);
  }

  async function refreshStaleMember() {
    setMemberStale(true);
    await loadMembers(true);
  }

  async function uploadPhoto(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = "";
    if (!file || !canManage || isBusy) return;
    const memberId = draft.id;

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setError(null);
    setFeedback(null);
    setIsUploading(true);

    try {
      const path = await uploadPublicImage(supabase, "avatars", "team", file);
      setDraft((current) => current.id === memberId ? { ...current, photoPath: path } : current);
      setFeedback("Foto enviada. Salve o perfil para vinculá-la ao integrante.");
    } catch {
      setError("Não foi possível enviar a foto. Verifique o formato e o tamanho do arquivo.");
    } finally {
      setIsUploading(false);
    }
  }

  async function saveMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || isBusy || isLoading || memberStale) return;

    const name = draft.name.trim();
    const slug = slugify(draft.slug);

    if (!name || !slug) {
      setError("Preencha nome e endereço do perfil antes de salvar.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setError(null);
    setFeedback(null);
    setIsSaving(true);

    const payload = {
      name,
      slug,
      area: draft.area || null,
      role_title: draft.roleTitle.trim() || null,
      short_bio: draft.shortBio.trim() || null,
      photo_path: draft.photoPath,
      display_order: getNumber(draft.displayOrder),
      is_published: draft.isPublished,
      is_home_featured: draft.homePosition !== null,
      home_position: draft.homePosition,
    };

    try {
      const positionChanged = originalMember && draft.homePosition !== null && draft.homePosition !== originalMember.home_position;
      const result = !originalMember
        ? await supabase.from("team_members").insert(payload).select().single()
        : positionChanged
          ? await supabase.rpc("update_team_member_podium", {
            p_member_id: originalMember.id,
            p_expected_updated_at: originalMember.updated_at,
            p_expected_occupant_id: swapsPosition ? selectedOccupant.id : null,
            p_changes: payload,
          }).single()
          : await supabase.from("team_members").update(payload).eq("id", originalMember.id).eq("updated_at", originalMember.updated_at).select().single();
      if (result.error || !result.data) {
        if (originalMember && (result.error?.code === "PGRST116" || result.error?.message === "team_member_stale")) {
          await refreshStaleMember();
        } else if (result.error?.message === "team_podium_changed" || result.error?.message.includes("team_members_home_position_key") || result.error?.code === "40P01") {
          await loadMembers(true);
          setError("O pódio foi alterado. Confira as posições e tente salvar novamente.");
        } else {
          setError(result.error?.code === "23505" ? "Esse endereço de perfil já está em uso." : "Não foi possível salvar o integrante.");
        }
        return;
      }
      setDraft(toDraft(result.data));
      setOriginalMember(result.data);
      setFeedback(draft.id ? "Perfil atualizado." : "Integrante cadastrado.");
      await loadMembers(true);
    } catch {
      setError("Não foi possível salvar o integrante.");
    } finally {
      setIsSaving(false);
    }
  }

  function deleteMember() {
    if (!originalMember || !canDelete || isBusy || isLoading || memberStale) return;
    const member = originalMember;
    setConfirmation({
      title: "Excluir integrante?",
      description: `O perfil de ${draft.name} será excluído definitivamente. A foto enviada continuará no acervo de mídia.`,
      confirmLabel: "Excluir integrante",
      tone: "danger",
      onConfirm: async () => {
        const supabase = createSupabaseBrowserClient();
        if (!supabase) return;
        setError(null);
        setIsSaving(true);
        try {
          const { error: deleteError } = await supabase.from("team_members").delete().eq("id", member.id).eq("updated_at", member.updated_at).select("id").single();
          if (deleteError) {
            if (deleteError.code === "PGRST116") await refreshStaleMember();
            else setError("Não foi possível excluir o integrante.");
            return;
          }
          setDraft(emptyDraft);
          setOriginalMember(null);
          setFeedback("Perfil excluído. A foto enviada permanece guardada no acervo de mídia.");
          await loadMembers(true);
        } finally {
          setIsSaving(false);
        }
      },
    });
  }

  return (
    <AdminWorkspace
      description="Cadastre os perfis e organize as áreas da equipe."
      section="equipe"
      session={session}
      title="Gerenciar equipe"
    >
      {error ? <p className="mt-6 rounded-2xl border border-red-300/22 bg-red-950/24 px-4 py-3 text-sm text-red-100" role="alert">{error}</p> : null}
      {feedback ? <p className="mt-6 rounded-2xl border border-cyan-200/18 bg-cyan-300/8 px-4 py-3 text-sm text-acrux-cyan-bright" role="status">{feedback}</p> : null}
      {canManage ? <details className="glass-panel mt-8 min-w-0 rounded-3xl p-4 sm:p-7">
        <summary className="min-h-11 cursor-pointer text-base font-bold text-white marker:text-acrux-cyan-bright">Organizar áreas da equipe <span className="text-sm font-normal text-acrux-muted">({areas.length})</span></summary>
        <form className="mt-5" onSubmit={saveAreaOrders}><fieldset className="contents" disabled={isBusy}>
        <div><h2 className="text-lg font-bold text-white">Ordem das áreas</h2><p className="mt-1 text-sm leading-6 text-acrux-muted">As áreas aparecem como seções na página da equipe. Números menores aparecem primeiro. Para excluir uma área em uso, mova seus integrantes para outra área antes.</p></div>
        <div className="mt-5 grid min-w-0 gap-3 sm:grid-cols-2 lg:grid-cols-3">{areas.map((area) => {
          const memberCount = members.filter((member) => member.area === area.name).length;
          return <div className="rounded-xl border border-white/10 bg-[#020817]/35 px-4 py-3" key={area.name}>
            <label className="flex min-w-0 flex-wrap items-center justify-between gap-3 [overflow-wrap:anywhere] text-sm font-bold text-white">{area.name}<input aria-label={`Ordem da área ${area.name}`} className="admin-input !w-20 shrink-0 text-center" inputMode="numeric" min="0" onChange={(event) => setAreaOrders((current) => ({ ...current, [area.name]: event.target.value }))} type="number" value={areaOrders[area.name] ?? "0"} /></label>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3 border-t border-white/8 pt-2 text-xs text-acrux-muted"><span>{memberCount ? `${memberCount} ${memberCount === 1 ? "integrante vinculado" : "integrantes vinculados"}` : "Área vazia"}</span>{canDelete ? <button aria-label={`Excluir área ${area.name}`} className="min-h-11 shrink-0 rounded-lg px-3 py-2 font-bold text-red-100 transition-colors enabled:hover:bg-red-300/10 disabled:cursor-not-allowed disabled:opacity-45" disabled={isSavingAreas || isLoading || memberCount > 0} onClick={() => askDeleteArea(area.name)} title={memberCount ? "Mova os integrantes para outra área antes de excluir" : `Excluir área ${area.name}`} type="button">Excluir</button> : null}</div>
          </div>;
        })}</div>
        <div className="mt-5 grid min-w-0 gap-3 sm:flex sm:flex-wrap sm:items-end"><button className="button-secondary min-h-11 px-4" disabled={isSavingAreas || areas.length === 0} type="submit">{isSavingAreas ? "Salvando…" : "Salvar ordem das áreas"}</button><label className="grid min-w-0 gap-1.5 text-sm font-bold text-white">Nova área<input className="admin-input" maxLength={60} onChange={(event) => setNewArea(event.target.value)} placeholder="Ex.: Engenharia" value={newArea} /></label><button className="button-secondary min-h-11 px-4" disabled={isSavingAreas || !newArea.trim()} onClick={addArea} type="button">Adicionar área</button></div>
      </fieldset></form>
      </details> : null}
      <div className="mt-6 grid min-w-0 gap-6 xl:grid-cols-[0.78fr_1.22fr]">
        <aside aria-label="Lista de integrantes" className="glass-panel min-w-0 h-fit scroll-mt-24 rounded-3xl p-4 sm:p-6" ref={listRef} tabIndex={-1}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-lg font-bold text-white">Integrantes</p><p className="mt-1 text-sm text-acrux-muted">{members.length} registro(s)</p></div>
            {canManage ? <button className="button-secondary min-h-11 px-4" disabled={isBusy || isLoading} onClick={() => void selectMember(null)} type="button">Novo</button> : null}
          </div>
          <div aria-label="Integrantes cadastrados" className="mt-5 grid min-w-0 gap-2 max-h-[36svh] overflow-y-auto overscroll-contain pr-1 xl:max-h-none xl:overflow-visible xl:pr-0" role="region" tabIndex={0}>
            {isLoading ? <p className="text-sm text-acrux-muted">Carregando equipe…</p> : null}
            {!isLoading && members.length === 0 ? <p className="rounded-2xl border border-dashed border-cyan-200/16 p-4 text-sm leading-6 text-acrux-muted">Nenhum integrante cadastrado ainda.</p> : null}
            {members.map((member) => (
              <button aria-current={draft.id === member.id ? "true" : undefined} className={draft.id === member.id ? "rounded-2xl border border-cyan-200/32 bg-cyan-300/9 p-4 text-left" : "rounded-2xl border border-white/8 bg-[#020817]/30 p-4 text-left transition-colors hover:border-cyan-200/22"} key={member.id} disabled={isBusy || isLoading || (memberStale && draft.id === member.id && !latestMember)} onClick={() => void selectMember(member)} type="button">
                <div className="flex flex-wrap items-start justify-between gap-3"><p className="min-w-0 break-words font-bold text-white">{member.name}</p><span className="shrink-0 text-xs font-bold text-acrux-cyan-bright">{member.is_published ? "Público" : "Rascunho"}</span></div>
                <p className="mt-2 break-words text-sm text-acrux-muted">{[member.area, member.role_title].filter(Boolean).join(" · ") || "Área e função não informadas"}</p>
                {member.home_position ? <p className="mt-2 text-xs font-bold text-acrux-cyan-bright">{member.home_position}º no pódio</p> : null}
              </button>
            ))}
          </div>
        </aside>

        {canManage ? <form aria-labelledby="team-editor-title" className="glass-panel min-w-0 rounded-3xl p-4 sm:p-7 scroll-mt-24" onSubmit={saveMember} ref={editorRef} tabIndex={-1}>
        <button className="mb-4 flex min-h-11 items-center rounded-xl border border-white/12 px-4 text-sm font-bold text-acrux-cyan-bright xl:hidden" onClick={() => focusAdminEditor(listRef.current, 1280)} type="button">Voltar à lista</button>
          <fieldset className="contents" disabled={isBusy}><div className="flex flex-wrap items-start justify-between gap-4"><div><h2 className="text-lg font-bold text-white" id="team-editor-title">{draft.id ? "Editar integrante" : "Novo integrante"}</h2><p className="mt-1 text-sm text-acrux-muted">Use somente informações e fotos aprovadas pela pessoa e pela equipe.</p></div>{draft.id && canDelete ? <button className="min-h-11 rounded-full border border-red-200/20 px-4 py-2 text-sm font-bold text-red-100 transition-colors hover:border-red-200/50" disabled={isBusy || isLoading || memberStale} onClick={deleteMember} type="button">Excluir</button> : null}</div>
          <div className="mt-7 grid min-w-0 gap-5">
            <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="member-name">Nome<input className="admin-input" id="member-name" onChange={(event) => updateName(event.target.value)} required value={draft.name} /></label>
            <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="member-slug">Endereço do perfil<input className="admin-input" id="member-slug" onChange={(event) => setDraft((current) => ({ ...current, slug: slugify(event.target.value) }))} required value={draft.slug} /></label>
            <div className="grid min-w-0 gap-5 sm:grid-cols-2"><label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="member-area">Área<select className="admin-input" id="member-area" onChange={(event) => setDraft((current) => ({ ...current, area: event.target.value }))} value={draft.area}><option value="">Selecionar área</option>{draft.area && !areas.some((area) => area.name === draft.area) ? <option value={draft.area}>{draft.area}</option> : null}{areas.map((area) => <option key={area.name} value={area.name}>{area.name}</option>)}</select></label><label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="member-role">Função<input className="admin-input" id="member-role" onChange={(event) => setDraft((current) => ({ ...current, roleTitle: event.target.value }))} value={draft.roleTitle} /></label></div>
            <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="member-bio">Descrição curta<textarea className="admin-input min-h-30 resize-y" id="member-bio" maxLength={500} onChange={(event) => setDraft((current) => ({ ...current, shortBio: event.target.value }))} value={draft.shortBio} /></label>
            <div className="grid min-w-0 gap-3"><label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="member-photo">Foto<input accept="image/avif,image/gif,image/jpeg,image/png,image/webp" className="admin-file-input" disabled={isBusy} id="member-photo" onChange={uploadPhoto} type="file" /></label>{photoUrl ? <img alt={`Prévia de ${draft.name || "integrante"}`} className="max-h-80 w-full rounded-2xl border border-white/10 bg-acrux-navy/40 object-contain" src={photoUrl} /> : <p className="text-sm text-acrux-muted">Nenhuma foto enviada.</p>}</div>
            <div className="grid min-w-0 gap-4 sm:grid-cols-2">
              <label className="grid min-w-0 content-start gap-2 text-sm font-bold text-white" htmlFor="member-order">
                Ordem dentro da área
                <input className="admin-input" id="member-order" inputMode="numeric" min="0" onChange={(event) => setDraft((current) => ({ ...current, displayOrder: event.target.value }))} type="number" value={draft.displayOrder} />
                <span className="text-xs font-normal text-acrux-muted">A ordem das áreas é definida no painel acima.</span>
              </label>
              <div className="grid min-w-0 gap-3">
                <label className="flex min-h-12 items-center gap-3 rounded-xl border border-white/12 bg-[#020817]/45 px-4 text-sm font-bold text-white">
                  <input checked={draft.isPublished} onChange={(event) => {
                    const isPublished = event.target.checked;
                    setDraft((current) => ({ ...current, isPublished, homePosition: isPublished ? current.homePosition : null }));
                  }} type="checkbox" />
                  Publicar perfil
                </label>
                <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="member-home-position">
                  Posição no pódio da página inicial
                  <select aria-describedby="member-home-position-help" className="admin-input" disabled={isLoading} id="member-home-position" value={draft.homePosition ?? ""} onChange={(event) => {
                    const position = Number(event.target.value) || null;
                    setDraft((current) => ({ ...current, homePosition: position, isPublished: position !== null || current.isPublished }));
                  }}>
                    <option value="">Fora do pódio</option>
                    {[1, 2, 3].map((position) => {
                      const occupant = podium.get(position);
                      const occupied = occupant && occupant.id !== draft.id;
                      return <option disabled={Boolean(occupied && !originalMember?.home_position)} key={position} value={position}>{position}º lugar{occupied ? " (ocupado)" : ""}</option>;
                    })}
                  </select>
                </label>
                <p className="text-xs leading-5 text-acrux-muted [overflow-wrap:anywhere]" id="member-home-position-help">
                  {swapsPosition
                    ? `Ao salvar, ${selectedOccupant.name} passa para o ${originalMember?.home_position}º lugar.`
                    : !originalMember?.home_position && podium.size === 3
                      ? "O pódio está completo. Remova um destaque para liberar a posição."
                      : "Escolher uma posição também publica o perfil."}
                </p>
              </div>
            </div>
          </div>
          {memberStale ? <div className="mt-6 grid min-w-0 justify-items-start gap-3">
            <p className="leading-6 text-red-100" role="alert">Este perfil foi alterado ou removido depois que você o abriu. Seus campos ficaram no formulário para consulta.</p>
            {latestMember ? <button className="button-secondary min-h-11 w-full sm:w-auto" disabled={isLoading} onClick={() => void selectMember(latestMember)} type="button">Carregar versão atual</button> : <button className="button-secondary min-h-11 w-full sm:w-auto" disabled={isLoading} onClick={() => { setError(null); void loadMembers(true); }} type="button">Atualizar lista</button>}
          </div> : null}
          <button className="button-primary mt-7 w-full sm:w-auto" disabled={isBusy || isLoading || memberStale} type="submit">{isSaving ? "Salvando…" : draft.id ? "Salvar alterações" : "Cadastrar integrante"}</button></fieldset>
        </form> : <div className="glass-panel min-w-0 rounded-3xl p-4 sm:p-8"><p className="text-lg font-bold text-white">Acesso de leitura</p><p className="mt-3 max-w-xl text-base leading-7 text-acrux-muted">Sua conta pode consultar a equipe, mas alterações de integrantes exigem uma conta administradora.</p></div>}
      </div>
      <ConfirmationDialog busy={isBusy} onCancel={() => setConfirmation(null)} onConfirm={() => void confirmAreaAction()} request={confirmation} />
    </AdminWorkspace>
  );
}
