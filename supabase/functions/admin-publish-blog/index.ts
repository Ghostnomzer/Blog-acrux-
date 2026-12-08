import { createClient } from "npm:@supabase/supabase-js@2.57.0";

import { createHandler } from "./handler.ts";

Deno.serve(createHandler({
  async getRole(jwt) {
    const caller = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${jwt}` } },
    });
    const { data: { user }, error } = await caller.auth.getUser(jwt);
    if (error || !user) return null;
    const profile = await caller.from("profiles").select("role").eq("id", user.id).maybeSingle();
    return profile.error ? null : profile.data?.role ?? null;
  },
  getToken: () => Deno.env.get("ACRUX_GITHUB_ACTIONS_TOKEN"),
}));
