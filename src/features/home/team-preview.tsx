"use client";

import { useEffect, useState } from "react";
import { ArrowLink } from "@/components/ui/arrow-link";
import { ContentMediaImage } from "@/components/ui/content-media-image";
import { PlaceholderMedia } from "@/components/ui/placeholder-media";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { useContentImageUrls } from "@/lib/supabase/use-content-image-url";
import type { Database } from "@/types/database";

type Member = Database["public"]["Tables"]["team_members"]["Row"];

export function TeamPreviewCards() {
  const [members, setMembers] = useState<Member[]>([]);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const client = createSupabaseBrowserClient();
    if (!client) { setLoaded(true); return; }
    void client.from("team_members").select("*").eq("is_published", true).eq("is_home_featured", true).order("home_position").limit(3)
      .then(({ data }) => { setMembers(data ?? []); setLoaded(true); });
  }, []);

  const client = createSupabaseBrowserClient();
  const photos = useContentImageUrls(client, "avatars", members.map((member) => member.photo_path));
  return <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
    {members.map((member) => {
      const photo = member.photo_path ? photos.get(member.photo_path) : null;
      return <div className="min-w-0 [overflow-wrap:anywhere]" key={member.id}>
        <article className="glass-panel card-hover group h-full overflow-hidden rounded-2xl">
          {photo ? <ContentMediaImage alt={`Retrato de ${member.name}`} className="block aspect-[4/5] w-full object-cover object-[center_25%] transition-transform duration-500 motion-safe:group-hover:scale-105" sizes="(min-width: 77rem) 24rem, (min-width: 64rem) 32vw, (min-width: 40rem) 48vw, calc(100vw - 2rem)" src={photo} /> : <PlaceholderMedia className="aspect-[4/5] w-full border-x-0 border-t-0" label={`Foto de ${member.name} pendente`} />}
          <div className="p-5 sm:p-6"><p className="text-xs font-bold uppercase tracking-[0.15em] text-acrux-cyan-bright">{member.area ?? "ACRUX"}</p><h3 className="mt-3 text-xl font-bold tracking-[-0.025em] text-white">{member.name}</h3>{member.role_title ? <p className="mt-2 text-sm font-bold text-white/78">{member.role_title}</p> : null}{member.short_bio ? <p className="mt-3 text-sm leading-6 text-acrux-muted">{member.short_bio}</p> : null}<ArrowLink className="mt-5" href="/equipe">Ver a equipe</ArrowLink></div>
        </article>
      </div>;
    })}
    {loaded && !members.length ? <div className="glass-panel rounded-2xl border-l-2 border-l-acrux-cyan p-6 sm:col-span-2 sm:p-8 lg:col-span-3"><p className="text-lg font-bold text-white">Os perfis em destaque aparecerão aqui</p><p className="mt-2 text-sm leading-6 text-acrux-muted">A equipe poderá escolher até três integrantes para esta área.</p><ArrowLink className="mt-5" href="/equipe">Ver a equipe</ArrowLink></div> : null}
  </div>;
}
