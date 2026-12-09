import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Database } from "@/types/database";

type PostRow = Database["public"]["Tables"]["posts"]["Row"];

export type ExportedPost = Pick<PostRow, "slug" | "title" | "excerpt" | "body" | "content_blocks" | "cover_path" | "image_paths" | "tags" | "updated_at"> & {
  categories: string[];
  published_at: string;
};

export async function getExportedPosts(): Promise<ExportedPost[]> {
  try {
    const data = await readFile(join(process.cwd(), ".acrux-cache", "public-blog.json"), "utf8");
    const snapshot = JSON.parse(data) as { version: number; posts: ExportedPost[] };
    if (snapshot.version !== 1 || !Array.isArray(snapshot.posts)) throw new Error("Snapshot do blog inválido.");
    return snapshot.posts;
  } catch (error) {
    // Plain next dev can run without a pre-generated snapshot.
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}
