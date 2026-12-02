import { youtubeEmbed } from './data.js';

const VIDEO_ID = /^[\w-]{11}$/;
// previews render the player at this size, then scale it to cover the card with a band cut off the top and bottom.
// youtube's title bar and corner icons are a fixed size in pixels, so in a big player they fall inside those bands
const PREVIEW_WIDTH = 960;
const PREVIEW_HEIGHT = 540;
const PREVIEW_CROP = 72;

// fills the page with one youtube trailer: for the s&box game, whose browser can only open whole pages (youtube
// refuses embeds that are not inside one, error 153), and for card hover previews. ?v=<id>, &preview or &autoplay
function renderEmbed() {
  const params = new URLSearchParams(location.search);
  const id = params.get('v') || '';
  if (!VIDEO_ID.test(id)) {
    return;
  }
  const preview = params.has('preview');
  const frame = document.createElement('iframe');
  frame.src = `${youtubeEmbed(id, preview)}${params.has('autoplay') ? '&autoplay=1' : ''}`;
  frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  frame.allowFullscreen = true;
  document.body.append(frame);
  if (preview) {
    document.body.classList.add('preview');
    const fit = () => fitPreview(frame);
    fit();
    window.addEventListener('resize', fit);
  }
}

// scales the preview player to cover the page with its top and bottom bands out of view
function fitPreview(frame) {
  const scale = Math.max(innerWidth / PREVIEW_WIDTH, innerHeight / (PREVIEW_HEIGHT - 2 * PREVIEW_CROP));
  frame.style.width = `${PREVIEW_WIDTH}px`;
  frame.style.height = `${PREVIEW_HEIGHT}px`;
  frame.style.transform = `translate(-50%, -50%) scale(${scale})`;
}

renderEmbed();
