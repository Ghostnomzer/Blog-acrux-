"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { AdminSession } from "@/components/admin/admin-gate";
import { AdminWorkspace } from "@/components/admin/admin-workspace";
import { useAdminDraftProtection } from "@/components/admin/admin-draft-protection";
import { useAdminConfirm } from "@/components/admin/admin-confirmation-provider";
import { emptyProject, projectToDraft, projectPayload, type ProjectRow, type ProjectDraft } from "@/features/admin/project-form-model";
import { ProjectForm } from "@/features/admin/project-form";
import { ProjectRelations } from "@/features/admin/project-relations";
import { getProjectCategories } from "@/features/projects/project-content";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { uploadPublicImage, validateImageFile } from "@/lib/supabase/storage";
import { useContentImageUrl } from "@/lib/supabase/use-content-image-url";
import { slugify } from "@/lib/content/slug";
import { focusAdminEditor } from "@/utils/focus-admin-editor";

export function ProjectsManager({ session }: { session: AdminSession }) {
  const confirm = useAdminConfirm();
  const listRef = useRef<HTMLElement>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const [rows, setRows] = useState<ProjectRow[]>([]);
  const [selected, setSelected] = useState<ProjectRow | null>(null);
  const [draft, setDraft] = useState(emptyProject);
  const [baseline, setBaseline] = useState(() => JSON.stringify(emptyProject()));
  const [file, setFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [relationsBusy, setRelationsBusy] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);
  const mounted = useRef(false);
  const lock = useRef(false);
  const canManage = session.role === "admin" || session.role === "editor";
  const canDelete = session.role === "admin";
  const busy = saving || relationsBusy;
  const dirty = canManage && (file !== null || JSON.stringify(draft) !== baseline);
  const storedPreview = useContentImageUrl(createSupabaseBrowserClient(), "projects", file ? null : draft.coverPath);
  const preview = file ? localPreview : storedPreview;
  useAdminDraftProtection({ dirty, busy, discardDescription: "As alterações deste projeto serão descartadas." });

  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  useEffect(() => {
    let active = true;
    setLoading(true); setLoadError("");
    async function load() {
      try {
        const client = createSupabaseBrowserClient();
        if (!client) throw new Error();
        const all: ProjectRow[] = [];
        for (let offset = 0; ; offset += 500) {
          const result = await client.from("projects").select("*").order("title").order("id").range(offset, offset + 499);
          if (result.error) throw result.error;
          all.push(...result.data);
          if (result.data.length < 500) break;
        }
        if (active) setRows(all);
      } catch { if (active) setLoadError("Não foi possível carregar os projetos. Tente novamente."); }
      finally { if (active) setLoading(false); }
    }
    void load();
    return () => { active = false; };
  }, [attempt]);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setLocalPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);


  async function select(row: ProjectRow | null) {
    if (busy || (dirty && !await confirm({ title: "Descartar alterações?", description: "As alterações não salvas deste projeto serão perdidas.", confirmLabel: "Descartar alterações", tone: "danger" }))) return;
    const next = row ? projectToDraft(row) : emptyProject();
    setSelected(row); setDraft(next); setBaseline(JSON.stringify(next)); setFile(null); setError(""); setMessage("");
    focusAdminEditor(editorRef.current);
  }
  function change(next: ProjectDraft) { setDraft(next); setMessage(""); }
  function chooseFile(next: File | null) {
    if (!next) return;
    const validation = validateImageFile(next);
    if (validation) { setError(validation); return; }
    setError(""); setMessage(""); setFile(next);
  }
  function failure(cause: unknown) {
    const code = cause && typeof cause === "object" && "code" in cause ? cause.code : null;
    if (code === "23505") return "Este identificador já está em uso. Escolha outro.";
    if (code === "PGRST116") return "O projeto foi alterado ou removido por outra pessoa. Atualize a lista e selecione o registro novamente.";
    if (code === "42501") return "Sua conta não tem permissão para esta alteração.";
    return cause instanceof Error ? cause.message : "Não foi possível salvar. Os campos foram preservados; confira a conexão e tente novamente.";
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage || busy || lock.current) return;
    setError(""); setMessage("");
    try { projectPayload(draft); } catch (cause) { setError(failure(cause)); return; }
    lock.current = true; setSaving(true);
    try {
      const client = createSupabaseBrowserClient();
      if (!client) throw new Error("Conexão indisponível.");
      const nextDraft = { ...draft, blocks: [...draft.blocks] };
      if (file) {
        nextDraft.coverPath = await uploadPublicImage(client, "projects", "covers", file);
        if (!mounted.current) return;
        setDraft({ ...nextDraft, blocks: [...nextDraft.blocks] });
        setFile(null);
      }
      for (const [index, block] of nextDraft.blocks.entries()) {
        if (block.type !== "image" || !block.file) continue;
        const path = await uploadPublicImage(client, "projects", "content", block.file);
        if (!mounted.current) return;
        nextDraft.blocks[index] = { id: block.id, type: "image", path, alt: block.alt };
        setDraft({ ...nextDraft, blocks: [...nextDraft.blocks] });
      }
      const payload = projectPayload(nextDraft);
      const result = selected
        ? await client.from("projects").update(payload).eq("id", selected.id).eq("updated_at", selected.updated_at).select().single()
        : await client.from("projects").insert(payload).select().single();
      if (result.error) throw result.error;
      if (!mounted.current) return;
      const next = projectToDraft(result.data);
      setRows((current) => [result.data, ...current.filter((row) => row.id !== result.data.id)]);
      setSelected(result.data); setDraft(next); setBaseline(JSON.stringify(next));
      setMessage(result.data.is_published ? "Projeto salvo e publicado no site." : "Projeto salvo como rascunho.");
    } catch (cause) { if (mounted.current) setError(failure(cause)); }
    finally { lock.current = false; if (mounted.current) setSaving(false); }
  }
  async function remove() {
    if (!selected || !canDelete || busy || lock.current) return;
    if (!await confirm({ title: `Excluir o projeto “${selected.title}”?`, description: "Os vínculos com integrantes serão removidos. Os integrantes, álbuns e arquivos de imagem serão preservados. Esta exclusão não pode ser desfeita.", confirmLabel: "Excluir projeto", tone: "danger" })) return;
    lock.current = true; setSaving(true); setError(""); setMessage("");
    try {
      const client = createSupabaseBrowserClient();
      if (!client) throw new Error("Conexão indisponível.");
      const result = await client.from("projects").delete().eq("id", selected.id).eq("updated_at", selected.updated_at).select("id").single();
      if (result.error) throw result.error;
      if (!mounted.current) return;
      setRows((current) => current.filter((row) => row.id !== selected.id));
      const next = emptyProject(); setSelected(null); setDraft(next); setBaseline(JSON.stringify(next)); setFile(null); setMessage("Projeto excluído.");
    } catch (cause) { if (mounted.current) setError(failure(cause)); }
    finally { lock.current = false; if (mounted.current) setSaving(false); }
  }
  const normalized = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const visible = rows.filter((row) => {
    const categories = getProjectCategories(row);
    return normalized(`${row.title} ${categories.join(" ")} ${row.description ?? ""}`).includes(normalized(search.trim()))
      && (!category || categories.includes(category))
      && (status === "all" || row.is_published === (status === "published"));
  });
  return <AdminWorkspace section="projetos" session={session} title="Gerenciar projetos" description="Organize os projetos da ACRUX, suas capas, categorias e conteúdos.">
    <Link className="button-secondary mt-6 w-full sm:w-auto" href="/projetos" target="_blank" rel="noopener noreferrer">Ver projetos no site ↗</Link>
    <div className="mt-8 grid min-w-0 gap-6 xl:grid-cols-[0.7fr_1.3fr]">
      <aside ref={listRef} tabIndex={-1} aria-label="Lista de projetos" className="glass-panel h-fit min-w-0 scroll-mt-28 rounded-3xl p-4 outline-none sm:p-6">
        <h2 className="text-xl font-bold">Projetos cadastrados</h2>
        {canManage ? <button type="button" className="button-secondary mt-4 w-full sm:w-auto" disabled={busy || loading || !!loadError} onClick={() => select(null)}>Novo projeto</button> : <p className="mt-3 text-sm text-acrux-muted">Acesso de leitura. Selecione um projeto para consultar.</p>}
        <label className="mt-5 grid gap-2 text-sm font-bold">Buscar projeto<input className="admin-input" type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        <label className="mt-4 grid gap-2 text-sm font-bold">Status<select className="admin-input" value={status} onChange={(event) => setStatus(event.target.value)}><option value="all">Todos</option><option value="draft">Rascunhos</option><option value="published">Publicados</option></select></label>
        <div className="mt-4 grid gap-2 text-sm font-bold"><label htmlFor="admin-project-category-filter">Categoria</label><select id="admin-project-category-filter" className="admin-input" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Todas</option>{Array.from(new Set(rows.flatMap(getProjectCategories))).sort().map((item) => <option key={item} value={item}>{item}</option>)}</select></div>
        <button className="mt-4 min-h-11 text-sm font-bold text-acrux-cyan-bright" type="button" disabled={busy || loading} onClick={() => setAttempt((value) => value + 1)}>Atualizar lista</button>
        {loadError ? <p role="alert" className="mt-3 text-red-100">{loadError}</p> : null}
        <p role="status" className="mt-3 text-sm text-acrux-muted">{loading ? "Carregando…" : `${visible.length} projeto(s) encontrado(s)`}</p>
        {!loading && !loadError && !visible.length ? <p className="mt-4 text-sm text-acrux-muted">{rows.length ? "Nenhum projeto corresponde aos filtros." : "Nenhum projeto cadastrado ainda."}</p> : null}
        <div className="mt-4 grid max-h-[min(24rem,60svh)] gap-3 overflow-y-auto pr-1 xl:max-h-[40rem]">{visible.map((row) => <button type="button" aria-pressed={selected?.id === row.id} disabled={busy || loading} key={row.id} onClick={() => select(row)} className={`min-w-0 rounded-2xl border p-4 text-left ${selected?.id === row.id ? "border-cyan-200/40 bg-cyan-300/10" : "border-white/10"}`}><span className="block break-words font-bold">{row.title}</span><span className="mt-2 block text-xs text-acrux-cyan-bright">{row.is_published ? "Publicado" : "Rascunho"}</span></button>)}</div>
      </aside>
      <div ref={editorRef} role="region" tabIndex={-1} aria-label="Editor de projeto" className="grid min-w-0 scroll-mt-28 content-start gap-6 outline-none">
        {canManage || selected ? <button className="button-secondary w-full xl:hidden" type="button" onClick={() => focusAdminEditor(listRef.current)}>↑ Voltar à lista de projetos</button> : null}
        {canManage || selected ? <><ProjectForm key={selected ? `${selected.id}:${selected.updated_at}` : "new"} draft={draft} original={selected} disabled={busy || loading || !!loadError} readOnly={!canManage} onChange={change} onTitleChange={(title) => change({ ...draft, title, slug: !selected && draft.slug === slugify(draft.title) ? slugify(title) : draft.slug })} onFile={chooseFile} onRemovePhoto={() => { setFile(null); change({ ...draft, coverPath: null }); }} onSubmit={save} onDelete={canDelete ? () => void remove() : undefined} error={error} message={message}>
          {preview ? <Image src={preview} alt={`Foto do projeto ${draft.title || "em edição"}`} width={800} height={600} unoptimized className="mt-4 max-h-72 w-full rounded-xl bg-acrux-navy object-contain" /> : null}
        </ProjectForm>{selected ? <ProjectRelations projectId={selected.id} canManage={canManage} canUnlink={canDelete} disabled={saving} onBusyChange={setRelationsBusy} key={selected.id} /> : <p className="text-sm text-acrux-muted">Salve o projeto para vincular os integrantes responsáveis.</p>}</> : null}
      </div>
    </div>
  </AdminWorkspace>;
}
