import { youtubeEmbed } from './data.js';

const VIDEO_ID = /^[\w-]{11}$/;

// fills the page with one youtube trailer, for the s&box game: its browser can only open whole pages and youtube
// refuses embeds that are not inside one (error 153), so this page hosts the iframe. ?v=<id>, &preview or &autoplay
function renderEmbed() {
  const params = new URLSearchParams(location.search);
  const id = params.get('v') || '';
  if (!VIDEO_ID.test(id)) {
    return;
  }
  const frame = document.createElement('iframe');
  frame.src = `${youtubeEmbed(id, params.has('preview'))}${params.has('autoplay') ? '&autoplay=1' : ''}`;
  frame.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
  frame.allowFullscreen = true;
  document.body.append(frame);
}

renderEmbed();
