import { BlogIndex } from "@/features/blog/blog-index";
import { getExportedPosts } from "@/features/blog/published-posts";
import { publicPageMetadata } from "@/lib/seo/public-metadata";

export const metadata = publicPageMetadata({
  path: "/blog/",
  title: "Blog",
  description: "Notícias, projetos, bastidores e histórias da ACRUX ROBOCEP.",
});

export default async function BlogPage() {
  const posts = await getExportedPosts();
  return <BlogIndex exportedSlugs={posts.map(({ slug }) => slug)} />;
}

