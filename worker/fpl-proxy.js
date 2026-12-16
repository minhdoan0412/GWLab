// Cloudflare Worker: lets the website read a manager's team from the FPL API.
// The FPL API doesn't allow browsers on other sites to read it directly, so this worker
// fetches the two public endpoints the site needs and adds the right headers. Nothing else is allowed through.
const ALLOWED = /^\/api\/entry\/\d{1,9}\/(event\/\d{1,2}\/picks\/)?$/;

export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Authorization",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: cors });
    const url = new URL(request.url);
    if (!ALLOWED.test(url.pathname)) return new Response("Not found", { status: 404, headers: cors });
    // Premium check: when SUPABASE_URL and SUPABASE_ANON_KEY are set, only signed-in Premium (or trial) users get through.
    if (env.SUPABASE_URL && env.SUPABASE_ANON_KEY) {
      const auth = request.headers.get("Authorization") || "";
      if (!auth.startsWith("Bearer ")) return new Response("Sign in required", { status: 401, headers: cors });
      const r = await fetch(env.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/rpc/is_premium", {
        method: "POST",
        headers: { apikey: env.SUPABASE_ANON_KEY, Authorization: auth, "Content-Type": "application/json" },
        body: "{}",
      });
      if (!r.ok || (await r.json()) !== true) return new Response("Premium required", { status: 402, headers: cors });
    }
    const upstream = await fetch("https://fantasy.premierleague.com" + url.pathname, {
      headers: { "User-Agent": "Mozilla/5.0 (GameweekLab team import)" },
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    const headers = new Headers(cors);
    headers.set("Content-Type", "application/json");
    headers.set("Cache-Control", "public, max-age=300");
    return new Response(upstream.body, { status: upstream.status, headers });
  },
};
