import { formatCount, formatHours, gameUrl, liveUpdated, loadData, nowSeconds, percent, workshopUrl } from './data.js';
import { animateOnRestore, el, icon, renderCard, renderShelf } from './cards.js';
import { renderSpin } from './spin.js';

const TAG_COUNT = 16;
const BAND_TONES = ['ink', 'deep'];

let defaultSort = 'playersNow';
let currentView = null;

const VIEWS = ['home', 'browse', 'spin'];
const VIEW_OUT = [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px)' }];
const VIEW_IN = [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }];
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const GRID_LIMIT = 120;

// renders the new game spotlight: text over the game's art, which fades into the band
function renderHero(game) {
  const hero = document.getElementById('hero');
  const body = el('div', 'hero-body');
  const kicker = el('div', 'hero-kicker');
  kicker.append(icon('new_releases'), 'New Game Spotlight');
  const stats = el('div', 'hero-stats');
  if (game.playersNow > 0) {
    stats.append(statLine('sensors', `${formatCount(game.playersNow)} playing now`));
  }
  stats.append(statLine('group', `${formatCount(game.subs)} subscribers`));
  if (game.votesUp + game.votesDown > 0) {
    stats.append(statLine('thumb_up', percent(game.votesUp / (game.votesUp + game.votesDown))));
  }
  if (game.hours7d > 0) {
    stats.append(statLine('schedule', `${formatHours(game.hours7d)} played this week`));
  }
  const buttons = el('div', 'btn-row');
  const more = el('a', 'btn primary');
  more.href = gameUrl(game.id);
  more.append(icon('info'), 'More Info');
  const workshop = el('a', 'btn');
  workshop.href = workshopUrl(game.id);
  workshop.target = '_blank';
  workshop.rel = 'noopener';
  workshop.append(icon('open_in_new'), 'Workshop');
  buttons.append(more, workshop);
  body.append(kicker, el('h1', '', game.title));
  if (game.description) {
    body.append(el('p', 'hero-blurb', truncate(game.description, 160)));
  }
  body.append(stats, buttons);
  hero.replaceChildren(body);
  if (game.preview) {
    const media = el('div', 'hero-media');
    const img = el('img');
    img.src = game.preview;
    img.alt = '';
    media.append(img);
    hero.parentElement.querySelector('.hero-media')?.remove();
    hero.before(media);
  }
  hero.hidden = false;
}

// icon followed by text
function statLine(name, text) {
  const s = el('span', 'stat');
  s.append(icon(name), text);
  return s;
}

// shortens text to a word boundary
function truncate(text, max) {
  if (text.length <= max) {
    return text;
  }
  return `${text.slice(0, text.lastIndexOf(' ', max))}...`;
}

// renders every shelf in payload order
function renderShelves(data) {
  const root = document.getElementById('shelves');
  root.replaceChildren(...data.shelves.map((s, i) => renderShelf(
    s, s.ids.map((id) => data.byId.get(id)).filter(Boolean), nowSeconds(),
    BAND_TONES[i % BAND_TONES.length], i === 0 ? 'hero' : BAND_TONES[(i - 1) % BAND_TONES.length],
  )));
}

// reads sort, query and tag from the location hash
function browseState() {
  const params = new URLSearchParams(location.hash.split('?')[1] || '');
  return { sort: params.get('sort') || defaultSort, q: params.get('q') || '', tag: params.get('tag') || '' };
}

// writes browse state into the hash without adding history entries for typing
function setBrowseState(next, replace = false) {
  const state = { ...browseState(), ...next };
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(state)) {
    if (v && !(k === 'sort' && v === defaultSort)) {
      params.set(k, v);
    }
  }
  const hash = `#browse${params.size ? `?${params}` : ''}`;
  if (replace) {
    history.replaceState(null, '', hash);
    route();
  } else {
    location.hash = hash;
  }
}

// renders the filtered, sorted grid of all games
function renderBrowse(data) {
  const { sort, q, tag } = browseState();
  const query = q.trim().toLowerCase();
  document.getElementById('sort').value = sort;
  document.querySelector('.searchbox input').value = q;
  document.getElementById('browse-title').textContent = query ? `Results for "${q}"` : tag ? `Tagged ${tag}` : 'All games';

  const counts = new Map();
  data.games.forEach((g) => g.tags.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const tags = [...counts].sort((a, b) => b[1] - a[1]).slice(0, TAG_COUNT).map(([t]) => t);
  document.getElementById('tags').replaceChildren(...tags.map((t) => {
    const chip = el('button', `tag${t === tag ? ' active' : ''}`, t);
    chip.addEventListener('click', () => setBrowseState({ tag: t === tag ? '' : t }));
    return chip;
  }));

  const games = data.games
    .filter((g) => !tag || g.tags.includes(tag))
    .filter((g) => !query || `${g.title} ${g.creatorName} ${g.tags.join(' ')}`.toLowerCase().includes(query))
    .sort((a, b) => b[sort] - a[sort])
    .slice(0, GRID_LIMIT);
  const grid = document.getElementById('grid');
  grid.replaceChildren(...games.map((g, i) => renderCard(g, 'regular', nowSeconds(), i)));
  if (!games.length) {
    grid.replaceChildren(el('div', 'empty', 'No games match that search.'));
  }
}

// shows the view named by the hash
async function route() {
  const data = await loadData();
  const view = ['browse', 'spin'].find((name) => location.hash.startsWith(`#${name}`)) || 'home';
  document.querySelectorAll('.nav a').forEach((a) => {
    a.classList.toggle('active', a.dataset.view === view);
  });
  const render = () => {
    if (view === 'browse') {
      renderBrowse(data);
    }
    if (view === 'spin') {
      renderSpin(data);
    }
  };
  if (view === currentView) {
    render();
    return;
  }
  const previous = currentView && document.getElementById(`${currentView}-view`);
  currentView = view;
  if (previous && !REDUCED_MOTION) {
    await previous.animate(VIEW_OUT, { duration: 140, easing: 'ease-in' }).finished;
    if (currentView !== view) {
      return;
    }
  }
  for (const name of VIEWS) {
    document.getElementById(`${name}-view`).hidden = name !== view;
  }
  render();
  if (previous) {
    window.scrollTo(0, 0);
  }
  if (!REDUCED_MOTION) {
    document.getElementById(`${view}-view`).animate(VIEW_IN, { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' });
  }
}

// loads data, renders the home view and wires up controls
async function init() {
  let data;
  try {
    data = await loadData();
  } catch (e) {
    document.getElementById('shelves').replaceChildren(el('div', 'empty', e.message));
    return;
  }
  if (data.hero && data.byId.has(data.hero)) {
    renderHero(data.byId.get(data.hero));
  }
  renderShelves(data);
  if (!data.hasMomentum) {
    document.querySelector('#sort option[value="trending"]').remove();
  }
  if (!data.hasLivePlayers) {
    defaultSort = data.hasMomentum ? 'trending' : 'hours7d';
    document.querySelector('#sort option[value="playersNow"]').remove();
  }
  liveUpdated(document.getElementById('updated-at'), data.generatedAt);

  const search = document.querySelector('.searchbox');
  search.addEventListener('submit', (e) => e.preventDefault());
  search.q.addEventListener('input', () => setBrowseState({ q: search.q.value }, location.hash.startsWith('#browse')));
  document.getElementById('sort').addEventListener('change', (e) => setBrowseState({ sort: e.target.value }));
  window.addEventListener('hashchange', route);
  route();
}

animateOnRestore(() => document.getElementById(`${currentView || 'home'}-view`));
init();
