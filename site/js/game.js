import {
  formatCount, formatHours, liveUpdated, loadData, nowSeconds, percent, similarGames, timeAgo, workshopUrl,
  youtubeEmbed, youtubeThumb,
} from './data.js';
import {
  REDUCED_MOTION, animateOnRestore, collapsible, el, icon, preview, renderShelf, sectionHead,
} from './cards.js';

// clamps a long description to a few lines, with a toggle that animates it open and shut. runs once the
// description is on the page, since it measures whether the text overflows
function clampDescription(wrap) {
  const body = wrap.querySelector('.description-body');
  body.classList.add('clamped');
  if (body.scrollHeight <= body.clientHeight + 2) {
    body.classList.remove('clamped');
    return;
  }
  const label = el('span', '', 'Show more');
  const chevron = icon('expand_more');
  chevron.classList.add('chevron');
  const toggle = el('button', 'description-toggle');
  toggle.type = 'button';
  toggle.append(label, chevron);
  let animation = null;
  toggle.addEventListener('click', () => {
    const opening = body.classList.contains('clamped');
    const from = body.getBoundingClientRect().height;
    animation?.cancel();
    body.classList.toggle('clamped', !opening);
    wrap.classList.toggle('is-open', opening);
    label.textContent = opening ? 'Show less' : 'Show more';
    const to = body.getBoundingClientRect().height;
    animation = body.animate(
      [{ maxHeight: `${from}px` }, { maxHeight: `${to}px` }],
      { duration: REDUCED_MOTION ? 0 : 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  });
  wrap.append(toggle);
}

// labelled stat box
function tile(label, value) {
  const t = el('div', 'stat-tile');
  t.append(el('div', 'label', label), el('div', 'value', value));
  return t;
}

// trailer player with a thumbnail strip when there is more than one video
function renderTrailer(videos) {
  const section = el('section', 'trailer');
  const heading = sectionHead('movie', videos.length > 1 ? 'Trailers' : 'Trailer');
  const player = el('div', 'trailer-player');
  const frame = el('iframe');
  frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  frame.allowFullscreen = true;
  frame.src = youtubeEmbed(videos[0]);
  player.append(frame);
  section.append(heading, player);
  if (videos.length > 1) {
    const list = el('div', 'trailer-list');
    videos.forEach((id, i) => {
      const thumb = el('button', `trailer-thumb${i === 0 ? ' active' : ''}`);
      thumb.style.backgroundImage = `url("${youtubeThumb(id)}")`;
      thumb.ariaLabel = `play trailer ${i + 1}`;
      thumb.addEventListener('click', () => {
        frame.src = `${youtubeEmbed(id)}&autoplay=1`;
        list.querySelectorAll('.trailer-thumb').forEach((t) => t.classList.toggle('active', t === thumb));
      });
      list.append(thumb);
    });
    section.append(list);
  }
  return section;
}

// renders the detail page for one game
function renderGame(game, data) {
  document.title = `${game.title} - s&box gallery`;
  const now = nowSeconds();
  const votes = game.votesUp + game.votesDown;

  const media = el('div', 'game-media');
  media.append(preview(game));

  const side = el('div', 'game-side');
  side.append(el('h1', '', game.title));
  if (game.creatorName) {
    side.append(el('div', 'game-creator', `by ${game.creatorName}`));
  }
  const stats = el('div', 'stat-grid');
  stats.append(
    tile('Playing now', game.playersNow > 0 ? formatCount(game.playersNow) : '0'),
    tile('Subscribers', formatCount(game.subs)),
    tile('Hours Played', formatHours(game.hoursTotal)),
    tile('Rating', votes ? `${percent(game.votesUp / votes)} of ${formatCount(votes)}` : 'no votes'),
    tile('Released', timeAgo(game.created, now)),
  );
  const more = collapsible('info', 'More info');
  const moreStats = el('div', 'stat-grid');
  moreStats.append(
    tile('Played this week', formatHours(game.hours7d)),
    tile('Avg session', formatHours(game.sessionMinutes / 60)),
    tile('Retention', percent(game.retention)),
    tile('Updated', timeAgo(game.updated, now)),
  );
  more.body.append(moreStats);
  const buttons = el('div', 'btn-row');
  const open = el('a', 'btn primary');
  open.href = `steam://url/CommunityFilePage/${game.id}`;
  open.append(icon('play_arrow'), 'Open in Steam');
  const web = el('a', 'btn');
  web.href = workshopUrl(game.id);
  web.target = '_blank';
  web.rel = 'noopener';
  web.append(icon('open_in_new'), 'Workshop');
  buttons.append(open, web);
  const tags = el('div', 'tag-list');
  for (const t of game.tags) {
    const chip = el('a', 'tag', t);
    chip.href = `./#browse?tag=${encodeURIComponent(t)}`;
    tags.append(chip);
  }
  side.append(stats, more.details, buttons, tags);

  const description = el('div', 'game-description');
  description.append(el('p', 'description-body', game.description || 'No description.'));
  document.getElementById('game').replaceChildren(media, side, description);
  clampDescription(description);
  if (game.videos.length) {
    document.getElementById('trailer').replaceChildren(renderTrailer(game.videos));
    document.getElementById('trailer-band').hidden = false;
  }

  const similar = similarGames(game, data.games);
  if (similar.length) {
    document.getElementById('similar').replaceChildren(renderShelf(
      { icon: 'recommend', title: 'More Like This', style: 'regular' }, similar, now,
      'deep', game.videos.length ? 'ink' : 'hero',
    ));
  }
}

// loads the game named in the query string
async function init() {
  const root = document.getElementById('game');
  try {
    const data = await loadData();
    const game = data.byId.get(new URLSearchParams(location.search).get('id'));
    liveUpdated(document.getElementById('updated-at'), data.generatedAt);
    if (!game) {
      root.replaceChildren(el('div', 'empty', 'Game not found.'));
      return;
    }
    renderGame(game, data);
  } catch (e) {
    root.replaceChildren(el('div', 'empty', e.message));
  }
}

// returns to the page the visitor came from on this site, which keeps its scroll position, or home without one
function goBack() {
  const fromHere = document.referrer && new URL(document.referrer).origin === location.origin;
  if (fromHere && history.length > 1) {
    history.back();
  } else {
    location.href = './';
  }
}

document.getElementById('back').addEventListener('click', (e) => {
  e.preventDefault();
  goBack();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !e.target.closest('input, select, textarea')) {
    goBack();
  }
});

const search = document.querySelector('.searchbox');
search.addEventListener('submit', (e) => {
  e.preventDefault();
  location.href = `./#browse?q=${encodeURIComponent(search.q.value)}`;
});

animateOnRestore(() => document.querySelector('main'));
init();
