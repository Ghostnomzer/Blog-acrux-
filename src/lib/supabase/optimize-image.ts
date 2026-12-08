const minimumSize = 256 * 1024;
const maximumEdge = 2560;
const maximumSourcePixels = 24_000_000;
const jpegQuality = 0.88;
const minimumSavings = 0.15;

function canDecodeJpeg(header: DataView) {
  if (header.byteLength < 4 || header.getUint16(0) !== 0xffd8) return false;
  // Check the frame size before allocating a bitmap on mobile.
  for (let offset = 2; offset + 4 <= header.byteLength;) {
    if (header.getUint8(offset++) !== 0xff) return false;
    while (offset < header.byteLength && header.getUint8(offset) === 0xff) offset++;
    if (offset + 3 > header.byteLength) return false;

    const marker = header.getUint8(offset++);
    if (marker === 0xda || marker === 0xd9) return false;
    const length = header.getUint16(offset);
    if (length < 2 || offset + length > header.byteLength) return false;

    const isFrame = marker >= 0xc0 && marker <= 0xcf &&
      marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) {
      if (length < 8) return false;
      const height = header.getUint16(offset + 3);
      const width = header.getUint16(offset + 5);
      return width > 0 && height > 0 && width * height <= maximumSourcePixels;
    }
    offset += length;
  }
  return false;
}

function canDecodeStaticPng(bytes: ArrayBuffer) {
  const header = new DataView(bytes);
  if (header.byteLength < 33 || header.getUint32(0) !== 0x89504e47 || header.getUint32(4) !== 0x0d0a1a0a) return false;
  if (header.getUint32(8) !== 13 || header.getUint32(12) !== 0x49484452 || header.getUint8(24) > 8) return false;
  const width = header.getUint32(16);
  const height = header.getUint32(20);
  if (!width || !height || width * height > maximumSourcePixels) return false;

  // APNG declares animation before the first image-data chunk. Keep embedded color profiles as-is.
  const decoder = new TextDecoder();
  for (let offset = 33; offset + 12 <= header.byteLength;) {
    const length = header.getUint32(offset);
    if (offset + length + 12 > header.byteLength) return false;
    const chunk = decoder.decode(new Uint8Array(bytes, offset + 4, 4));
    if (chunk === "acTL" || chunk === "iCCP") return false;
    if (chunk === "IDAT") return true;
    offset += length + 12;
  }
  return false;
}

export async function optimizeImageForUpload(file: File): Promise<File> {
  // Leave modern or potentially animated encodings untouched.
  if (file.size < minimumSize || (file.type !== "image/jpeg" && file.type !== "image/png") ||
      typeof document === "undefined" || typeof createImageBitmap !== "function") return file;

  try {
    const canOptimize = file.type === "image/jpeg"
      ? canDecodeJpeg(new DataView(await file.slice(0, minimumSize).arrayBuffer()))
      : canDecodeStaticPng(await file.arrayBuffer());
    if (!canOptimize) return file;

    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) return file;

    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const scale = Math.min(1, maximumEdge / Math.max(bitmap.width, bitmap.height));
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      context.imageSmoothingQuality = "high";
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    } finally {
      bitmap.close();
    }

    const quality = file.type === "image/jpeg" ? jpegQuality : undefined;
    const encoded = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, file.type, quality));
    if (!encoded || encoded.type !== file.type || !encoded.size || encoded.size > file.size * (1 - minimumSavings)) return file;
    return new File([encoded], file.name, { type: file.type, lastModified: file.lastModified });
  } catch {
    return file;
  }
}
