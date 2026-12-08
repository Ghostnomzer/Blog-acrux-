import assert from "node:assert/strict";
import { test } from "node:test";
import { optimizeImageForUpload } from "../src/lib/supabase/optimize-image.ts";

const sourceSize = 400 * 1024;

function jpeg(width, height) {
  const data = new Uint8Array(sourceSize);
  data.set([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x08, 0x08]);
  const view = new DataView(data.buffer);
  view.setUint16(7, height);
  view.setUint16(9, width);
  return new File([data], "camera.jpg", { type: "image/jpeg", lastModified: 100 });
}

function png(animation) {
  const data = new Uint8Array(sourceSize);
  const view = new DataView(data.buffer);
  view.setUint32(0, 0x89504e47);
  view.setUint32(4, 0x0d0a1a0a);
  view.setUint32(8, 13);
  data.set(Buffer.from("IHDR"), 12);
  view.setUint32(16, 800);
  view.setUint32(20, 600);
  view.setUint8(24, 8);
  data.set(Buffer.from(animation ? "acTL" : "IDAT"), 37);
  return new File([data], "arte.png", { type: "image/png" });
}

function mockBrowser(t, { width = 800, height = 600, size = 50_000, error = false } = {}) {
  const decoded = [];
  const canvas = {
    getContext: () => ({ drawImage() {} }),
    toBlob: (callback, type) => callback(new Blob([new Uint8Array(size)], { type })),
  };
  const globals = {
    document: { createElement: () => canvas },
    createImageBitmap: async (file, options) => {
      decoded.push({ file, options });
      if (error) throw new Error("Decode failed");
      return { width, height, close() {} };
    },
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
  }
  return { canvas, decoded };
}

test("an oriented JPEG is resized proportionally and keeps its file format", async (t) => {
  const { canvas, decoded } = mockBrowser(t, { width: 3000, height: 4000 });
  const original = jpeg(4000, 3000);
  const optimized = await optimizeImageForUpload(original);
  assert.equal(decoded[0].options.imageOrientation, "from-image");
  assert.deepEqual([canvas.width, canvas.height], [1920, 2560]);
  assert.ok(optimized.size < original.size);
  assert.equal(optimized.name, original.name);
  assert.equal(optimized.type, original.type);
  assert.equal(optimized.lastModified, original.lastModified);
});

test("a static PNG is kept as PNG without reducing ordinary dimensions", async (t) => {
  const { canvas } = mockBrowser(t);
  const original = png(false);
  const optimized = await optimizeImageForUpload(original);
  assert.deepEqual([canvas.width, canvas.height], [800, 600]);
  assert.equal(optimized.type, "image/png");
  assert.ok(optimized.size < original.size);
});

test("animated images, modern formats, and oversized dimensions avoid decoding", async (t) => {
  const { decoded } = mockBrowser(t);
  const media = [png(true), jpeg(10_000, 10_000), ...["webp", "avif", "gif"].map((type) => (
    new File([new Uint8Array(sourceSize)], `original.${type}`, { type: `image/${type}` })
  ))];
  for (const file of media) assert.equal(await optimizeImageForUpload(file), file);
  assert.deepEqual(decoded, []);
});

test("a conversion without meaningful byte savings keeps the original", async (t) => {
  mockBrowser(t, { size: sourceSize - 1000 });
  const original = jpeg(800, 600);
  assert.equal(await optimizeImageForUpload(original), original);
});

test("a decode failure keeps the original", async (t) => {
  mockBrowser(t, { error: true });
  const original = jpeg(800, 600);
  assert.equal(await optimizeImageForUpload(original), original);
});
