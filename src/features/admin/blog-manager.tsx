"use client";

import Image from "next/image";
import type { ChangeEvent, FormEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import { AdminWorkspace } from "@/components/admin/admin-workspace";
import { useAdminConfirm } from "@/components/admin/admin-confirmation-provider";
import { useAdminDraftProtection } from "@/components/admin/admin-draft-protection";
import type { AdminSession } from "@/components/admin/admin-gate";
import { BlogPublicationControl } from "@/features/admin/blog-publication-control";
import { getPostImagePaths } from "@/features/blog/post-images";
import { parseTags, slugify } from "@/lib/content/slug";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { uploadPublicImage, validateImageFile } from "@/lib/supabase/storage";
import { useContentImageUrls } from "@/lib/supabase/use-content-image-url";
import type { PublicationStatus } from "@/types/content";
import type { Database } from "@/types/database";
import { focusAdminEditor } from "@/utils/focus-admin-editor";

type PostRow = Database["public"]["Tables"]["posts"]["Row"];
type CategoryRow = Database["public"]["Tables"]["categories"]["Row"];
type PostCategoryRow = Database["public"]["Tables"]["post_categories"]["Row"];

interface ManagedPost extends PostRow {
  categoryIds: string[];
}

interface PostDraft {
  body: string;
  categoryIds: string[];
  coverPath: string | null;
  imagePaths: string[];
  excerpt: string;
  featured: boolean;
  id: string | null;
  publishedAt: string | null;
  slug: string;
  status: PublicationStatus;
  tags: string;
  title: string;
  updatedAt: string | null;
}

const emptyDraft: PostDraft = {
  id: null,
  title: "",
  slug: "",
  excerpt: "",
  body: "",
  coverPath: null,
  imagePaths: [],
  tags: "",
  status: "draft",
  featured: false,
  publishedAt: null,
  categoryIds: [],
  updatedAt: null,
};

function toDraft(post: ManagedPost): PostDraft {
  return {
    id: post.id,
    title: post.title,
    slug: post.slug,
    excerpt: post.excerpt,
    body: post.body,
    coverPath: post.cover_path,
    imagePaths: getPostImagePaths(post),
    tags: post.tags.join(", "),
    status: post.status,
    featured: post.is_featured,
    publishedAt: post.published_at,
    categoryIds: post.categoryIds,
    updatedAt: post.updated_at,
  };
}

function messageFromError(error: unknown, fallback: string) {
  if (typeof error === "object" && error !== null && "code" in error && error.code === "23505") {
    return "Esse slug já está em uso. Altere o endereço do conteúdo e tente novamente.";
  }

  if (typeof error === "object" && error !== null && "code" in error) {
    if (error.code === "40001") return "Esta postagem foi alterada em outra sessão. Seu rascunho foi mantido; reabra a postagem para comparar as alterações antes de salvar.";
    if (error.code === "23503") return "Uma categoria selecionada não está mais disponível. Remova essa seleção e tente salvar novamente. Seu rascunho foi mantido.";
    if (error.code === "42501") return "Sua sessão não tem permissão para salvar esta postagem. Seu rascunho foi mantido.";
  }

  return fallback;
}

function statusLabel(status: PublicationStatus) {
  if (status === "published") return "Publicado";
  if (status === "archived") return "Arquivado";
  return "Rascunho";
}

interface BlogManagerProps {
  session: AdminSession;
}

export function BlogManager({ session }: BlogManagerProps) {
  const listRef = useRef<HTMLElement>(null);
  const editorRef = useRef<HTMLFormElement>(null);
  const confirm = useAdminConfirm();
  const [posts, setPosts] = useState<ManagedPost[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [draft, setDraft] = useState<PostDraft>(emptyDraft);
  const [savedDraft, setSavedDraft] = useState<PostDraft>(emptyDraft);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canManageCategories = session.role === "admin";
  const editorLocked = session.role === "editor" && Boolean(savedDraft.id) && savedDraft.status !== "draft";
  const isBusy = isSaving || isUploading || isCreatingCategory;
  const isDirty = JSON.stringify(draft) !== JSON.stringify(savedDraft) || Boolean(newCategoryName.trim());
  const imageUrls = useContentImageUrls(createSupabaseBrowserClient(), "blog", draft.imagePaths);

  useAdminDraftProtection({ dirty: isDirty, busy: isBusy, discardDescription: "As alterações desta postagem serão descartadas." });

  async function selectDraft(nextDraft: PostDraft) {
    if (isBusy) return;
    if (isDirty && !await confirm({ title: "Descartar alterações?", description: "As alterações desta postagem serão descartadas.", confirmLabel: "Descartar", tone: "danger" })) return;
    setDraft(nextDraft);
    setSavedDraft(nextDraft);
    setNewCategoryName("");
    setError(null);
    setFeedback(null);
    focusAdminEditor(editorRef.current);
  }

  const loadContent = useCallback(async () => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("A conexão com o Supabase não está disponível neste ambiente.");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);

    const [postsResult, categoriesResult, linksResult] = await Promise.all([
      supabase.from("posts").select("*").order("updated_at", { ascending: false }),
      supabase.from("categories").select("*").order("name"),
      supabase.from("post_categories").select("*"),
    ]);

    if (postsResult.error || categoriesResult.error || linksResult.error) {
      setError("Não foi possível carregar os conteúdos do blog.");
      setIsLoading(false);
      return;
    }

    const linksByPost = new Map<string, string[]>();
    for (const link of (linksResult.data ?? []) as PostCategoryRow[]) {
      const existing = linksByPost.get(link.post_id) ?? [];
      existing.push(link.category_id);
      linksByPost.set(link.post_id, existing);
    }

    const rows = (postsResult.data ?? []) as PostRow[];
    setPosts(rows.map((post) => ({ ...post, categoryIds: linksByPost.get(post.id) ?? [] })));
    setCategories((categoriesResult.data ?? []) as CategoryRow[]);
    setIsLoading(false);
  }, []);

  useEffect(() => {
    void loadContent();
  }, [loadContent]);

  function updateTitle(title: string) {
    setDraft((current) => ({
      ...current,
      title,
      slug: current.slug === slugify(current.title) ? slugify(title) : current.slug,
    }));
  }

  function toggleCategory(categoryId: string) {
    setDraft((current) => ({
      ...current,
      categoryIds: current.categoryIds.includes(categoryId)
        ? current.categoryIds.filter((id) => id !== categoryId)
        : [...current.categoryIds, categoryId],
    }));
  }

  async function uploadImages(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    input.value = "";
    if (!files.length || isBusy || editorLocked) return;

    setError(null);
    setFeedback(null);
    for (const file of files) {
      const validationError = validateImageFile(file);
      if (validationError) {
        setError(`${file.name}: ${validationError}`);
        return;
      }
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) {
      setError("A conexão com o Supabase não está disponível neste ambiente.");
      return;
    }

    setIsUploading(true);
    let uploadedCount = 0;

    try {
      for (const file of files) {
        const path = await uploadPublicImage(supabase, "blog", "posts", file);
        setDraft((current) => ({
          ...current,
          coverPath: current.coverPath ?? path,
          imagePaths: [...current.imagePaths, path],
        }));
        uploadedCount += 1;
      }
      setFeedback(uploadedCount === 1
        ? "Imagem enviada. Salve a postagem para vincular a imagem."
        : `${uploadedCount} imagens enviadas. Salve a postagem para vincular as imagens.`);
    } catch (uploadError) {
      const detail = uploadError instanceof Error ? uploadError.message : "Não foi possível enviar as imagens.";
      const keptImages = uploadedCount === 1
        ? " A imagem já enviada foi mantida. Salve a postagem para vinculá-la."
        : uploadedCount > 1 ? ` As ${uploadedCount} imagens já enviadas foram mantidas. Salve a postagem para vinculá-las.` : "";
      setError(`${detail}${keptImages}`);
    } finally {
      setIsUploading(false);
    }
  }

  function removeImage(path: string) {
    setDraft((current) => {
      const imagePaths = current.imagePaths.filter((imagePath) => imagePath !== path);
      return {
        ...current,
        imagePaths,
        coverPath: current.coverPath === path ? imagePaths[0] ?? null : current.coverPath,
      };
    });
  }

  async function createCategory() {
    if (isBusy || editorLocked || !canManageCategories) return;
    const name = newCategoryName.trim();
    const slug = slugify(name);

    if (!name || !slug) {
      setError("Informe um nome válido para a categoria.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setError(null);
    setIsCreatingCategory(true);
    try {
      const { data, error: categoryError } = await supabase
        .from("categories")
        .insert({ name, slug })
        .select()
        .single();

      if (categoryError || !data) {
        setError(messageFromError(categoryError, "Não foi possível criar a categoria."));
        return;
      }

      setCategories((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")));
      setDraft((current) => ({ ...current, categoryIds: [...current.categoryIds, data.id] }));
      setNewCategoryName("");
    } finally {
      setIsCreatingCategory(false);
    }
  }

  async function savePost(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy) return;
    if (editorLocked) {
      setError("Contas editoras podem alterar apenas os próprios rascunhos. Arquivamento exige administrador.");
      return;
    }
    const title = draft.title.trim();
    const slug = slugify(draft.slug);
    const excerpt = draft.excerpt.trim();
    const body = draft.body.trim();

    if (!title || !slug || !excerpt || !body) {
      setError("Preencha título, endereço, resumo e conteúdo antes de salvar.");
      return;
    }

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setError(null);
    setFeedback(null);
    setIsSaving(true);

    const publishedAt = draft.status === "published" ? draft.publishedAt ?? new Date().toISOString() : null;
    try {
      const { data: savedPost, error: saveError } = await supabase.rpc("save_post", {
        p_post_id: draft.id,
        p_expected_updated_at: draft.updatedAt,
        p_title: title,
        p_slug: slug,
        p_excerpt: excerpt,
        p_body: body,
        p_cover_path: draft.coverPath,
        p_image_paths: draft.imagePaths,
        p_tags: parseTags(draft.tags),
        p_status: draft.status,
        p_is_featured: draft.featured,
        p_published_at: publishedAt,
        p_category_ids: draft.categoryIds,
      }).single();

      if (saveError) throw saveError;
      if (!savedPost) throw new Error("A postagem não foi salva.");

      const nextDraft = toDraft({ ...savedPost, categoryIds: draft.categoryIds });
      setDraft(nextDraft);
      setSavedDraft(nextDraft);
      setFeedback(draft.id ? "Postagem atualizada." : "Postagem criada.");
      await loadContent();
    } catch (saveError) {
      if (typeof saveError === "object" && saveError !== null && "code" in saveError && saveError.code === "40001") {
        await loadContent();
      }
      setError(messageFromError(saveError, "Não foi possível salvar a postagem."));
    } finally {
      setIsSaving(false);
    }
  }

  async function deletePost() {
    if (!draft.id || session.role !== "admin" || isBusy) return;
    if (!await confirm({ title: "Excluir postagem?", description: `“${draft.title}” será removida definitivamente. As imagens enviadas continuarão no acervo de mídia.`, confirmLabel: "Excluir postagem", tone: "danger" })) return;

    const supabase = createSupabaseBrowserClient();
    if (!supabase) return;

    setError(null);
    setFeedback(null);
    setIsSaving(true);
    const { error: deleteError } = await supabase.from("posts").delete().eq("id", draft.id);
    setIsSaving(false);

    if (deleteError) {
      setError("Não foi possível excluir a postagem.");
      return;
    }

    setDraft(emptyDraft);
    setSavedDraft(emptyDraft);
    setNewCategoryName("");
    setFeedback("Postagem excluída. As imagens enviadas continuam guardadas no acervo de mídia.");
    await loadContent();
  }

  return (
    <AdminWorkspace
      description="Crie rascunhos, publique notícias e organize categorias sem sair do painel. Postagens publicadas aparecem no Blog público."
      section="blog"
      session={session}
      title="Gerenciar blog"
    >
      {session.role === "admin" && <BlogPublicationControl disabled={isBusy || isDirty} unsaved={isDirty} />}
      <div className="mt-8 grid min-w-0 gap-6 xl:grid-cols-[0.78fr_1.22fr]">
        <aside aria-label="Lista de postagens" className="glass-panel min-w-0 h-fit scroll-mt-24 rounded-3xl p-4 sm:p-6" ref={listRef} tabIndex={-1}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-lg font-bold text-white">Postagens</p>
              <p className="mt-1 text-sm text-acrux-muted">{posts.length} registro(s)</p>
            </div>
            <button className="button-secondary min-h-11 px-4" disabled={isBusy} onClick={() => { void selectDraft(emptyDraft); }} type="button">Nova</button>
          </div>
          <div aria-label="Postagens cadastradas" className="mt-5 grid min-w-0 gap-2 max-h-[36svh] overflow-y-auto overscroll-contain pr-1 xl:max-h-none xl:overflow-visible xl:pr-0" role="region" tabIndex={0}>
            {isLoading ? <p className="text-sm text-acrux-muted">Carregando postagens…</p> : null}
            {!isLoading && posts.length === 0 ? <p className="rounded-2xl border border-dashed border-cyan-200/16 p-4 text-sm leading-6 text-acrux-muted">Ainda não há postagens. Use o botão Nova para criar a primeira.</p> : null}
            {posts.map((post) => (
              <button
                aria-current={draft.id === post.id ? "true" : undefined}
                className={draft.id === post.id ? "rounded-2xl border border-cyan-200/32 bg-cyan-300/9 p-4 text-left" : "rounded-2xl border border-white/8 bg-[#020817]/30 p-4 text-left transition-colors hover:border-cyan-200/22"}
                key={post.id}
                disabled={isBusy}
                onClick={() => { void selectDraft(toDraft(post)); }}
                type="button"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="min-w-0 break-words font-bold text-white">{post.title}</p>
                  <span className="shrink-0 text-xs font-bold text-acrux-cyan-bright">{statusLabel(post.status)}</span>
                </div>
                <p className="mt-2 line-clamp-2 text-sm leading-5 text-acrux-muted">{post.excerpt}</p>
              </button>
            ))}
          </div>
        </aside>

        <form aria-labelledby="blog-editor-title" className="glass-panel min-w-0 rounded-3xl p-4 sm:p-7 scroll-mt-24" onSubmit={savePost} ref={editorRef} tabIndex={-1}>
        <button className="mb-4 flex min-h-11 items-center rounded-xl border border-white/12 px-4 text-sm font-bold text-acrux-cyan-bright xl:hidden" onClick={() => focusAdminEditor(listRef.current, 1280)} type="button">Voltar à lista</button>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-bold text-white" id="blog-editor-title">{draft.id ? "Editar postagem" : "Nova postagem"}</h2>
              <p className="mt-1 text-sm text-acrux-muted">Campos com conteúdo oficial só devem ser publicados após revisão da equipe.</p>
            </div>
            {draft.id && session.role === "admin" ? <button className="min-h-11 rounded-full border border-red-200/20 px-4 py-2 text-sm font-bold text-red-100 transition-colors hover:border-red-200/50" disabled={isBusy} onClick={deletePost} type="button">Excluir</button> : null}
          </div>

          <fieldset className="mt-7 grid min-w-0 gap-5" disabled={isBusy || editorLocked}>
            {editorLocked ? <p className="rounded-2xl border border-cyan-200/18 bg-cyan-300/8 px-4 py-3 text-sm leading-6 text-acrux-muted">Esta postagem já está pública ou arquivada. Uma conta editora não pode alterá-la.</p> : null}
            <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="post-title">
              Título
              <input className="admin-input" id="post-title" onChange={(event) => updateTitle(event.target.value)} required value={draft.title} />
            </label>
            <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="post-slug">
              Endereço do post
              <input className="admin-input" id="post-slug" onChange={(event) => setDraft((current) => ({ ...current, slug: slugify(event.target.value) }))} required value={draft.slug} />
            </label>
            <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="post-excerpt">
              Resumo
              <textarea className="admin-input min-h-25 resize-y" id="post-excerpt" maxLength={280} onChange={(event) => setDraft((current) => ({ ...current, excerpt: event.target.value }))} required value={draft.excerpt} />
            </label>
            <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="post-body">
              Conteúdo
              <textarea className="admin-input min-h-55 resize-y" id="post-body" onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))} required value={draft.body} />
            </label>

            <div className="grid min-w-0 gap-3">
              <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="post-images">
                Imagens da postagem
                <input accept="image/avif,image/gif,image/jpeg,image/png,image/webp" aria-describedby="post-images-help" className="admin-file-input" disabled={isBusy || editorLocked} id="post-images" multiple onChange={uploadImages} type="file" />
              </label>
              <p className="text-sm text-acrux-muted" id="post-images-help">Selecione uma ou mais imagens (até 10 MB cada). A capa aparece nos cards; todas as imagens aparecem na leitura da postagem. Salve para aplicar as alterações.</p>
              {isUploading ? <p className="text-sm text-acrux-cyan-bright" role="status">Enviando imagens…</p> : null}
              {draft.imagePaths.length ? (
                <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                  {draft.imagePaths.map((path, index) => {
                    const imageUrl = imageUrls.get(path);
                    const isCover = path === draft.coverPath;
                    return (
                      <div className="rounded-2xl border border-white/10 p-3" key={path}>
                        {imageUrl ? <Image alt={`Prévia da imagem ${index + 1}`} className="aspect-[4/3] w-full rounded-xl object-contain" height={450} src={imageUrl} unoptimized width={600} /> : null}
                        <div className="mt-3 flex flex-wrap items-center gap-3">
                          {isCover ? <span className="text-sm font-bold text-acrux-cyan-bright">Capa</span> : <button aria-label={`Usar imagem ${index + 1} como capa`} className="min-h-11 rounded-xl px-3 text-sm font-bold text-acrux-cyan-bright hover:bg-cyan-300/10 hover:text-white" disabled={isBusy || editorLocked} onClick={() => setDraft((current) => ({ ...current, coverPath: path }))} type="button">Usar como capa</button>}
                          <button aria-label={`Remover imagem ${index + 1} da postagem`} className="ml-auto min-h-11 rounded-xl px-3 text-sm font-bold text-red-100 hover:bg-red-300/10 hover:text-white" disabled={isBusy || editorLocked} onClick={() => removeImage(path)} type="button">Remover</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : <p className="text-sm text-acrux-muted">Nenhuma imagem enviada.</p>}
            </div>

            <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="post-tags">
              Tags
              <input className="admin-input" id="post-tags" onChange={(event) => setDraft((current) => ({ ...current, tags: event.target.value }))} placeholder="Ex.: robótica, bastidores, engenharia" value={draft.tags} />
            </label>

            <details className="min-w-0 rounded-2xl border border-white/12 bg-[#020817]/28 p-3">
              <summary className="min-h-11 cursor-pointer text-sm font-bold text-white marker:text-acrux-cyan-bright">Categorias <span className="font-normal text-acrux-muted">({draft.categoryIds.length} selecionadas)</span></summary>
              <div className="mt-3 grid min-w-0 gap-3">
              {categories.length ? <div className="flex flex-wrap gap-2">{categories.map((category) => <label className={draft.categoryIds.includes(category.id) ? "inline-flex min-h-11 max-w-full cursor-pointer items-center [overflow-wrap:anywhere] rounded-2xl border border-cyan-200/32 bg-cyan-300/10 px-3 py-2 text-sm font-bold text-acrux-cyan-bright focus-within:ring-2 focus-within:ring-cyan-200" : "inline-flex min-h-11 max-w-full cursor-pointer items-center [overflow-wrap:anywhere] rounded-2xl border border-white/12 px-3 py-2 text-sm font-bold text-acrux-muted focus-within:ring-2 focus-within:ring-cyan-200"} key={category.id}><input checked={draft.categoryIds.includes(category.id)} className="sr-only" onChange={() => toggleCategory(category.id)} type="checkbox" />{category.name}</label>)}</div> : <p className="text-sm text-acrux-muted">Nenhuma categoria cadastrada.</p>}
              {canManageCategories ? <div className="flex flex-col gap-2 sm:flex-row"><input aria-label="Nome da nova categoria" className="admin-input min-w-0" onChange={(event) => setNewCategoryName(event.target.value)} placeholder="Nova categoria" value={newCategoryName} /><button className="button-secondary min-h-12 shrink-0" onClick={createCategory} type="button">Adicionar categoria</button></div> : null}
              </div>
            </details>

            <div className="grid min-w-0 gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
              <label className="grid min-w-0 gap-2 text-sm font-bold text-white" htmlFor="post-status">
                Status
                <select className="admin-input" id="post-status" onChange={(event) => setDraft((current) => ({ ...current, status: event.target.value as PublicationStatus }))} value={draft.status}>
                  <option value="draft">Rascunho</option>
                  <option value="published">Publicado</option>
                  <option disabled={session.role !== "admin"} value="archived">Arquivado</option>
                </select>
              </label>
              <label className="flex min-h-12 items-center gap-3 rounded-xl border border-white/12 bg-[#020817]/45 px-4 text-sm font-bold text-white"><input checked={draft.featured} disabled={session.role !== "admin"} onChange={(event) => setDraft((current) => ({ ...current, featured: event.target.checked }))} type="checkbox" />Em destaque</label>
            </div>
          </fieldset>

          {error ? <p className="mt-6 rounded-2xl border border-red-300/22 bg-red-950/24 px-4 py-3 text-sm text-red-100" role="alert">{error}</p> : null}
          {feedback ? <p className="mt-6 rounded-2xl border border-cyan-200/18 bg-cyan-300/8 px-4 py-3 text-sm text-acrux-cyan-bright" role="status">{feedback}</p> : null}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap"><button className="button-primary w-full sm:w-auto" disabled={editorLocked || isBusy} type="submit">{isSaving ? "Salvando…" : draft.id ? "Salvar alterações" : "Criar postagem"}</button>{draft.status === "published" && draft.publishedAt ? <p className="self-center text-sm text-acrux-muted">Publicada em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(draft.publishedAt))}</p> : null}</div>
        </form>
      </div>
    </AdminWorkspace>
  );
}
