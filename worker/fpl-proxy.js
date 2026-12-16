// Cloudflare Worker: lets the website read a manager's team from the FPL API.
// The FPL API doesn't allow browsers on other sites to read it directly, so this worker
// fetches the two public endpoints the site needs and adds the right headers. Nothing else is allowed through.
const ALLOWED = /^\/api\/entry\/\d{1,9}\/(event\/\d{1,2}\/picks\/)?$/;

export default {
  async fetch(request, env) {
    const cors = {
      "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN || "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
    };
    if (request.method === "OPTIONS") return new Response(null, { headers: cors });
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers: cors });
    const url = new URL(request.url);
    if (!ALLOWED.test(url.pathname)) return new Response("Not found", { status: 404, headers: cors });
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
