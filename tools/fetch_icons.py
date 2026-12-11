import hashlib
import re
import sys
import urllib.parse
import urllib.request
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent / 'site'
OUT = SITE / 'fonts' / 'material-symbols-rounded.woff2'
FONT_REFERENCES = [SITE / 'css' / 'style.css', SITE / 'index.html', SITE / 'game.html']
FONT_URL = re.compile(r'material-symbols-rounded\.woff2(\?v=[0-9a-f]+)?')
CSS_URL = 'https://fonts.googleapis.com/css2'
USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'

# every material symbol the site uses; add a name here, then rerun this script
ICONS = [
    'arrow_back', 'casino', 'chevron_left', 'colorize', 'chevron_right', 'dark_mode', 'diamond', 'expand_more', 'explore', 'fiber_new', 'grid_view', 'group', 'home', 'info',
    'local_fire_department', 'movie', 'new_releases', 'open_in_new', 'palette', 'play_arrow', 'recommend', 'rocket_launch',
    'schedule', 'sensors', 'sports_esports', 'thumb_up', 'travel_explore', 'tune', 'update',
]


# fetches a url as bytes with a modern browser user agent so google serves woff2
def fetch(url):
    request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


# downloads a material symbols rounded subset containing only ICONS
def main():
    query = urllib.parse.urlencode({
        'family': 'Material Symbols Rounded:opsz,wght,FILL,GRAD@20..48,400,0..1,0',
        'icon_names': ','.join(sorted(set(ICONS))),
        'display': 'block',
    })
    css = fetch(f'{CSS_URL}?{query}').decode()
    match = re.search(r'url\((https://fonts\.gstatic\.com[^)]+)\)', css)
    if not match:
        sys.exit('no font url in google fonts response')
    OUT.parent.mkdir(parents=True, exist_ok=True)
    font = fetch(match.group(1))
    OUT.write_bytes(font)
    stamp_version(hashlib.sha1(font).hexdigest()[:8])
    print(f'wrote {OUT} ({len(font)} bytes, {len(set(ICONS))} icons)')


# points every reference to the font at ?v=<hash>, so browsers drop a cached copy missing new icons
def stamp_version(version):
    for path in FONT_REFERENCES:
        text = path.read_text(encoding='utf-8')
        path.write_text(FONT_URL.sub(f'material-symbols-rounded.woff2?v={version}', text), encoding='utf-8')


if __name__ == '__main__':
    main()
