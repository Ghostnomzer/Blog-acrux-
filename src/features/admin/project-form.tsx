"use client";

import type { FormEvent, ReactNode } from "react";
import { projectCategories, type ProjectDraft, type ProjectRow } from "@/features/admin/project-form-model";
import { ContentBlocksEditor } from "@/features/admin/content-blocks-editor";
import { normalizeProjectCategories } from "@/features/projects/project-content";

interface Props {
  draft: ProjectDraft; original: ProjectRow | null;
  disabled: boolean; readOnly: boolean; error: string; message: string; children: ReactNode;
  onChange: (draft: ProjectDraft) => void; onTitleChange: (name: string) => void;
  onFile: (file: File | null) => void; onRemovePhoto: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void; onDelete?: () => void;
}
export function ProjectForm({ draft, original, disabled, readOnly, error, message, children, onChange, onTitleChange, onFile, onRemovePhoto, onSubmit, onDelete }: Props) {
  const update = <K extends keyof ProjectDraft>(key: K, value: ProjectDraft[K]) => onChange({ ...draft, [key]: value });
  const addCategory = () => onChange({ ...draft, categories: normalizeProjectCategories([...draft.categories, draft.categoryEntry]), categoryEntry: "" });
  return <form className="glass-panel min-w-0 rounded-3xl p-4 sm:p-7" onSubmit={onSubmit} aria-busy={disabled}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="min-w-0 break-words text-xl font-bold">{readOnly ? "Consultar projeto" : original ? "Editar projeto" : "Novo projeto"}</h2>{original && !readOnly && onDelete ? <button className="min-h-11 w-full rounded-full border border-red-200/30 px-4 text-sm text-red-100 sm:w-auto" disabled={disabled} type="button" onClick={onDelete}>Excluir projeto</button> : null}</div>
    {readOnly ? <p className="mt-3 text-sm text-acrux-muted">Sua conta pode consultar este projeto.</p> : null}
    <fieldset className="mt-6 grid min-w-0 gap-5 disabled:opacity-70" disabled={disabled || readOnly}>
      <legend className="sr-only">Dados do projeto</legend>
      <label className="grid min-w-0 gap-2 text-sm font-bold">Título do projeto *<input className="admin-input" required value={draft.title} onChange={(event) => onTitleChange(event.target.value)} /></label>
      <label className="grid min-w-0 gap-2 text-sm font-bold">Identificador *<input className="admin-input" autoCapitalize="none" spellCheck={false} required value={draft.slug} onChange={(event) => update("slug", event.target.value)} /><span className="font-normal text-acrux-muted">Identificador único com letras minúsculas, números e hífens.</span></label>
      <div className="grid min-w-0 gap-2">
        <label className="grid min-w-0 gap-2 text-sm font-bold">
          Categorias *
          <input className="admin-input min-w-0" list="project-categories" value={draft.categoryEntry} onChange={(event) => update("categoryEntry", event.target.value)} onKeyDown={(event) => {
            if (event.key !== "Enter" || event.nativeEvent.isComposing || !draft.categoryEntry.trim()) return;
            event.preventDefault();
            addCategory();
          }} />
        </label>
        <datalist id="project-categories">{projectCategories.map((category) => <option key={category} value={category} />)}</datalist>
        <p className="text-sm text-acrux-muted">Escolha uma sugestão ou digite outra categoria.</p>
        {!readOnly ? <button type="button" className="button-secondary w-full sm:w-fit" disabled={!draft.categoryEntry.trim()} onClick={addCategory}>Adicionar categoria</button> : null}
        {!!draft.categories.length && <ul className="flex min-w-0 flex-wrap gap-2">
          {draft.categories.map((category) => <li key={category} className="min-w-0 max-w-full">
            {readOnly ? <span className="break-words text-sm">{category}</span> : <button type="button" aria-label={`Remover categoria ${category}`} className="min-h-11 max-w-full break-words rounded-xl border border-white/15 px-3 text-left text-sm [overflow-wrap:anywhere]" onClick={() => update("categories", draft.categories.filter((item) => item !== category))}>{category} ×</button>}
          </li>)}
        </ul>}
      </div>
      <label className="grid min-w-0 gap-2 text-sm font-bold">Descrição breve<textarea className="admin-input min-h-24" value={draft.description} onChange={(event) => update("description", event.target.value)} /></label>
      <ContentBlocksEditor blocks={draft.blocks} bucket="projects" heading="Descrição completa" photosLabel="Fotos do projeto" readOnly={readOnly} onChange={(blocks) => update("blocks", blocks)} />
      <details className="min-w-0 rounded-2xl border border-white/10 px-3">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold">Capa do projeto</summary>
        <div className="min-w-0 pb-3">
          {!readOnly ? <><label className="grid min-w-0 gap-2 text-sm font-bold">
            Escolher capa
            <input className="admin-input min-w-0 w-full" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" onChange={(event) => { onFile(event.target.files?.[0] ?? null); event.target.value = ""; }} />
          </label><p className="mt-2 text-sm text-acrux-muted">Se você deixar a capa em branco, a primeira foto da descrição aparece na lista de projetos.</p></> : null}
          {children}
          {!readOnly ? <button type="button" className="mt-3 min-h-11 w-full rounded-xl border border-white/10 px-3 text-sm text-acrux-cyan-bright sm:w-auto" onClick={onRemovePhoto}>Remover capa</button> : null}
        </div>
      </details>
      <label className="flex min-h-12 items-center gap-3 rounded-xl border border-white/10 p-4 text-sm font-bold"><input className="size-5 shrink-0 accent-cyan-300" type="checkbox" checked={draft.published} onChange={(event) => update("published", event.target.checked)} />Publicar no site</label>
      <p className="text-xs text-acrux-muted">Desmarcado: o registro fica como rascunho. Marque e salve para aparecer na página Projetos.</p>
    </fieldset>
    {error ? <p role="alert" className="mt-5 rounded-xl border border-red-200/20 p-4 text-sm text-red-100">{error}</p> : null}
    {message ? <p role="status" className="mt-5 text-sm text-acrux-cyan-bright">{message}</p> : null}
    {!readOnly ? <button type="submit" className="button-primary mt-6 w-full disabled:opacity-50 sm:w-auto" disabled={disabled}>{disabled ? "Aguarde…" : original ? "Salvar alterações" : "Cadastrar projeto"}</button> : null}
  </form>;
}

