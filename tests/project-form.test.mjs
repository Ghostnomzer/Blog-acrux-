import test from "node:test";
import assert from "node:assert/strict";
import { emptyProject, projectPayload, projectToDraft } from "../src/features/admin/project-form-model.ts";
import { insertContentPhotos } from "../src/lib/content/content-blocks.ts";
import { getProjectCategories, getProjectContent } from "../src/features/projects/project-content.ts";

const valid = () => ({ ...emptyProject(), title: "Projeto de teste", slug: "projeto-teste", categories: ["CAD"] });

test("requires a title, category and safe unique identifier", () => {
  assert.throws(() => projectPayload({ ...valid(), title: " " }));
  assert.throws(() => projectPayload({ ...valid(), categories: [" "] }));
  assert.throws(() => projectPayload({ ...valid(), slug: "../teste" }));
});

test("normalizes custom categories and preserves multiline content", () => {
  const draft = {
    ...valid(),
    categories: [" CAD ", "cad", "Engenharia"],
    categoryEntry: " Categoria própria ",
    blocks: [{ id: "text", type: "text", text: " Etapa 1\nEtapa 2 " }],
  };
  const payload = projectPayload(draft);
  assert.deepEqual(payload.categories, ["CAD", "Engenharia", "Categoria própria"]);
  assert.equal(payload.category, "CAD");
  assert.equal(payload.is_published, false);
  assert.equal("season_id" in payload, false);
  assert.equal(payload.cover_path, null);
  assert.equal(payload.description, null);
  assert.equal(payload.body, "Etapa 1\nEtapa 2");
});

test("editing a legacy record preserves its category, text and cover without rewriting the season", () => {
  const row = {
    id: "id", title: "Projeto", slug: "projeto", category: "Categoria própria", categories: [],
    description: "Resumo", body: "Texto\ncom linhas", content_blocks: null, cover_path: "covers/exemplo.png",
    season_id: "season", is_published: true, created_at: "date", updated_at: "date",
  };
  const payload = projectPayload(projectToDraft(row));
  assert.deepEqual(payload.categories, ["Categoria própria"]);
  assert.deepEqual(payload.content_blocks, [{ type: "text", text: row.body }]);
  assert.equal(payload.cover_path, row.cover_path);
  assert.equal(payload.description, row.description);
  assert.equal("season_id" in payload, false);
  assert.equal(projectPayload({ ...projectToDraft(row), published: false }).is_published, false);
});

test("multiple photos stay in order at the chosen point in the description", () => {
  const text = { id: "text", type: "text", text: "Antes\nDepois" };
  const photos = [
    { id: "one", type: "image", path: "content/one.png", alt: " Primeira foto " },
    { id: "two", type: "image", path: "content/two.png", alt: "Segunda foto" },
  ];
  const blocks = insertContentPhotos([text], photos, { id: "text", offset: 6 }, "remaining");
  const payload = projectPayload({ ...valid(), blocks });
  assert.deepEqual(getProjectContent(payload), [
    { type: "text", text: "Antes" },
    { type: "image", path: photos[0].path, alt: "Primeira foto" },
    { type: "image", path: photos[1].path, alt: "Segunda foto" },
    { type: "text", text: "Depois" },
  ]);
  assert.equal(payload.body, "Antes\n\nDepois");
  assert.deepEqual(getProjectCategories(payload), ["CAD"]);
});
