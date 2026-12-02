// pages opened from the s&box game (?ingame, remembered for the visit). its browser drops new windows and steam://
// links, so workshop and open in steam clicks are handed to the game instead, which opens the steam overlay. the
// game watches the url for an ?open=<id>.<nonce> marker, set without a reload and cleared shortly after
const IN_GAME_KEY = 'in-game';
const OPEN_PATTERN = /(?:filedetails\/\?id=|CommunityFilePage\/)(\d+)/;
const OPEN_CLEAR_MS = 1000;

// replaces the current url's open marker, or removes it when value is null
function setOpenMarker(value) {
  const url = new URL(location.href);
  if (value) {
    url.searchParams.set('open', value);
  } else {
    url.searchParams.delete('open');
  }
  history.replaceState(history.state, '', url);
}

// hands clicks on workshop and steam links to the game
function onLinkClick(event) {
  const link = event.target.closest('a[href]');
  const match = link && link.href.match(OPEN_PATTERN);
  if (!match) {
    return;
  }
  event.preventDefault();
  setOpenMarker(`${match[1]}.${Date.now()}`);
  setTimeout(() => setOpenMarker(null), OPEN_CLEAR_MS);
}

if (new URLSearchParams(location.search).has('ingame')) {
  sessionStorage.setItem(IN_GAME_KEY, '1');
}
if (sessionStorage.getItem(IN_GAME_KEY)) {
  document.addEventListener('click', onLinkClick, true);
}
