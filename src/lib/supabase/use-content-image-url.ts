"use client";

import { useEffect, useMemo, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { contentMediaBucket, getPublicImageUrl, isPrivateContentImage, signedMediaLifetime, type ContentBucket } from "@/lib/supabase/storage";

export function useContentImageUrls(
  client: SupabaseClient<Database> | null,
  bucket: ContentBucket,
  paths: readonly (string | null | undefined)[],
): ReadonlyMap<string, string> {
  const pathsKey = JSON.stringify([...new Set(paths.filter((path): path is string => Boolean(path)))].sort());
  const uniquePaths = useMemo(() => JSON.parse(pathsKey) as string[], [pathsKey]);
  const privateKey = JSON.stringify(uniquePaths.filter((path) => isPrivateContentImage(bucket, path)));
  const privatePaths = useMemo(() => JSON.parse(privateKey) as string[], [privateKey]);
  const [signed, setSigned] = useState<{ key: string; urls: Map<string, string> } | null>(null);

  useEffect(() => {
    if (!client || !privatePaths.length) return;
    const storage = client.storage.from(contentMediaBucket);
    let active = true;
    let loading = false;
    let refreshAfter = 0;
    const refreshInterval = (signedMediaLifetime - 60) * 1000;

    async function refresh() {
      if (loading || Date.now() < refreshAfter) return;
      loading = true;
      try {
        const { data } = await storage.createSignedUrls(privatePaths, signedMediaLifetime);
        if (!active) return;
        const urls = new Map<string, string>();
        for (const item of data ?? []) {
          if (item.path && item.signedUrl && !item.error) urls.set(item.path, item.signedUrl);
        }
        setSigned({ key: privateKey, urls });
        refreshAfter = Date.now() + refreshInterval;
      } catch {
        if (active) setSigned({ key: privateKey, urls: new Map() });
      } finally {
        loading = false;
      }
    }

    function refreshWhenVisible() {
      if (!document.hidden) void refresh();
    }

    void refresh();
    const timer = window.setInterval(refreshWhenVisible, 30_000);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [client, privateKey, privatePaths]);

  return useMemo(() => {
    const urls = new Map(signed?.key === privateKey ? signed.urls : undefined);
    if (client) {
      for (const path of uniquePaths) {
        const url = getPublicImageUrl(client, bucket, path);
        if (url) urls.set(path, url);
      }
    }
    return urls;
  }, [bucket, client, privateKey, signed, uniquePaths]);
}

export function useContentImageUrl(client: SupabaseClient<Database> | null, bucket: ContentBucket, path: string | null | undefined) {
  return useContentImageUrls(client, bucket, [path]).get(path ?? "") ?? null;
}
