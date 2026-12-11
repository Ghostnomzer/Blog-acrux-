"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type SyntheticEvent } from "react";

import { insertContentPhotos, type DraftContentBlock } from "@/lib/content/content-blocks";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { validateImageFile } from "@/lib/supabase/storage";
import { useContentImageUrl } from "@/lib/supabase/use-content-image-url";

function PhotoPreview({ block, bucket }: { block: Extract<DraftContentBlock, { type: "image" }>; bucket: Props["bucket"] }) {
  const [localUrl, setLocalUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!block.file) return;
    const url = URL.createObjectURL(block.file);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [block.file]);

  const storedUrl = useContentImageUrl(createSupabaseBrowserClient(), bucket, block.file ? null : block.path);
  const url = block.file ? localUrl : storedUrl;
  return url ? <Image src={url} alt={block.alt || "Prévia da foto"} width={800} height={600} unoptimized className="max-h-64 w-full rounded-xl bg-acrux-navy object-contain" /> : null;
}

interface Props {
  blocks: DraftContentBlock[];
  bucket: "blog" | "competitions" | "projects";
  heading: string;
  photosLabel: string;
  cover?: { id: string | null; onSelect: (id: string) => void };
  readOnly: boolean;
  onChange: (blocks: DraftContentBlock[]) => void;
}

export function ContentBlocksEditor({ blocks, bucket, cover, heading, photosLabel, readOnly, onChange }: Props) {
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const fieldId = useId();
  let textNumber = 0;
  let photoNumber = 0;
  const position = useRef<{ id: string; offset: number } | null>(null);
  const actionClass = "min-h-11 rounded-xl border border-white/15 px-3 text-sm font-bold text-acrux-cyan-bright disabled:opacity-40";

  function rememberPosition(id: string, event: SyntheticEvent<HTMLTextAreaElement>) {
    position.current = { id, offset: event.currentTarget.selectionEnd };
  }

  function addPhotos(files: File[]) {
    if (!files.length) return;
    setFeedback("");

    for (const file of files) {
      const error = validateImageFile(file);
      if (error) {
        setError(`${file.name}. ${error}`);
        return;
      }
    }

    const photos: DraftContentBlock[] = files.map((file) => ({
      id: crypto.randomUUID(), type: "image", file, path: null, alt: "",
    }));
    const nextTextId = crypto.randomUUID();
    const next = insertContentPhotos(blocks, photos, position.current, nextTextId);
    if (next.some((block) => block.id === nextTextId)) position.current = { id: nextTextId, offset: 0 };
    setError("");
    setFeedback(photos.length === 1 ? "Foto inserida." : `${photos.length} fotos inseridas.`);
    onChange(next);
  }

  function replace(next: DraftContentBlock) {
    onChange(blocks.map((block) => block.id === next.id ? next : block));
  }

  function move(index: number, offset: number) {
    const next = [...blocks];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  }

  function remove(id: string) {
    if (position.current?.id === id) position.current = null;
    onChange(blocks.filter((block) => block.id !== id));
  }

  return (
    <section className="grid min-w-0 gap-3" aria-labelledby={`${fieldId}-heading`}>
      <h3 className="text-sm font-bold" id={`${fieldId}-heading`}>{heading}</h3>
      {!readOnly ? <p className="text-sm text-acrux-muted">Posicione o cursor no texto e abra “{photosLabel}” para inserir imagens ali.</p> : null}
      <div className="grid min-w-0 gap-3">
        {blocks.map((block, index) => {
          const number = block.type === "text" ? ++textNumber : ++photoNumber;
          const label = block.type === "text" ? `Texto ${number}` : `Foto ${number}`;
          return <div className="grid min-w-0 gap-2 rounded-2xl border border-white/10 p-3" key={block.id}>
            {block.type === "text" ? (
              <div className="grid min-w-0 gap-2 text-sm font-bold">
                <label htmlFor={`${fieldId}-${block.id}`}>{label}</label>
                <textarea
                  id={`${fieldId}-${block.id}`}
                  className="admin-input min-h-28 min-w-0"
                  readOnly={readOnly}
                  value={block.text}
                  onFocus={(event) => rememberPosition(block.id, event)}
                  onSelect={(event) => rememberPosition(block.id, event)}
                  onBlur={(event) => rememberPosition(block.id, event)}
                  onChange={(event) => {
                    rememberPosition(block.id, event);
                    replace({ ...block, text: event.target.value });
                  }}
                />
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-bold">
                  <p>{label}</p>
                  {cover?.id === block.id ? <span className="text-acrux-cyan-bright">Capa</span> : null}
                </div>
                <PhotoPreview block={block} bucket={bucket} />
                <label className="grid min-w-0 gap-2 text-sm font-bold">
                  Texto alternativo da foto {number}
                  <input className="admin-input min-w-0" value={block.alt} readOnly={readOnly} placeholder="Descreva o que aparece na foto" onChange={(event) => replace({ ...block, alt: event.target.value })} />
                </label>
              </>
            )}
            {!readOnly ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label={`Ações de ${label}`}>
                <button className={actionClass} type="button" disabled={index === 0} onClick={() => move(index, -1)}>Subir</button>
                <button className={actionClass} type="button" disabled={index === blocks.length - 1} onClick={() => move(index, 1)}>Descer</button>
                {cover && block.type === "image" && cover.id !== block.id ? (
                  <button aria-label={`Usar foto ${number} como capa`} className={actionClass} onClick={() => cover.onSelect(block.id)} type="button">Usar como capa</button>
                ) : null}
                <button className={actionClass} type="button" onClick={() => remove(block.id)}>{block.type === "image" ? "Remover foto" : "Remover texto"}</button>
              </div>
            ) : null}
          </div>;
        })}
      </div>
      {!readOnly ? (
        <>
          <details className="min-w-0 rounded-2xl border border-white/15 px-3">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-acrux-cyan-bright">{photosLabel}</summary>
            <label className="grid min-w-0 gap-2 pb-3 text-sm font-bold">
              Selecionar fotos
              <input type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="admin-input min-w-0 w-full" onChange={(event) => {
                addPhotos(Array.from(event.target.files ?? []));
                event.target.value = "";
              }} />
              <span className="font-normal text-acrux-muted">JPG, PNG, WebP, GIF ou AVIF, até 10 MB por foto. O envio acontece ao salvar.</span>
            </label>
            {error ? <p className="pb-3 text-sm text-red-100 [overflow-wrap:anywhere]" role="alert">{error}</p> : null}
            <p className={feedback ? "pb-3 text-sm text-acrux-cyan-bright" : "sr-only"} role="status">{feedback}</p>
          </details>
          <button className={`${actionClass} w-full sm:w-fit`} type="button" onClick={() => onChange([...blocks, { id: crypto.randomUUID(), type: "text", text: "" }])}>Adicionar texto</button>
        </>
      ) : null}
    </section>
  );
}
