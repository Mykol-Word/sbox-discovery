import time
from collections import Counter

from . import config, db, steam

CREATOR_REFRESH_DAYS = 7


# crawls the whole workshop once, storing metadata and changed stats
def collect(conn, key, tags=()):
    now = int(time.time())
    started = time.monotonic()
    previous = db.latest_stats(conn)
    items = changed = 0
    error = None
    try:
        for item in steam.query_items(key, tags):
            parsed = steam.parse_item(item)
            if not parsed:
                continue
            game, stats = parsed
            db.upsert_game(conn, game, now)
            changed += db.add_snapshot(conn, game['id'], now, stats, previous.get(game['id']))
            items += 1
        conn.execute('update games set removed = 1 where last_seen < ? and removed = 0', (now,))
        refresh_creators(conn, key, now)
    except RuntimeError as e:
        error = str(e)
    conn.execute(
        'insert into runs (ts, items, changed, seconds, error) values (?, ?, ?, ?, ?)',
        (now, items, changed, round(time.monotonic() - started, 2), error),
    )
    conn.commit()
    if error:
        raise RuntimeError(error)
    return items, changed


# fetches names for creators that are new or stale
def refresh_creators(conn, key, now):
    stale = now - CREATOR_REFRESH_DAYS * 86400
    rows = conn.execute(
        '''select distinct g.creator from games g left join creators c on c.steamid = g.creator
           where g.creator != '' and (c.steamid is null or c.fetched_at < ?)''',
        (stale,),
    )
    ids = [r[0] for r in rows]
    for player in steam.player_summaries(key, ids):
        conn.execute(
            '''insert or replace into creators (steamid, name, avatar_url, fetched_at)
               values (?, ?, ?, ?)''',
            (player['steamid'], player.get('personaname', ''), player.get('avatarmedium'), now),
        )


# counts tags across a single crawl so REQUIRED_TAGS can be chosen
def probe(key):
    tags = Counter()
    total = 0
    for item in steam.query_items(key):
        total += 1
        tags.update(t['tag'] for t in item.get('tags', []))
    return total, tags
