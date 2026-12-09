"use client";

import { getPostContent } from "@/features/blog/post-content";
import { PostImage } from "@/features/blog/post-image";
import { getPostImagePaths } from "@/features/blog/post-images";
import { formatPostDate } from "@/features/blog/post-public";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useContentImageUrls } from "@/lib/supabase/use-content-image-url";
import type { Database } from "@/types/database";

type PostRow = Database["public"]["Tables"]["posts"]["Row"];
type ReadablePost = Pick<PostRow, "title" | "excerpt" | "body" | "content_blocks" | "cover_path" | "image_paths" | "tags" | "published_at">;

export function PostArticleContent({ post, categories, embedded = false }: {
  post: ReadablePost;
  categories: readonly string[];
  embedded?: boolean;
}) {
  const blocks = getPostContent(post);
  const imagePaths = getPostImagePaths(post);
  const imageUrls = useContentImageUrls(createSupabaseBrowserClient(), "blog", imagePaths);
  const cover = imageUrls.get(imagePaths[0]);
  const gallery = imagePaths.slice(1).flatMap((path, index) => {
    const url = imageUrls.get(path);
    return url ? [{ path, url, position: index + 2 }] : [];
  });
  const Title = embedded ? "h2" : "h1";
  const GalleryTitle = embedded ? "h3" : "h2";

  return (
    <>
      <p className="mt-7 text-sm text-acrux-muted">
        <time dateTime={post.published_at ?? undefined}>{formatPostDate(post.published_at)}</time>
        {" · Equipe ACRUX"}
      </p>
      <Title className="mt-3 max-w-4xl text-2xl font-black tracking-[-0.05em] text-white [overflow-wrap:anywhere] sm:text-5xl" id="reading-title">{post.title}</Title>
      {categories.length ? (
        <ul className="mt-5 flex flex-wrap gap-2" aria-label="Categorias da postagem">
          {categories.map((category) => <li className="min-w-0 max-w-full rounded-full border border-cyan-200/18 bg-cyan-300/7 px-3 py-1 text-xs font-bold text-acrux-cyan-bright [overflow-wrap:anywhere]" key={category}>{category}</li>)}
        </ul>
      ) : null}
      {!blocks && cover ? <PostImage alt="" className="mt-7" src={cover} variant="article" /> : null}
      <p className="mt-7 max-w-3xl text-base leading-7 text-acrux-muted [overflow-wrap:anywhere] sm:text-lg sm:leading-8">{post.excerpt}</p>
      {blocks ? (
        <div className="mt-7 grid min-w-0 gap-7">
          {blocks.map((block, index) => {
            if (block.type === "text") return <div className="max-w-3xl whitespace-pre-wrap text-base leading-8 text-white/88 [overflow-wrap:anywhere]" key={index}>{block.text}</div>;
            const url = imageUrls.get(block.path);
            return url ? <PostImage alt={block.alt} key={index} src={url} variant="article" /> : null;
          })}
        </div>
      ) : (
        <div className="mt-7 max-w-3xl whitespace-pre-wrap text-base leading-8 text-white/88 [overflow-wrap:anywhere]">{post.body}</div>
      )}
      {!blocks && gallery.length ? (
        <section aria-label="Imagens da postagem" className="mt-8">
          <GalleryTitle className="text-lg font-bold text-white">Imagens da postagem</GalleryTitle>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {gallery.map(({ path, url, position }) => (
              <PostImage alt={`Imagem ${position} da postagem ${post.title}`} key={path} src={url} variant="gallery" />
            ))}
          </div>
        </section>
      ) : null}
      {post.tags.length ? (
        <ul className="mt-8 flex flex-wrap gap-2" aria-label="Tags da postagem">
          {[...new Set(post.tags)].map((tag) => <li className="min-w-0 max-w-full rounded-full border border-white/12 px-3 py-1.5 text-xs font-bold text-acrux-muted [overflow-wrap:anywhere]" key={tag}>#{tag}</li>)}
        </ul>
      ) : null}
    </>
  );
}
