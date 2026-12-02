import { formatCount, formatHours, gameUrl, nowSeconds, percent, workshopUrl } from './data.js';
import { animateDetails, el, icon, preview } from './cards.js';

const HISTORY_KEY = 'spin-history';
const NO_REPEAT = 5;
const STRIP_LENGTH = 52;
const WINNER_INDEX = 44;
const SPIN_MS = 2600;
const TAG_COUNT = 16;
const DAY = 86400;
const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const RATING_OPTIONS = [['Any rating', 0], ['70%+', 0.7], ['80%+', 0.8], ['90%+', 0.9]];
const AGE_OPTIONS = [['Any time', 0], ['Last 7 days', 7], ['Last 30 days', 30], ['Last 90 days', 90]];

const filters = { tags: new Set(), liveOnly: false, minRating: 0, maxAgeDays: 0 };
let initialized = false;
let spinning = false;

// share of positive votes, or null when a game has none
function upvoteShare(game) {
  const votes = game.votesUp + game.votesDown;
  return votes ? game.votesUp / votes : null;
}

// games that match the current filters; games without a thumbnail never spin
function matchingGames(games) {
  const now = nowSeconds();
  return games.filter((g) => g.preview
    && [...filters.tags].every((t) => g.tags.includes(t))
    && (!filters.liveOnly || g.playersNow > 0)
    && (!filters.minRating || (upvoteShare(g) ?? 0) >= filters.minRating)
    && (!filters.maxAgeDays || now - g.created <= filters.maxAgeDays * DAY));
}

// ids of the most recent winners, newest first
function recentWinners() {
  try {
    return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]');
  } catch {
    return [];
  }
}

// records a winner so it is skipped for the next NO_REPEAT spins
function remember(id) {
  const history = [id, ...recentWinners().filter((x) => x !== id)].slice(0, NO_REPEAT);
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
}

// random element of a list
function randomOf(list) {
  return list[Math.floor(Math.random() * list.length)];
}

// random winner avoiding as many recent winners as the pool allows
function pickWinner(pool) {
  const recent = recentWinners();
  for (let keep = recent.length; keep >= 0; keep--) {
    const blocked = new Set(recent.slice(0, keep));
    const options = pool.filter((g) => !blocked.has(g.id));
    if (options.length) {
      return randomOf(options);
    }
  }
  return null;
}

// one square tile in the strip
function stripItem(game) {
  const item = el('div', 'spin-item');
  item.append(preview(game));
  return item;
}

// fills the strip with random games from the pool, with the winner at WINNER_INDEX when given
function fillStrip(strip, pool, winner) {
  const items = Array.from({ length: STRIP_LENGTH }, (_, i) => stripItem(i === WINNER_INDEX && winner ? winner : randomOf(pool)));
  strip.classList.remove('done');
  strip.style.transition = 'none';
  strip.style.transform = 'translateX(0)';
  strip.replaceChildren(...items);
  return items;
}

// icon and text pill
function pill(name, text) {
  const s = el('span', 'stat');
  s.append(icon(name), text);
  return s;
}

// link styled as a button
function linkButton(className, iconName, text, href, external = false) {
  const a = el('a', className);
  a.href = href;
  if (external) {
    a.target = '_blank';
    a.rel = 'noopener';
  }
  a.append(icon(iconName), text);
  return a;
}

// shows the winning game under the spinner
function renderResult(game) {
  const art = el('a', 'spin-winner-art');
  art.href = gameUrl(game.id);
  art.append(preview(game));
  const info = el('div', 'spin-winner-info');
  info.append(el('h2', '', game.title));
  if (game.creatorName) {
    info.append(el('div', 'game-creator', `by ${game.creatorName}`));
  }
  const stats = el('div', 'hero-stats');
  if (game.playersNow > 0) {
    stats.append(pill('sensors', `${formatCount(game.playersNow)} playing now`));
  }
  stats.append(pill('group', `${formatCount(game.subs)} subscribers`));
  const share = upvoteShare(game);
  if (share !== null) {
    stats.append(pill('thumb_up', percent(share)));
  }
  if (game.hours7d > 0) {
    stats.append(pill('schedule', `${formatHours(game.hours7d)} played this week`));
  }
  const buttons = el('div', 'btn-row');
  buttons.append(
    linkButton('btn primary', 'info', 'View Game', gameUrl(game.id)),
    linkButton('btn', 'open_in_new', 'Workshop', `https://steamcommunity.com/sharedfiles/filedetails/?id=${encodeURIComponent(game.id)}`, true),
  );
  info.append(stats, buttons);
  const winner = el('div', 'spin-winner');
  winner.append(art, info);
  document.getElementById('spin-result').replaceChildren(winner);
}

// runs one spin: builds a fresh strip and glides it so the winner stops under the marker
function spin(data) {
  const pool = matchingGames(data.games);
  const winner = pickWinner(pool);
  if (spinning || !winner) {
    return;
  }
  spinning = true;
  const button = document.getElementById('spin-button');
  button.disabled = true;
  const strip = document.getElementById('spin-strip');
  const items = fillStrip(strip, pool, winner);
  const target = items[WINNER_INDEX];
  const windowWidth = strip.parentElement.clientWidth;
  const jitter = (Math.random() - 0.5) * target.offsetWidth * 0.7;
  const offset = target.offsetLeft + target.offsetWidth / 2 + jitter - windowWidth / 2;
  const duration = REDUCED_MOTION ? 0 : SPIN_MS;

  const finish = () => {
    target.classList.add('won');
    strip.classList.add('done');
    remember(winner.id);
    renderResult(winner);
    spinning = false;
    button.disabled = false;
  };
  requestAnimationFrame(() => {
    strip.style.transition = `transform ${duration}ms cubic-bezier(0.08, 0.7, 0.12, 1)`;
    strip.style.transform = `translateX(${-offset}px)`;
    if (duration) {
      strip.addEventListener('transitionend', finish, { once: true });
    } else {
      finish();
    }
  });
}

// labelled row inside the advanced options
function optionRow(label, ...controls) {
  const row = el('div', 'option-row');
  row.append(el('span', 'option-label', label), ...controls);
  return row;
}

// select element built from [label, value] pairs, calling onChange with the chosen value
function choice(options, onChange) {
  const select = el('select', 'select');
  options.forEach(([label, value]) => {
    const option = el('option', '', label);
    option.value = String(value);
    select.append(option);
  });
  select.addEventListener('change', () => onChange(Number(select.value)));
  return select;
}

// builds the advanced options panel; every change refreshes the pool count
function renderOptions(data, onChange) {
  const counts = new Map();
  data.games.forEach((g) => g.tags.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const tags = [...counts].sort((a, b) => b[1] - a[1]).slice(0, TAG_COUNT).map(([t]) => t);
  const chips = el('div', 'tag-list');
  tags.forEach((t) => {
    const chip = el('button', 'tag', t);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      filters.tags.has(t) ? filters.tags.delete(t) : filters.tags.add(t);
      chip.classList.toggle('active', filters.tags.has(t));
      onChange();
    });
    chips.append(chip);
  });

  const body = document.getElementById('spin-options-body');
  body.replaceChildren(optionRow('Tags', chips));
  if (data.hasLivePlayers) {
    const toggle = el('label', 'toggle');
    const box = el('input');
    box.type = 'checkbox';
    box.addEventListener('change', () => {
      filters.liveOnly = box.checked;
      onChange();
    });
    toggle.append(box, 'Only games being played right now');
    body.append(optionRow('Players', toggle));
  }
  body.append(
    optionRow('Rating', choice(RATING_OPTIONS, (v) => {
      filters.minRating = v;
      onChange();
    })),
    optionRow('Released', choice(AGE_OPTIONS, (v) => {
      filters.maxAgeDays = v;
      onChange();
    })),
  );
}

// sets up the spin view once: options, pool count, an idle strip and the spin button
export function renderSpin(data) {
  if (initialized) {
    return;
  }
  initialized = true;
  const count = document.getElementById('spin-count');
  const button = document.getElementById('spin-button');
  const update = () => {
    const pool = matchingGames(data.games);
    count.textContent = pool.length ? `${pool.length.toLocaleString()} games in the pool` : 'No games match these options';
    button.disabled = spinning || !pool.length;
    if (!spinning && pool.length && !document.querySelector('.spin-item.won')) {
      fillStrip(document.getElementById('spin-strip'), pool);
    }
  };
  renderOptions(data, update);
  animateDetails(document.querySelector('.spin-options'), document.getElementById('spin-options-body'));
  button.addEventListener('click', () => spin(data));
  update();
}
