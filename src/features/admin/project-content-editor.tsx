"use client";

import Image from "next/image";
import { useEffect, useId, useRef, useState, type SyntheticEvent } from "react";

import { insertProjectPhotos, type ProjectDraftBlock } from "@/features/admin/project-form-model";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { validateImageFile } from "@/lib/supabase/storage";
import { useContentImageUrl } from "@/lib/supabase/use-content-image-url";

function PhotoPreview({ block }: { block: Extract<ProjectDraftBlock, { type: "image" }> }) {
  const [localUrl, setLocalUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!block.file) return;
    const url = URL.createObjectURL(block.file);
    setLocalUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [block.file]);

  const storedUrl = useContentImageUrl(createSupabaseBrowserClient(), "projects", block.file ? null : block.path);
  const url = block.file ? localUrl : storedUrl;
  return url ? <Image src={url} alt={block.alt || "Prévia da foto do projeto"} width={800} height={600} unoptimized className="max-h-64 w-full rounded-xl bg-acrux-navy object-contain" /> : null;
}

interface Props {
  blocks: ProjectDraftBlock[];
  readOnly: boolean;
  onChange: (blocks: ProjectDraftBlock[]) => void;
}

export function ProjectContentEditor({ blocks, readOnly, onChange }: Props) {
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const textId = useId();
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

    const photos: ProjectDraftBlock[] = files.map((file) => ({
      id: crypto.randomUUID(), type: "image", file, path: null, alt: "",
    }));
    const nextTextId = crypto.randomUUID();
    const next = insertProjectPhotos(blocks, photos, position.current, nextTextId);
    position.current = next.some((block) => block.id === nextTextId) ? { id: nextTextId, offset: 0 } : null;
    setError("");
    setFeedback(photos.length === 1 ? "Foto inserida." : `${photos.length} fotos inseridas.`);
    onChange(next);
  }

  function replace(next: ProjectDraftBlock) {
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
    <section className="grid min-w-0 gap-3" aria-labelledby="project-content-heading">
      <h3 className="text-sm font-bold" id="project-content-heading">Descrição completa</h3>
      {!readOnly ? <p className="text-sm text-acrux-muted">Posicione o cursor no texto e abra “Fotos do projeto” para inserir imagens ali.</p> : null}
      <div className="grid min-w-0 gap-3">
        {blocks.map((block, index) => (
          <div className="grid min-w-0 gap-2 rounded-2xl border border-white/10 p-3" key={block.id}>
            {block.type === "text" ? (
              <div className="grid min-w-0 gap-2 text-sm font-bold">
                <label htmlFor={`${textId}-${block.id}`}>Texto {index + 1}</label>
                <textarea
                  id={`${textId}-${block.id}`}
                  className="admin-input min-h-28 min-w-0"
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
                <PhotoPreview block={block} />
                <label className="grid min-w-0 gap-2 text-sm font-bold">
                  Texto alternativo da foto {index + 1}
                  <input className="admin-input min-w-0" value={block.alt} placeholder="Descreva o que aparece na foto" onChange={(event) => replace({ ...block, alt: event.target.value })} />
                </label>
              </>
            )}
            {!readOnly ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label={`Ações do bloco ${index + 1}`}>
                <button className={actionClass} type="button" disabled={index === 0} onClick={() => move(index, -1)}>Subir</button>
                <button className={actionClass} type="button" disabled={index === blocks.length - 1} onClick={() => move(index, 1)}>Descer</button>
                <button className={actionClass} type="button" onClick={() => remove(block.id)}>{block.type === "image" ? "Remover foto" : "Remover texto"}</button>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {!readOnly ? (
        <>
          <details className="min-w-0 rounded-2xl border border-white/15 px-3">
            <summary className="min-h-11 cursor-pointer py-3 text-sm font-bold text-acrux-cyan-bright">Fotos do projeto</summary>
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
