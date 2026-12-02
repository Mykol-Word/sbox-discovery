// cloudflare worker for /api/players: live player counts from facepunch, cached at the edge so every visitor
// shares one upstream request per minute. facepunch sends no cors headers, so the site cannot call it directly.

const UPSTREAM = 'https://public.facepunch.com/sbox/package/find/1?q=type:game%20sort:playersnow';
const TTL_SECONDS = 60;

// keeps only games with players, as { ident, title, players }
function compact(data) {
  const players = (data.Packages || [])
    .map((p) => ({ ident: p.Ident, title: p.Title, players: p.UsageStats?.UsersNow ?? 0 }))
    .filter((p) => p.players > 0);
  return { fetchedAt: Math.floor(Date.now() / 1000), players };
}

// json response with the shared cache lifetime
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${TTL_SECONDS}` },
  });
}

export default {
  // serves the cached copy, refreshing it from facepunch at most once per TTL
  async fetch(request, env, ctx) {
    const cache = caches.default;
    const key = new Request(new URL('/api/players', request.url).toString());
    const cached = await cache.match(key);
    if (cached) {
      return cached;
    }
    const upstream = await fetch(UPSTREAM, { headers: { 'User-Agent': 'sbox-discovery' } });
    if (!upstream.ok) {
      return json({ fetchedAt: 0, players: [] }, 502);
    }
    const response = json(compact(await upstream.json()));
    ctx.waitUntil(cache.put(key, response.clone()));
    return response;
  },
};
