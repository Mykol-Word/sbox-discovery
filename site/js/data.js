const DATA_URL = 'data/discovery.json';
const PLAYERS_URL = '/api/players';
const PLAYERS_CACHE_KEY = 'live-players';
const PLAYERS_TTL_MS = 60000;
const PLAYERS_TIMEOUT_MS = 2500;
const MIN_KEY_LENGTH = 4;
const DAY = 86400;
const NEW_DAYS = 7;
const UPDATED_DAYS = 3;

let cache = null;

// fetches the discovery payload once with live player counts applied, and indexes games by id
export async function loadData() {
  if (!cache) {
    const payload = fetch(DATA_URL).then((r) => {
      if (!r.ok) {
        throw new Error(`could not load ${DATA_URL} (${r.status})`);
      }
      return r.json();
    });
    cache = Promise.all([payload, loadLivePlayers()]).then(([data, live]) => {
      applyLivePlayers(data.games, live);
      return { ...data, hasLivePlayers: live.length > 0, byId: new Map(data.games.map((g) => [g.id, g])) };
    });
  }
  return cache;
}

// live player counts from the /api/players proxy, reused for a minute per tab; empty on any failure
async function loadLivePlayers() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(PLAYERS_CACHE_KEY) || 'null');
    if (saved && Date.now() - saved.at < PLAYERS_TTL_MS) {
      return saved.players;
    }
  } catch {
    sessionStorage.removeItem(PLAYERS_CACHE_KEY);
  }
  try {
    const response = await fetch(PLAYERS_URL, { cache: 'no-store', signal: AbortSignal.timeout(PLAYERS_TIMEOUT_MS) });
    if (!response.ok) {
      return [];
    }
    const { players } = await response.json();
    sessionStorage.setItem(PLAYERS_CACHE_KEY, JSON.stringify({ at: Date.now(), players }));
    return players;
  } catch {
    return [];
  }
}

// lowercase letters and digits only, so punctuation and accents do not block a match
function normalizeTitle(text) {
  return text.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '');
}

// match keys for a title: as is, without [tags], and without a subtitle after ':' or ' - '
function titleKeys(title, extra = []) {
  const base = title.replace(/\[[^\]]*\]/g, ' ');
  const short = base.split(/\s[:\-|]\s|:\s/)[0];
  return [title, base, short, ...extra].map(normalizeTitle).filter((k) => k.length >= MIN_KEY_LENGTH);
}

// sets playersNow on every game, matching facepunch packages to steam games by title; ambiguous keys are skipped
function applyLivePlayers(games, live) {
  const index = new Map();
  for (const game of games) {
    game.playersNow = 0;
    for (const key of new Set(titleKeys(game.title))) {
      index.set(key, [...(index.get(key) || []), game]);
    }
  }
  for (const entry of live) {
    const found = new Set();
    for (const key of titleKeys(entry.title, [entry.ident])) {
      const matches = index.get(key) || [];
      if (matches.length === 1) {
        found.add(matches[0]);
      }
    }
    if (found.size === 1) {
      const [game] = found;
      game.playersNow = Math.max(game.playersNow, entry.players);
    }
  }
}

// link to a game's page on this site
export function gameUrl(id) {
  return `game.html?id=${encodeURIComponent(id)}`;
}

// youtube embed url; muted and chromeless when used as a hover preview. no loop: it needs a playlist, which adds
// previous and next buttons around youtube's pause button
export function youtubeEmbed(id, preview = false) {
  const params = new URLSearchParams({ rel: '0', playsinline: '1', modestbranding: '1', iv_load_policy: '3' });
  if (preview) {
    params.set('autoplay', '1');
    params.set('mute', '1');
    params.set('controls', '0');
    params.set('disablekb', '1');
  }
  return `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?${params}`;
}

// muted hover preview of a youtube trailer; embed.html crops youtube's title bar and icons out of view
export function previewEmbed(id) {
  return `embed.html?v=${encodeURIComponent(id)}&preview`;
}

// youtube thumbnail image url
export function youtubeThumb(id) {
  return `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`;
}

// link to a game's steam workshop page
export function workshopUrl(id) {
  return `https://steamcommunity.com/sharedfiles/filedetails/?id=${encodeURIComponent(id)}`;
}

// short human count like 1.2k or 3.4m
export function formatCount(n) {
  if (n >= 1e6) {
    return `${(n / 1e6).toFixed(n >= 1e7 ? 0 : 1)}m`;
  }
  if (n >= 1e3) {
    return `${(n / 1e3).toFixed(n >= 1e4 ? 0 : 1)}k`;
  }
  return String(n);
}

// play time like 42m, 3.5h or 1.2k h
export function formatHours(hours) {
  if (hours < 1) {
    return `${Math.round(hours * 60)}m`;
  }
  return `${hours >= 10 ? formatCount(Math.round(hours)) : hours.toFixed(1)}h`;
}

// current unix time in seconds; relative times use this rather than the data's generation time
export function nowSeconds() {
  return Date.now() / 1000;
}

// keeps an element reading "Updated 5m ago" for the given time, refreshing every 30 seconds
export function liveUpdated(element, ts) {
  const render = () => {
    element.textContent = `Updated ${timeAgo(ts)}`;
  };
  render();
  setInterval(render, 30000);
}

// relative time like 3h ago or 2d ago
export function timeAgo(ts, now = Date.now() / 1000) {
  const s = Math.max(now - ts, 0);
  if (s < 3600) {
    return `${Math.max(Math.round(s / 60), 1)}m ago`;
  }
  if (s < DAY) {
    return `${Math.round(s / 3600)}h ago`;
  }
  if (s < DAY * 60) {
    return `${Math.round(s / DAY)}d ago`;
  }
  return new Date(ts * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

// percentage string for a 0..1 ratio
export function percent(ratio) {
  return `${Math.round(ratio * 100)}%`;
}

// badges shown on a card, each with an icon, class and tooltip
export function flairsFor(game, now) {
  const flairs = [];
  if (now - game.created < NEW_DAYS * DAY) {
    flairs.push({ icon: 'new_releases', kind: 'new', title: 'New, just published' });
  } else if (now - game.updated < UPDATED_DAYS * DAY) {
    flairs.push({ icon: 'update', kind: 'updated', title: 'Recently updated' });
  }
  if (game.hot) {
    flairs.push({ icon: 'local_fire_department', kind: 'hot', title: 'Trending right now' });
  }
  return flairs;
}

// games ordered by how many tags they share with the given game
export function similarGames(game, games, limit = 12) {
  const tags = new Set(game.tags);
  const words = new Set(game.title.toLowerCase().split(/\s+/));
  return games
    .filter((g) => g.id !== game.id)
    .map((g) => {
      const shared = g.tags.filter((t) => tags.has(t)).length;
      const union = new Set([...g.tags, ...tags]).size || 1;
      const wordHits = g.title.toLowerCase().split(/\s+/).filter((w) => words.has(w)).length;
      return { g, score: shared / union + 0.15 * wordHits + 0.2 * g.quality };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.g);
}
