import assert from "node:assert/strict";
import test from "node:test";

import { createHandler } from "../supabase/functions/admin-publish-blog/handler.ts";

const origin = "https://ghostnomzer.github.io";
const url = "https://project.supabase.co/functions/v1/admin-publish-blog";

function request({ jwt = "test-jwt", from = origin, method = "POST", body } = {}) {
  const headers = { Origin: from };
  if (jwt) headers.Authorization = `Bearer ${jwt}`;
  return new Request(url, { method, headers, body });
}

test("requires a valid administrator before reading the GitHub secret", async () => {
  const handler = createHandler({
    getRole: async (jwt) => jwt === "test-jwt" ? "editor" : null,
    getToken: () => assert.fail("An unauthorized request read the GitHub secret"),
  });
  assert.equal((await handler(request({ jwt: "" }))).status, 401);
  assert.equal((await handler(request({ jwt: "expired" }))).status, 401);
  assert.equal((await handler(request())).status, 403);
  assert.equal((await handler(request({ from: "https://example.invalid" }))).status, 403);
  assert.equal((await handler(request({ method: "OPTIONS" }))).status, 204);
});

test("dispatches the fixed ACRUX workflow and branch", async () => {
  const handler = createHandler({
    getRole: async () => "admin",
    getToken: () => "test-github-secret",
    dispatch: async (target, init) => {
      assert.equal(target, "https://api.github.com/repos/Ghostnomzer/Blog-acrux-/actions/workflows/deploy-pages.yml/dispatches");
      assert.equal(init.method, "POST");
      assert.equal(init.headers.Authorization, "Bearer test-github-secret");
      assert.deepEqual(JSON.parse(init.body), { ref: "main" });
      return new Response(null, { status: 204 });
    },
  });

  const response = await handler(request({ body: '{"ref":"untrusted","repository":"other"}' }));
  assert.equal(response.status, 202);
  assert.deepEqual(await response.json(), { code: "publication_requested" });
});

test("offers manual publication when the server secret is missing", async () => {
  const handler = createHandler({
    getRole: async () => "admin",
    getToken: () => undefined,
    dispatch: async () => assert.fail("Attempted dispatch without a GitHub secret"),
  });
  const response = await handler(request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), { code: "github_not_configured" });
});
