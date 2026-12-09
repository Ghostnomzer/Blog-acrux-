import { parseContentBlocks, type ContentBlock } from "../../lib/content/content-blocks.ts";
import type { Database } from "@/types/database";

export type ProjectRow = Database["public"]["Tables"]["projects"]["Row"];
export type ProjectBlock = ContentBlock;

export function normalizeProjectCategories(categories: string[]) {
  const values = new Map<string, string>();

  for (const category of categories) {
    const label = category.trim();
    const key = label.toLocaleLowerCase("pt-BR");
    if (label && !values.has(key)) values.set(key, label);
  }

  return Array.from(values.values());
}

export function getProjectCategories(project: Pick<ProjectRow, "category" | "categories">) {
  const categories = normalizeProjectCategories(project.categories ?? []);
  return categories.length ? categories : normalizeProjectCategories([project.category]);
}

export function getProjectContent(project: Pick<ProjectRow, "body" | "content_blocks">): ProjectBlock[] {
  if (!Array.isArray(project.content_blocks)) {
    return project.body ? [{ type: "text", text: project.body }] : [];
  }

  return parseContentBlocks(project.content_blocks);
}
