import type { Database } from "@/types/database";
import { getProjectCategories, getProjectContent, normalizeProjectCategories, type ProjectRow } from "../projects/project-content.ts";

import { getContentBody, serializeContentBlocks, type DraftContentBlock } from "../../lib/content/content-blocks.ts";

export type { ProjectRow };

export type ProjectDraft = {
  title: string;
  slug: string;
  categories: string[];
  categoryEntry: string;
  description: string;
  blocks: DraftContentBlock[];
  coverPath: string | null;
  published: boolean;
};

export const projectCategories = ["CAD", "Impressão 3D", "Corte a laser", "Robótica", "Engenharia", "Impacto STEAM", "Projetos escolares", "Protótipos"];

export function emptyProject(): ProjectDraft {
  return {
    title: "", slug: "", categories: [], categoryEntry: "", description: "",
    blocks: [{ id: "text", type: "text", text: "" }], coverPath: null, published: false,
  };
}

export function projectToDraft(row: ProjectRow): ProjectDraft {
  const blocks = getProjectContent(row).map((block, index) => ({ ...block, id: String(index) }));
  return {
    ...emptyProject(),
    title: row.title,
    slug: row.slug,
    categories: getProjectCategories(row),
    description: row.description ?? "",
    blocks: blocks.length ? blocks : emptyProject().blocks,
    coverPath: row.cover_path,
    published: row.is_published,
  };
}

export function projectPayload(draft: ProjectDraft): Omit<Database["public"]["Tables"]["projects"]["Insert"], "id"> {
  const categories = normalizeProjectCategories([...draft.categories, draft.categoryEntry]);
  if (!draft.title.trim()) throw new Error("Informe o título do projeto.");
  if (!categories.length) throw new Error("Informe ao menos uma categoria do projeto.");
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug)) throw new Error("Use letras minúsculas, números e hífens no identificador.");

  const content = serializeContentBlocks(draft.blocks);
  const body = getContentBody(content);

  return {
    title: draft.title.trim(), slug: draft.slug, category: categories[0], categories,
    description: draft.description.trim() || null, body: body || null, content_blocks: content,
    cover_path: draft.coverPath, is_published: draft.published,
  };
}
