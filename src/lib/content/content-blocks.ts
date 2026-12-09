import type { Json } from "@/types/database";

export type ContentBlock = { type: "text"; text: string } | { type: "image"; path: string; alt: string };

export type DraftContentBlock =
  | { id: string; type: "text"; text: string }
  | { id: string; type: "image"; path: string | null; alt: string; file?: File };

export function parseContentBlocks(value: Json): ContentBlock[] {
  if (!Array.isArray(value)) return [];

  const blocks: ContentBlock[] = [];
  for (const block of value) {
    if (!block || typeof block !== "object" || Array.isArray(block)) continue;
    if (block.type === "text" && typeof block.text === "string") {
      blocks.push({ type: "text", text: block.text });
    } else if (block.type === "image" && typeof block.path === "string" && block.path.trim()) {
      blocks.push({ type: "image", path: block.path, alt: typeof block.alt === "string" ? block.alt : "" });
    }
  }
  return blocks;
}

export function insertContentPhotos(
  blocks: DraftContentBlock[],
  photos: DraftContentBlock[],
  position: { id: string; offset: number } | null,
  nextTextId: string,
): DraftContentBlock[] {
  const index = blocks.findIndex((block) => block.id === position?.id && block.type === "text");
  const block = blocks[index];
  if (!position || block?.type !== "text") return [...blocks, ...photos];
  if (position.offset === 0 && block.text.length) {
    return [...blocks.slice(0, index), ...photos, ...blocks.slice(index)];
  }

  return [
    ...blocks.slice(0, index),
    { ...block, text: block.text.slice(0, position.offset) },
    ...photos,
    { id: nextTextId, type: "text", text: block.text.slice(position.offset) },
    ...blocks.slice(index + 1),
  ];
}

export function serializeContentBlocks(blocks: DraftContentBlock[]): ContentBlock[] {
  return blocks.flatMap<ContentBlock>((block) => {
    if (block.type === "image") {
      return block.path ? [{ type: "image", path: block.path, alt: block.alt.trim() }] : [];
    }
    const text = block.text.trim();
    return text ? [{ type: "text", text }] : [];
  });
}

export function getContentBody(blocks: ContentBlock[]): string {
  return blocks.filter((block) => block.type === "text").map((block) => block.text).join("\n\n");
}
