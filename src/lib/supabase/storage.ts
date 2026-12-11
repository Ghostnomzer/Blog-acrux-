import type { SupabaseClient } from "@supabase/supabase-js";

import { optimizeImageForUpload } from "@/lib/supabase/optimize-image";
import type { Database } from "@/types/database";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const imageMimeTypes = new Map([
  ["avif", "image/avif"], ["gif", "image/gif"], ["jpeg", "image/jpeg"],
  ["jpg", "image/jpeg"], ["png", "image/png"], ["webp", "image/webp"],
]);

export const contentMediaBucket = "content-media";
export const signedMediaLifetime = 600;

export type ContentBucket = "avatars" | "blog" | "competitions" | "gallery" | "robots" | "projects" | "sponsors";

export function validateImageFile(file: File) {
  const extension = file.name.split(".").pop()?.toLocaleLowerCase("pt-BR") ?? "";

  if (imageMimeTypes.get(extension) !== file.type) {
    return "Envie uma imagem em JPG, PNG, WebP, GIF ou AVIF.";
  }

  if (file.size > MAX_IMAGE_SIZE) {
    return "A imagem precisa ter no máximo 10 MB.";
  }

  return null;
}

export function createStoragePath(prefix: string, file: File) {
  const extension = file.name.split(".").pop()?.toLocaleLowerCase("pt-BR") || "jpg";
  return `${prefix}/${crypto.randomUUID()}.${extension}`;
}

export async function uploadPublicImage(
  supabase: SupabaseClient<Database>,
  bucket: ContentBucket,
  prefix: string,
  file: File,
) {
  const validationError = validateImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const image = await optimizeImageForUpload(file);
  const path = `private/${bucket}/${createStoragePath(prefix, image)}`;
  const { error } = await supabase.storage.from(contentMediaBucket).upload(path, image, {
    contentType: image.type,
    upsert: false,
  });

  if (error) {
    throw new Error("Não foi possível enviar a imagem. Tente novamente.");
  }

  return path;
}

export function getPublicImageUrl(
  supabase: SupabaseClient<Database>,
  bucket: ContentBucket,
  path: string | null,
) {
  if (!path || path.startsWith("private/")) return null;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}

export function isPrivateContentImage(bucket: ContentBucket, path: string) {
  return path.startsWith(`private/${bucket}/`);
}

export async function removeContentImages(supabase: SupabaseClient<Database>, bucket: ContentBucket, paths: string[]) {
  const publicPaths: string[] = [];
  const privatePaths: string[] = [];
  for (const path of new Set(paths)) {
    if (isPrivateContentImage(bucket, path)) privatePaths.push(path);
    else if (!path.startsWith("private/")) publicPaths.push(path);
  }
  const results = await Promise.all([
    privatePaths.length ? supabase.storage.from(contentMediaBucket).remove(privatePaths) : null,
    publicPaths.length ? supabase.storage.from(bucket).remove(publicPaths) : null,
  ]);
  return { error: results.find((result) => result?.error)?.error ?? null };
}

