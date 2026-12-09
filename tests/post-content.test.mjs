import assert from "node:assert/strict";
import test from "node:test";

import { editablePostContent, getPostContent } from "../src/features/blog/post-content.ts";
import { getContentBody, insertContentPhotos, serializeContentBlocks } from "../src/lib/content/content-blocks.ts";

const firstImage = { type: "image", path: "posts/first.jpg", alt: "" };
const otherImage = { type: "image", path: "posts/other.jpg", alt: "Equipe" };
const legacy = { body: "Texto antigo", cover_path: firstImage.path, image_paths: [otherImage.path], content_blocks: null };
const firstText = { type: "text", text: "Primeiro texto" };
const secondText = { type: "text", text: "Segundo texto" };

test("edits old posts in their reading order, including a cover outside image_paths", () => {
  assert.equal(getPostContent(legacy), null);
  assert.deepEqual(editablePostContent(legacy), [firstImage, { type: "text", text: legacy.body }, { ...otherImage, alt: "" }]);
});

test("preserves mixed reading order and serves only linked media", () => {
  const content = [firstText, otherImage, secondText, { ...firstImage, path: "posts/unlinked.jpg" }, firstImage];
  const post = { ...legacy, content_blocks: content };
  const expected = [firstText, otherImage, secondText, firstImage];
  assert.deepEqual(getPostContent(post), expected);
  assert.deepEqual(editablePostContent(post), expected);
});

test("saves mixed blocks and the compatible plain-text body", () => {
  const input = [
    { ...firstText, id: "1", text: "  Primeiro texto  " },
    { ...otherImage, id: "2", alt: " Equipe " },
    { ...secondText, id: "3" },
    { id: "4", type: "text", text: "  " },
  ];
  const content = serializeContentBlocks(input);
  assert.deepEqual(content, [firstText, otherImage, secondText]);
  assert.equal(getContentBody(content), "Primeiro texto\n\nSegundo texto");
});

test("inserting a photo before existing text keeps the original text block", () => {
  const original = { ...firstText, id: "text" };
  const photo = { ...firstImage, id: "image" };
  assert.deepEqual(insertContentPhotos([original], [photo], { id: original.id, offset: 0 }, "new"), [photo, original]);
});
