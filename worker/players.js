// cloudflare worker for /api/players: live player counts from facepunch, cached at the edge so every visitor
// shares one upstream request per minute. facepunch sends no cors headers, so the site cannot call it directly.
// it also starts the hourly update: github's scheduler never fires for this repo, so a cloudflare cron trigger
// dispatches the update workflow instead. the token is the GITHUB_TOKEN secret (fine grained, this repo only,
// actions read and write), never in code or logs.

const UPSTREAM = 'https://public.facepunch.com/sbox/package/find/1?q=type:game%20sort:playersnow';
const TTL_SECONDS = 60;
const WORKFLOW = 'https://api.github.com/repos/Mykol-Word/sbox-discovery/actions/workflows/update.yml/dispatches';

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

// starts the update workflow on main; throws on failure so the cron run shows as failed in cloudflare
async function dispatchUpdate(env) {
  const response = await fetch(WORKFLOW, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'sbox-discovery',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({ ref: 'main' }),
  });
  if (!response.ok) {
    throw new Error(`dispatch failed: ${response.status} ${await response.text()}`);
  }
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

  // the hourly cron trigger
  async scheduled(event, env, ctx) {
    await dispatchUpdate(env);
  },
};
