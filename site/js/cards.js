import { flairsFor, formatCount, gameUrl, previewEmbed } from './data.js';
import { enableDragScroll } from './drag-scroll.js';

export const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const REVEAL_DELAY = 700;
const CAN_HOVER = window.matchMedia('(hover: hover)').matches;

// creates an element with a class and optional text
export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text !== undefined) {
    node.textContent = text;
  }
  return node;
}

// material symbol icon span
export function icon(name) {
  return el('span', 'icon', name);
}

// gradient tile with initials, used when a game has no preview image
function placeholder(game) {
  let hash = 0;
  for (const c of game.id) {
    hash = (hash * 31 + c.charCodeAt(0)) % 360;
  }
  const tile = el('div', 'placeholder', game.title.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase());
  tile.style.background = `linear-gradient(135deg, hsl(${hash} 55% 38%), hsl(${(hash + 50) % 360} 60% 22%))`;
  return tile;
}

// preview image, or a placeholder if missing or broken
export function preview(game) {
  if (!game.preview) {
    return placeholder(game);
  }
  const img = el('img');
  img.src = game.preview;
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('error', () => img.replaceWith(placeholder(game)), { once: true });
  return img;
}

// plays a muted trailer over the thumbnail while the pointer rests on it
function attachHoverVideo(image, videoId) {
  const layer = el('div', 'image-hover');
  const badge = el('div', 'has-video-badge');
  badge.title = 'Has a trailer';
  badge.append(icon('play_arrow'));
  image.append(layer, badge);
  let timer = null;

  image.addEventListener('mouseenter', () => {
    const frame = el('iframe');
    frame.src = previewEmbed(videoId);
    frame.allow = 'autoplay; encrypted-media';
    frame.tabIndex = -1;
    frame.addEventListener('load', () => {
      timer = setTimeout(() => layer.classList.add('playing'), REVEAL_DELAY);
    }, { once: true });
    layer.replaceChildren(frame);
  });

  image.addEventListener('mouseleave', () => {
    clearTimeout(timer);
    layer.classList.remove('playing');
    layer.replaceChildren();
  });
}

// one game card in the given size: small, regular or large
export function renderCard(game, style, now, index = 0) {
  const card = el('div', `packagecard ${style}`);
  card.style.animationDelay = `${Math.min(index, 12) * 25}ms`;
  const image = el('div', 'image');
  const link = el('a');
  link.href = gameUrl(game.id);
  link.title = game.title;
  link.append(preview(game));
  image.append(link);
  if (CAN_HOVER && game.videos.length) {
    attachHoverVideo(image, game.videos[0]);
  }

  const flairs = flairsFor(game, now);
  if (flairs.length) {
    const bar = el('div', 'flair-bar');
    for (const f of flairs) {
      const flair = el('div', `flair flair-${f.kind}`);
      flair.title = f.title;
      flair.append(icon(f.icon));
      bar.append(flair);
    }
    image.append(bar);
  }

  if (game.playersNow > 0) {
    const live = el('div', 'live-count');
    live.title = `${game.playersNow.toLocaleString()} playing now`;
    live.textContent = formatCount(game.playersNow);
    image.append(live);
  }

  const count = el('div', 'sub-count');
  count.title = `${game.subs.toLocaleString()} current subscribers`;
  count.append(icon('group'), formatCount(game.subs));
  image.append(count);

  const header = el('div', 'package-card-header');
  const title = el('a', 'title', game.title);
  title.href = gameUrl(game.id);
  header.append(title);
  if (game.creatorName) {
    header.append(el('span', 'creator', game.creatorName));
  }
  card.append(image, header);
  return card;
}

// opens and closes a details element by animating its body height, so the band grows instead of jumping
export function animateDetails(details, body) {
  const summary = details.querySelector('summary');
  let animation = null;
  summary.addEventListener('click', (e) => {
    e.preventDefault();
    const opening = !details.classList.contains('is-open');
    const from = details.open ? body.getBoundingClientRect().height : 0;
    animation?.cancel();
    details.classList.toggle('is-open', opening);
    details.open = true;
    const to = opening ? body.scrollHeight : 0;
    const pad = getComputedStyle(body).paddingTop;
    const fromPad = from ? `${Math.min(from, parseFloat(pad))}px` : '0px';
    animation = body.animate(
      [
        { height: `${from}px`, paddingTop: fromPad, opacity: from ? 1 : 0 },
        { height: `${to}px`, paddingTop: opening ? pad : '0px', opacity: opening ? 1 : 0 },
      ],
      { duration: REDUCED_MOTION ? 0 : 280, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
    animation.onfinish = () => {
      details.open = opening;
      animation = null;
    };
  });
}

// collapsible section with a summary line and an animated body; returns { details, body }
export function collapsible(iconName, label) {
  const details = el('details', 'collapsible');
  const summary = el('summary');
  const chevron = icon('expand_more');
  chevron.classList.add('chevron');
  summary.append(icon(iconName), label, chevron);
  const body = el('div', 'collapsible-body');
  details.append(summary, body);
  animateDetails(details, body);
  return { details, body };
}

// plays the view entrance when the browser shows a page from its back/forward cache without a view transition.
// pages with a trailer iframe are never cached and reload with the usual transition; the rest come back instantly
export function animateOnRestore(target) {
  let shown = false;
  window.addEventListener('pagereveal', (e) => {
    if (shown && !e.viewTransition && !REDUCED_MOTION) {
      target().animate(
        [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
        { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      );
    }
    shown = true;
  });
}

// section header: icon and title
export function sectionHead(iconName, title) {
  const head = el('div', 'shelf-head');
  const heading = el('h2');
  heading.append(icon(iconName), title);
  head.append(heading);
  return head;
}

// arrow button on the side of a shelf that scrolls it by most of its width
function shelfArrow(side, label, onClick) {
  const button = el('button', `shelf-arrow ${side}`);
  button.append(icon(`chevron_${side}`));
  button.ariaLabel = label;
  button.addEventListener('click', onClick);
  return button;
}

// a titled, horizontally scrolling shelf of cards on a full width band; prevTone colors the seam above it
export function renderShelf(shelf, games, now, tone = 'ink', prevTone = 'hero') {
  const section = el('section', `shelf band band-${tone}`);
  section.style.setProperty('--prev-bg', `var(--tone-${prevTone})`);
  const head = sectionHead(shelf.icon, shelf.title);

  const scroller = el('div', 'scroller');
  const row = el('div', 'package-row');
  games.forEach((g, i) => row.append(renderCard(g, shelf.style, now, i)));
  scroller.append(row);
  const drag = enableDragScroll(scroller, row);

  const page = (direction) => () => {
    drag.stop();
    scroller.scrollBy({ left: direction * scroller.clientWidth * 0.8 });
  };
  const left = shelfArrow('left', 'scroll left', page(-1));
  const right = shelfArrow('right', 'scroll right', page(1));
  const updateArrows = () => {
    const max = scroller.scrollWidth - scroller.clientWidth;
    left.disabled = scroller.scrollLeft <= 2;
    right.disabled = scroller.scrollLeft >= max - 2;
  };
  scroller.addEventListener('scroll', updateArrows, { passive: true });
  window.addEventListener('resize', updateArrows);
  requestAnimationFrame(updateArrows);

  const body = el('div', 'shelf-body');
  body.append(scroller, left, right);
  section.append(head, body);
  return section;
}
