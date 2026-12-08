import type { MetadataRoute } from "next";

import { publicNavigation } from "@/config/site";
import { postPermalink } from "@/features/blog/post-public";
import { getExportedPosts } from "@/features/blog/published-posts";
import { publicUrl } from "@/lib/seo/public-metadata";

export const dynamic = "force-static";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const routes = [...publicNavigation, { href: "/temporadas", label: "Temporadas" }] as const;
  const posts = await getExportedPosts();

  return [
    ...routes.map((item) => ({
      url: publicUrl(item.href === "/" ? "/" : `${item.href}/`),
      changeFrequency: item.href === "/" ? "weekly" as const : "monthly" as const,
      priority: item.href === "/" ? 1 : 0.7,
    })),
    ...posts.map((post) => ({
      url: publicUrl(postPermalink(post.slug)),
      lastModified: post.updated_at,
    })),
  ];
}
