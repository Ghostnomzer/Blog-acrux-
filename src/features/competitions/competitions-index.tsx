"use client";

import { useEffect, useMemo, useState } from "react";

import { ArrowLink } from "@/components/ui/arrow-link";
import { ContentMediaImage } from "@/components/ui/content-media-image";
import { getCompetitionContent, splitCompetitionReport } from "@/features/competitions/competition-content";
import { useContentImageUrls } from "@/lib/supabase/use-content-image-url";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import type { Database } from "@/types/database";

type Competition = Database["public"]["Tables"]["competitions"]["Row"];
type CompetitionWithReport = Competition & { blocks: ReturnType<typeof getCompetitionContent> };
const photoSizes = "(min-width: 1024px) 45vw, 90vw";

const dateFormatter = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "long",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

const dayFormatter = new Intl.DateTimeFormat("pt-BR", { dateStyle: "long", timeZone: "UTC" });
const localDateKeyFormatter = new Intl.DateTimeFormat("en-CA", { dateStyle: "short", timeZone: "America/Sao_Paulo" });

function eventDateKey(competition: Competition) {
  const day = splitCompetitionReport(competition.report).start;
  if (day) return day;
  if (!competition.starts_at) return "";
  const value = new Date(competition.starts_at);
  if (Number.isNaN(value.getTime())) return "";
  const parts = Object.fromEntries(localDateKeyFormatter.formatToParts(value).map(({type, value}) => [type, value]));
  return [parts.year, parts.month, parts.day].join("-");
}

function CompetitionDay({ value }: { value: string }) {
  return <time dateTime={value}>{dayFormatter.format(new Date(value + "T00:00:00Z"))}</time>;
}

function normalizeSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");
}

function CompetitionDate({ value }: { value: string | null }) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return <time dateTime={date.toISOString()}>{dateFormatter.format(date)}</time>;
}

export function CompetitionsIndex() {
  const [competitions, setCompetitions] = useState<CompetitionWithReport[]>([]);
  const [covers, setCovers] = useState<Map<string, { path: string; title: string }>>(new Map());
  const browserClient = createSupabaseBrowserClient();
  const coverUrls = useContentImageUrls(browserClient, "gallery", [...covers.values()].map(({ path }) => path));
  const reportUrls = useContentImageUrls(browserClient, "competitions", competitions.flatMap(({ blocks }) =>
    blocks.flatMap((block) => block.type === "image" ? [block.path] : [])));
  const [query, setQuery] = useState("");
  const [organization, setOrganization] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    let active = true;

    async function loadCompetitions() {
      setIsLoading(true);
      setLoadError(null);

      try {
        const supabase = createSupabaseBrowserClient();
        if (!supabase) {
          if (active) setLoadError("O histórico de competições ainda não está conectado ao acervo da equipe.");
          return;
        }

        // Explicit publication filtering also applies to signed-in administrators.
        const { data, error } = await supabase
          .from("competitions")
          .select("*")
          .eq("is_published", true)
          .order("starts_at", { ascending: false, nullsFirst: false })
          .order("event_name");

        if (error) throw error;
        const competitions = (data ?? []).map((row) => ({ ...row, blocks: getCompetitionContent(row) }));
        competitions.sort((a, b) => eventDateKey(b).localeCompare(eventDateKey(a)) || a.event_name.localeCompare(b.event_name, "pt-BR"));
        if (active) setCompetitions(competitions);

        // Album fetching is optional. A missing cover cannot hide competition results,
        // and signed-in editors see only explicitly published albums and public artwork.
        try {
          const ids = (data ?? []).map(({ id }) => id);
          if (!ids.length) return;
          const { data: albums } = await supabase.from("galleries")
            .select("competition_id, cover_path, title")
            .eq("is_published", true)
            .in("competition_id", ids)
            .order("created_at", { ascending: false });
          const next = new Map<string, { path: string; title: string }>();
          for (const album of albums ?? []) {
            if (!album.competition_id || !album.cover_path || next.has(album.competition_id)) continue;
            next.set(album.competition_id, { path: album.cover_path, title: album.title });
          }
          if (active) setCovers(next);
        } catch {
          if (active) setCovers(new Map());
        }
      } catch {
        if (active) setLoadError("Não foi possível carregar as competições agora. Tente novamente.");
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void loadCompetitions();
    return () => { active = false; };
  }, [loadAttempt]);

  const organizations = useMemo(() => Array.from(new Set([
    "FTC", "TBR", "OBR",
    ...competitions.map((competition) => competition.organization).filter((value): value is string => Boolean(value)),
  ])), [competitions]);

  const filteredCompetitions = useMemo(() => {
    const normalizedQuery = normalizeSearch(query.trim());
    return competitions.filter((competition) => {
      if (organization !== null && competition.organization !== organization) return false;
      const searchable = normalizeSearch([
        competition.event_name, competition.organization, competition.location, competition.result,
      ].join(" "));
      return !normalizedQuery || searchable.includes(normalizedQuery);
    });
  }, [competitions, organization, query]);

  return (
    <main className="section pt-34">
      <div className="shell">
        <p className="eyebrow">Competições</p>
        <h1 className="display-heading mt-5">Cada participação, uma história.</h1>
        <p className="body-copy mt-6">Acompanhe os eventos, resultados e relatos publicados pela equipe ACRUX.</p>

        {!isLoading && !loadError && competitions.length > 0 ? (
          <section aria-label="Busca e filtros de competições" className="glass-panel mt-10 rounded-3xl p-5 sm:p-7">
            <label className="block text-sm font-bold text-white" htmlFor="competition-search">Pesquisar competições</label>
            <input
              className="admin-input mt-3"
              id="competition-search"
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Buscar por evento, local ou resultado"
              type="search"
              value={query}
            />
            <div aria-label="Filtrar por organização" className="mt-5 flex flex-wrap gap-2" role="group">
              {[null, ...organizations].map((value) => (
                <button
                  aria-pressed={organization === value}
                  className={organization === value
                    ? "min-h-11 max-w-full break-words rounded-full border border-cyan-200/36 bg-cyan-300/13 px-4 py-2 text-sm font-bold text-acrux-cyan-bright"
                    : "min-h-11 max-w-full break-words rounded-full border border-white/12 bg-white/3 px-4 py-2 text-sm font-bold text-acrux-muted transition-colors hover:border-cyan-200/28 hover:text-white"}
                  key={value === null ? "all-organizations" : `organization-${value}`}
                  onClick={() => setOrganization(value)}
                  type="button"
                >
                  {value ?? "Todas"}
                </button>
              ))}
            </div>
          </section>
        ) : null}

        <div aria-live="polite" aria-atomic="true" className="mt-8 text-sm text-acrux-muted" role="status">
          {isLoading ? "Carregando competições…" : !loadError && competitions.length > 0
            ? `${filteredCompetitions.length} ${filteredCompetitions.length === 1 ? "competição encontrada" : "competições encontradas"}.`
            : null}
        </div>

        {loadError ? (
          <div className="mt-6 rounded-3xl border border-red-300/20 bg-red-950/22 p-6" role="alert">
            <p className="text-red-100">{loadError}</p>
            <button className="button-secondary mt-5" onClick={() => setLoadAttempt((attempt) => attempt + 1)} type="button">Tentar novamente</button>
          </div>
        ) : null}

        {!isLoading && !loadError && competitions.length === 0 ? (
          <div className="glass-panel mt-6 rounded-3xl p-7">
            <h2 className="text-xl font-bold text-white">Nosso histórico será publicado aqui.</h2>
            <p className="mt-3 text-sm leading-6 text-acrux-muted">A equipe ainda não publicou competições. Novas participações aparecerão neste espaço.</p>
          </div>
        ) : null}

        {!isLoading && !loadError && competitions.length > 0 && filteredCompetitions.length === 0 ? (
          <div className="glass-panel mt-6 rounded-3xl p-7">
            <h2 className="text-xl font-bold text-white">Nenhuma competição corresponde à busca.</h2>
            <p className="mt-3 text-sm leading-6 text-acrux-muted">Tente outro termo ou selecione outra organização.</p>
            <button className="button-secondary mt-5" onClick={() => { setQuery(""); setOrganization(null); }} type="button">Limpar filtros</button>
          </div>
        ) : null}

        {!isLoading && !loadError && filteredCompetitions.length > 0 ? (
          <section aria-label="Participações publicadas" className="mt-6 grid items-start gap-6 lg:grid-cols-2">
            {filteredCompetitions.map((competition) => {
              const awards = Array.isArray(competition.awards)
                ? competition.awards.filter((award): award is string => typeof award === "string" && award.trim().length > 0)
                : [];

              const cover = covers.get(competition.id);
              const coverUrl = cover ? coverUrls.get(cover.path) : null;
              const day = splitCompetitionReport(competition.report);
              const selectedCover = competition.blocks.find((block) => block.type === "image" && block.path === competition.cover_path);
              const photoCoverUrl = selectedCover?.type === "image" ? reportUrls.get(selectedCover.path) : null;

              return (
                <article className="glass-panel group/competition min-w-0 break-words rounded-3xl p-6 sm:p-8" key={competition.id}>
                  {competition.organization ? <p className="text-xs font-bold uppercase tracking-[0.15em] text-acrux-cyan-bright">{competition.organization}</p> : null}
                  <h2 className="mt-3 text-2xl font-bold tracking-[-0.03em] text-white">{competition.event_name}</h2>
                  {photoCoverUrl && selectedCover?.type === "image" ? (
                    <ContentMediaImage alt={selectedCover.alt} className="mt-5 aspect-video w-full rounded-xl border border-white/12 bg-black/20 object-contain group-has-[details[open]]/competition:hidden" sizes={photoSizes} src={photoCoverUrl} />
                  ) : cover && coverUrl ? (
                    <figure className="mt-5">
                      <ContentMediaImage alt={cover.title} className="aspect-video w-full rounded-xl border border-white/12 bg-black/20 object-contain" sizes={photoSizes} src={coverUrl} />
                      <figcaption className="mt-2 text-xs text-acrux-muted">{cover.title}</figcaption>
                    </figure>
                  ) : null}
                  <dl className="mt-5 space-y-4 text-sm leading-6">
                    {competition.location ? <div><dt className="font-bold text-white">Local</dt><dd className="text-acrux-muted">{competition.location}</dd></div> : null}
                    {day.start ? (
                      <div><dt className="font-bold text-white">Datas</dt><dd className="text-acrux-muted">
                        <CompetitionDay value={day.start} />{day.end && day.end !== day.start ? <> a <CompetitionDay value={day.end} /></> : null}
                      </dd></div>
                    ) : competition.starts_at || competition.ends_at ? (
                      <div>
                        <dt className="font-bold text-white">Datas</dt>
                        <dd className="text-acrux-muted">
                          {competition.starts_at ? <p>Início: <CompetitionDate value={competition.starts_at} /></p> : null}
                          {competition.ends_at && competition.ends_at !== competition.starts_at ? <p>Encerramento: <CompetitionDate value={competition.ends_at} /></p> : null}
                        </dd>
                      </div>
                    ) : null}
                    {competition.result ? <div><dt className="font-bold text-white">Resultado</dt><dd className="whitespace-pre-wrap text-acrux-muted">{competition.result}</dd></div> : null}
                  </dl>
                  {awards.length > 0 ? (
                    <div className="mt-6 border-t border-white/10 pt-5">
                      <h3 className="text-sm font-bold text-white">Premiações</h3>
                      <ul className="mt-3 list-inside list-disc space-y-2 text-sm leading-6 text-acrux-muted marker:text-acrux-yellow">
                        {awards.map((award, index) => <li key={`${index}-${award}`}>{award}</li>)}
                      </ul>
                    </div>
                  ) : null}
                  {competition.blocks.length ? (
                    <details className="mt-6 border-t border-white/10 pt-5">
                      <summary className="min-h-11 cursor-pointer py-2 text-sm font-bold text-acrux-cyan-bright">Relato da participação</summary>
                      <div className="mt-4 grid min-w-0 gap-4">
                        {competition.blocks.map((block, index) => {
                          if (block.type === "text") {
                            return <div className="whitespace-pre-wrap text-sm leading-7 text-acrux-muted [overflow-wrap:anywhere]" key={index}>{block.text}</div>;
                          }
                          const url = reportUrls.get(block.path);
                          return url ? <ContentMediaImage alt={block.alt} className="max-h-[65svh] w-full rounded-xl border border-white/12 bg-black/20 object-contain" key={index} sizes={photoSizes} src={url} /> : null;
                        })}
                      </div>
                    </details>
                  ) : null}
                </article>
              );
            })}
          </section>
        ) : null}

        <ArrowLink className="mt-10" href="/" variant="secondary">Voltar para o início</ArrowLink>
      </div>
    </main>
  );
}

