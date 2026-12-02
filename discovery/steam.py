import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

from . import config

API = 'https://api.steampowered.com'
QUERY_BY_PUBLICATION_DATE = 1
PREVIEW_YOUTUBE = 1
YOUTUBE_ID = re.compile(r'^[A-Za-z0-9_-]{11}$')
PACKAGE_IDENT = re.compile(r'^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$')
BBCODE_TAG = re.compile(
    r'\[/?(?:b|i|u|strike|spoiler|noparse|h1|h2|h3|url|list|olist|quote|code|hr|table|tr|th|td)(?:=[^\]]*)?\]', re.I)
BBCODE_DROPPED = re.compile(r'\[(img|previewyoutube)(?:=[^\]]*)?\].*?\[/\1\]', re.I | re.S)
BBCODE_ITEM = re.compile(r'\[\*\][ \t]*')


# calls a steam web api endpoint with retries and backoff
def call(path, params, retries=4):
    url = f'{API}/{path}/?{urllib.parse.urlencode(params)}'
    request = urllib.request.Request(url, headers={'User-Agent': 'sbox-discovery'})
    for attempt in range(retries):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                return json.load(response)
        except urllib.error.HTTPError as e:
            if e.code in (400, 401, 403) or attempt == retries - 1:
                raise RuntimeError(f'steam {path} failed: http {e.code}') from None
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt == retries - 1:
                raise RuntimeError(f'steam {path} failed: {e}') from None
        time.sleep(2 ** attempt)


# yields every public workshop item for the app, paging with a cursor
def query_items(key, tags=()):
    params = {
        'key': key,
        'appid': config.APP_ID,
        'query_type': QUERY_BY_PUBLICATION_DATE,
        'numperpage': config.PAGE_SIZE,
        'return_vote_data': 1,
        'return_tags': 1,
        'return_previews': 1,
        'return_kv_tags': 1,
        'return_playtime_stats': config.PLAYTIME_DAYS,
        'cursor': '*',
    }
    for i, tag in enumerate(tags):
        params[f'requiredtags[{i}]'] = tag
    while True:
        response = call('IPublishedFileService/QueryFiles/v1', params)['response']
        items = response.get('publishedfiledetails', [])
        yield from items
        cursor = response.get('next_cursor')
        if not items or not cursor or cursor == params['cursor']:
            return
        params['cursor'] = cursor
        time.sleep(config.PAGE_DELAY)


# fetches display names and avatars for up to 100 steamids per call
def player_summaries(key, steamids):
    steamids = list(steamids)
    for i in range(0, len(steamids), 100):
        batch = ','.join(steamids[i:i + 100])
        response = call('ISteamUser/GetPlayerSummaries/v2', {'key': key, 'steamids': batch})
        yield from response['response'].get('players', [])


# valid youtube ids from an item's previews, in workshop display order
def youtube_ids(previews):
    ordered = sorted(previews, key=lambda p: int(p.get('sortorder') or 0))
    ids = [p.get('youtubevideoid', '') for p in ordered if int(p.get('preview_type', -1)) == PREVIEW_YOUTUBE]
    return [v for v in ids if YOUTUBE_ID.match(v)]


# workshop bbcode as plain text, keeping line breaks and list bullets. steam's own strip_description_bbcode
# also drops every line break
def plain_text(bbcode):
    text = BBCODE_DROPPED.sub('', bbcode.replace('\r\n', '\n').replace('\r', '\n'))
    text = BBCODE_ITEM.sub('• ', text)
    lines = []
    for line in text.split('\n'):
        plain = BBCODE_TAG.sub('', line).strip()
        # a line that only held tags, like [list] or [hr][/hr], goes away instead of leaving a gap
        if plain or not BBCODE_TAG.search(line):
            lines.append(plain)
    return re.sub(r'\n{3,}', '\n\n', '\n'.join(lines)).strip()


# the s&box package ident (org.name) from an item's kv tags, or None
def package_ident(kvtags):
    for kv in kvtags:
        if kv.get('key') == 'package' and PACKAGE_IDENT.match(kv.get('value', '')):
            return kv['value']
    return None


# splits a raw workshop item into game metadata and stats, or None if unusable
def parse_item(item):
    if int(item.get('result', 1)) != 1 or item.get('banned') or not item.get('title'):
        return None
    votes = item.get('vote_data') or {}
    playtime = item.get('playtime_stats') or {}
    game = {
        'id': str(item['publishedfileid']),
        'creator': str(item.get('creator', '')),
        'title': item['title'].strip(),
        'description': plain_text(item.get('file_description') or item.get('short_description') or ''),
        'preview_url': item.get('preview_url') or None,
        'tags': [t['tag'] for t in item.get('tags', []) if t.get('tag')],
        'videos': youtube_ids(item.get('previews', [])),
        'ident': package_ident(item.get('kvtags', [])),
        'file_size': int(item.get('file_size') or 0),
        'time_created': int(item.get('time_created') or 0),
        'time_updated': int(item.get('time_updated') or item.get('time_created') or 0),
    }
    stats = {
        'subscriptions': int(item.get('subscriptions') or 0),
        'lifetime_subscriptions': int(item.get('lifetime_subscriptions') or 0),
        'favorited': int(item.get('favorited') or 0),
        'lifetime_favorited': int(item.get('lifetime_favorited') or 0),
        'views': int(item.get('views') or 0),
        'comments': int(item.get('num_comments_public') or 0),
        'votes_up': int(votes.get('votes_up') or 0),
        'votes_down': int(votes.get('votes_down') or 0),
        'playtime_7d': int(playtime.get('playtime_seconds') or 0),
        'sessions_7d': int(playtime.get('num_sessions') or 0),
        'lifetime_playtime': int(item.get('lifetime_playtime') or 0),
        'lifetime_sessions': int(item.get('lifetime_playtime_sessions') or 0),
    }
    return game, stats
