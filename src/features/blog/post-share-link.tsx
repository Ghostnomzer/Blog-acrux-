"use client";

import { useEffect, useRef, useState } from "react";

export function PostShareLink({ url }: { url: string }) {
  const [copying, setCopying] = useState(false);
  const [message, setMessage] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (manualCopy) {
      inputRef.current?.focus({ preventScroll: true });
      inputRef.current?.select();
    }
  }, [manualCopy]);

  async function copy() {
    setCopying(true);
    setMessage("Copiando link…");
    setManualCopy(false);
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Link copiado.");
    } catch {
      setManualCopy(true);
      setMessage("Não foi possível copiar automaticamente. Selecione e copie o link abaixo.");
    } finally {
      setCopying(false);
    }
  }

  return (
    <div className="min-w-0">
      <button className="button-secondary w-full sm:w-auto" disabled={copying} onClick={() => void copy()} type="button">Copiar link</button>
      <p className={message ? "mt-3 text-sm leading-6 text-acrux-muted" : "sr-only"} aria-atomic="true" role="status">{message}</p>
      {manualCopy ? <label className="mt-3 block text-sm font-bold text-white">Link da postagem
        <input className="admin-input mt-2" onFocus={(event) => event.currentTarget.select()} readOnly ref={inputRef} value={url} />
      </label> : null}
    </div>
  );
}
