const siteOrigin = "https://ghostnomzer.github.io";
const dispatchUrl = "https://api.github.com/repos/Ghostnomzer/Blog-acrux-/actions/workflows/deploy-pages.yml/dispatches";

export function createHandler({
  getRole,
  getToken,
  dispatch = fetch,
}: {
  getRole: (jwt: string) => Promise<string | null>;
  getToken: () => string | undefined;
  dispatch?: typeof fetch;
}) {
  return async (request: Request) => {
    const headers = {
      "Access-Control-Allow-Origin": siteOrigin,
      "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Cache-Control": "no-store",
      Vary: "Origin",
    };
    const reply = (status: number, code: string) => Response.json({ code }, { status, headers });
    const origin = request.headers.get("origin");
    if (origin !== null && origin !== siteOrigin) return reply(403, "origin_not_allowed");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return reply(405, "method_not_allowed");

    const jwt = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!jwt) return reply(401, "session_required");

    try {
      const role = await getRole(jwt);
      if (!role) return reply(401, "session_required");
      if (role !== "admin") return reply(403, "admin_required");
      const token = getToken();
      if (!token) return reply(503, "github_not_configured");

      const response = await dispatch(dispatchUrl, {
        method: "POST",
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
        body: JSON.stringify({ ref: "main" }),
        redirect: "error",
        signal: AbortSignal.timeout(10000),
      });
      if (response.ok) return reply(202, "publication_requested");
      console.warn("Blog publication request failed", response.status);
      return reply(503, "github_dispatch_failed");
    } catch {
      return reply(503, "github_dispatch_failed");
    }
  };
}
