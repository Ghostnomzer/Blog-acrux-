import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { PostArticleContent } from "@/features/blog/post-article-content";
import { getPostImagePaths } from "@/features/blog/post-images";
import { postPermalink } from "@/features/blog/post-public";
import { PostShareLink } from "@/features/blog/post-share-link";
import { getExportedPosts } from "@/features/blog/published-posts";
import { publicPageMetadata, publicUrl } from "@/lib/seo/public-metadata";

interface BlogPostPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateStaticParams() {
  const posts = await getExportedPosts();
  // Next's static export requires at least one param even when the blog is empty.
  return posts.length ? posts.map(({ slug }) => ({ slug })) : [{ slug: "em-preparacao" }];
}

export const dynamicParams = false;

export async function generateMetadata({ params }: BlogPostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = (await getExportedPosts()).find((item) => item.slug === slug);
  if (!post) notFound();

  const metadata = publicPageMetadata({ path: postPermalink(post.slug), title: post.title, description: post.excerpt });
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const cover = getPostImagePaths(post)[0];
  const hasPublicCover = Boolean(supabaseUrl && cover && !cover.startsWith("private/"));
  const imageUrl = hasPublicCover
    ? new URL(`/storage/v1/object/public/blog/${cover.split("/").map(encodeURIComponent).join("/")}`, supabaseUrl).href
    : publicUrl("/brand/acrux-logo.jpg");

  return {
    ...metadata,
    openGraph: {
      ...metadata.openGraph,
      type: "article",
      publishedTime: post.published_at,
      modifiedTime: post.updated_at,
      tags: post.tags,
      images: [{ url: imageUrl, alt: hasPublicCover ? post.title : "Logo da ACRUX ROBOCEP" }],
    },
    twitter: {
      ...metadata.twitter,
      card: hasPublicCover ? "summary_large_image" : "summary",
      images: [imageUrl],
    },
  };
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
  const { slug } = await params;
  const post = (await getExportedPosts()).find((item) => item.slug === slug);
  if (!post) notFound();

  return (
    <main className="section pt-34">
      <div className="shell">
        <article aria-labelledby="reading-title" className="glass-panel min-w-0 rounded-3xl p-5 sm:p-9">
          <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
            <Link className="inline-flex min-h-11 items-center py-2 text-sm font-bold text-acrux-cyan-bright hover:text-white" href="/blog">← Voltar ao blog</Link>
            <PostShareLink url={publicUrl(postPermalink(post.slug))} />
          </div>
          <PostArticleContent categories={post.categories} post={post} />
        </article>
      </div>
    </main>
  );
}
