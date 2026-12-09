import { parseContentBlocks, type ContentBlock } from "../../lib/content/content-blocks.ts";
import type { Database } from "@/types/database";

import { getPostImagePaths } from "./post-images.ts";

type PostRow = Database["public"]["Tables"]["posts"]["Row"];
type PostContent = Pick<PostRow, "body" | "content_blocks" | "cover_path" | "image_paths">;

export function getPostContent(post: PostContent): ContentBlock[] | null {
  if (!Array.isArray(post.content_blocks)) return null;
  const imagePaths = new Set(getPostImagePaths(post));
  return parseContentBlocks(post.content_blocks).filter((block) => block.type === "text" || imagePaths.has(block.path));
}

export function editablePostContent(post: PostContent): ContentBlock[] {
  const blocks = getPostContent(post);
  if (blocks) return blocks;

  const [cover, ...gallery] = getPostImagePaths(post);
  return [
    ...(cover ? [{ type: "image" as const, path: cover, alt: "" }] : []),
    { type: "text", text: post.body },
    ...gallery.map((path) => ({ type: "image" as const, path, alt: "" })),
  ];
}
