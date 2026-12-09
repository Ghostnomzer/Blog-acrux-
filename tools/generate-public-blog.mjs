import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { loadEnvFile } from "node:process";

// Match Next's production dotenv precedence for local builds. CI supplies its own env.
for (const path of [".env.production.local", ".env.local", ".env.production", ".env"]) {
  if (existsSync(path)) loadEnvFile(path);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isAnonymousKey(key) {
  if (key.startsWith("sb_publishable_")) return true;
  try {
    return JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString()).role === "anon";
  } catch {
    return false;
  }
}

function isStoragePath(path) {
  return typeof path === "string" && !/[:?#\\]/.test(path)
    && path.split("/").every((segment) => segment && segment !== "." && segment !== "..")
    && (!path.startsWith("private/") || path.startsWith("private/blog/"));
}

async function fetchPublishedPosts() {
  if (!supabaseUrl && !publicKey) return [];
  if (!supabaseUrl || !publicKey || !isAnonymousKey(publicKey)) {
    throw new Error("Configure uma chave pública ou anônima do Supabase para exportar as matérias.");
  }

  const now = new Date();
  const url = new URL("/rest/v1/posts", supabaseUrl);
  url.search = new URLSearchParams({
    select: "slug,title,excerpt,body,content_blocks,cover_path,image_paths,tags,status,published_at,updated_at,post_categories(categories(name))",
    status: "eq.published",
    published_at: `lte.${now.toISOString()}`,
    order: "slug.asc",
    limit: "500",
  }).toString();

  const posts = [];
  while (true) {
    const response = await fetch(url, {
      headers: { apikey: publicKey },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`A exportação do blog falhou no Supabase (HTTP ${response.status}).`);
    const rows = await response.json();
    if (rows.length === 0) return posts;

    for (const row of rows) {
      if (row.status !== "published" || !slugPattern.test(row.slug) || !(Date.parse(row.published_at) <= now.getTime())) continue;
      const cover = isStoragePath(row.cover_path) ? row.cover_path : null;
      const images = (row.image_paths ?? []).filter(isStoragePath);
      const allowedImages = new Set(cover ? [cover, ...images] : images);
      const blocks = Array.isArray(row.content_blocks) ? row.content_blocks.flatMap((block) => {
        if (block?.type === "text" && typeof block.text === "string") return [{ type: "text", text: block.text }];
        if (block?.type === "image" && allowedImages.has(block.path)) {
          return [{ type: "image", path: block.path, alt: typeof block.alt === "string" ? block.alt : "" }];
        }
        return [];
      }) : null;
      posts.push({
        slug: row.slug,
        title: row.title,
        excerpt: row.excerpt,
        body: row.body,
        content_blocks: blocks,
        cover_path: cover,
        image_paths: images,
        tags: row.tags,
        categories: [...new Set(row.post_categories.flatMap((link) => link.categories?.name ?? []))].sort(),
        published_at: row.published_at,
        updated_at: row.updated_at,
      });
    }
    url.searchParams.set("slug", `gt.${rows.at(-1).slug}`);
  }
}

const posts = await fetchPublishedPosts();
const data = JSON.stringify({ version: 1, posts });
const fingerprint = createHash("sha256").update(data).digest("hex");
await Promise.all([mkdir(".acrux-cache", { recursive: true }), mkdir("public/blog", { recursive: true })]);
await Promise.all([
  writeFile(".acrux-cache/public-blog.json", data),
  writeFile("public/blog/permalinks.json", JSON.stringify({ version: 1, fingerprint, slugs: posts.map((post) => post.slug) })),
]);
console.log(`${posts.length} matéria(s) no snapshot público do blog.`);
