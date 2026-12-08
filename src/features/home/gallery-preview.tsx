"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { ContentMediaImage } from "@/components/ui/content-media-image";
import { PlaceholderMedia } from "@/components/ui/placeholder-media";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useContentImageUrls } from "@/lib/supabase/use-content-image-url";
import type { Database } from "@/types/database";

type Gallery = Database["public"]["Tables"]["galleries"]["Row"];
const shapes = ["col-span-2 row-span-2", "", "", "col-span-2", "", ""];

export function GalleryPreviewCards() {
  const [galleries, setGalleries] = useState<Gallery[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const client = createSupabaseBrowserClient();
    if (!client) { setLoaded(true); return; }
    void client.from("galleries").select("*").eq("is_published", true).eq("is_home_featured", true).order("created_at", { ascending: false }).limit(6)
      .then(({ data }) => { setGalleries(data ?? []); setLoaded(true); });
  }, []);

  const client = createSupabaseBrowserClient();
  const covers = useContentImageUrls(client, "gallery", galleries.map((gallery) => gallery.cover_path));

  if (!loaded) return <p aria-live="polite" className="mt-10 text-sm text-acrux-muted">Carregando galeria…</p>;

  if (!galleries.length) {
    return <div className="glass-panel mt-10 flex min-h-32 items-center rounded-2xl border-l-2 border-l-acrux-cyan p-6 sm:p-8">
      <div>
        <p className="text-lg font-bold text-white">A galeria está sendo preparada</p>
        <p className="mt-2 text-sm leading-6 text-acrux-muted">Fotos publicadas e destacadas pela equipe aparecerão aqui.</p>
      </div>
    </div>;
  }

  return <div className="mt-10 grid auto-rows-[8rem] grid-cols-2 gap-3 sm:grid-cols-4 sm:auto-rows-[10rem]">
    {galleries.map((gallery, index) => {
      const cover = gallery.cover_path ? covers.get(gallery.cover_path) : null;
      const sizes = shapes[index]?.includes("col-span-2")
        ? "(min-width: 77rem) 37rem, (min-width: 40rem) 49vw, calc(100vw - 2rem)"
        : "(min-width: 77rem) 18rem, (min-width: 40rem) 24vw, 48vw";
      return <Link aria-label={`Abrir galeria: ${gallery.title}`} className={`${shapes[index] ?? ""} block h-full min-w-0 focus-visible:rounded-xl`} href="/galeria" key={gallery.id}>
        <div className="group relative h-full overflow-hidden rounded-xl">
          {cover ? <ContentMediaImage alt="" className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-105" sizes={sizes} src={cover} /> : <PlaceholderMedia className="h-full min-h-0 px-3" label={`Capa de ${gallery.title} pendente`} />}
          <span className="absolute bottom-3 left-3 right-3 line-clamp-3 break-words rounded-xl bg-acrux-navy/85 px-3 py-1 text-xs font-bold text-white">{gallery.title}</span>
        </div>
      </Link>;
    })}
  </div>;
}
