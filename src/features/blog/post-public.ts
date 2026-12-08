export function postPermalink(slug: string): `/blog/${string}/` {
  return `/blog/${encodeURIComponent(slug)}/`;
}

export function postReadingHref(slug: string, exportedSlugs: readonly string[]) {
  return exportedSlugs.includes(slug) ? postPermalink(slug) : `/blog/?post=${encodeURIComponent(slug)}` as const;
}

export function formatPostDate(value: string | null) {
  if (!value) return "Data em atualização";
  return new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "America/Sao_Paulo" }).format(new Date(value));
}
