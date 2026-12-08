"use client";

import { useState, type ImgHTMLAttributes } from "react";

const responsiveWidths = [360, 640, 960, 1200];
const publicObjectPrefix = "/storage/v1/object/public/";

function legacyImageSources(src: string) {
  if (process.env.NEXT_PUBLIC_SUPABASE_IMAGE_TRANSFORMS !== "true") return undefined;

  const storageUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!storageUrl || !src.startsWith(`${storageUrl.replace(/\/$/, "")}${publicObjectPrefix}`)) return undefined;
  const url = new URL(src);
  if (!/\.(jpe?g|png)$/i.test(url.pathname)) return undefined;

  url.pathname = url.pathname.replace(publicObjectPrefix, "/storage/v1/render/image/public/");
  url.searchParams.set("quality", "74");
  url.searchParams.set("resize", "contain");
  return responsiveWidths.map((width) => {
    url.searchParams.set("width", String(width));
    return `${url.href} ${width}w`;
  }).join(", ");
}

type ContentMediaImageProps = Omit<ImgHTMLAttributes<HTMLImageElement>, "alt" | "src" | "srcSet"> & {
  alt: string;
  src: string;
};

export function ContentMediaImage({ alt, decoding = "async", loading = "lazy", onError, sizes, src, ...props }: ContentMediaImageProps) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const srcSet = sizes && failedSource !== src ? legacyImageSources(src) : undefined;

  // Static exports do not use Next's image optimizer. Keep a working original
  // when a responsive derivative is unavailable.
  // eslint-disable-next-line @next/next/no-img-element
  return <img {...props} alt={alt} decoding={decoding} loading={loading} onError={(event) => {
    if (srcSet) setFailedSource(src);
    else onError?.(event);
  }} sizes={srcSet ? sizes : undefined} srcSet={srcSet} src={src} />;
}
