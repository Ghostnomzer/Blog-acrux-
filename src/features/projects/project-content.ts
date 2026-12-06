import type { Database } from "@/types/database";

export type ProjectRow = Database["public"]["Tables"]["projects"]["Row"];
export type ProjectBlock = { type: "text"; text: string } | { type: "image"; path: string; alt: string };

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

  const blocks: ProjectBlock[] = [];
  for (const block of project.content_blocks) {
    if (!block || typeof block !== "object" || Array.isArray(block)) continue;
    if (block.type === "text" && typeof block.text === "string") {
      blocks.push({ type: "text", text: block.text });
    } else if (block.type === "image" && typeof block.path === "string" && block.path.trim()) {
      blocks.push({ type: "image", path: block.path, alt: typeof block.alt === "string" ? block.alt : "" });
    }
  }
  return blocks;
}
