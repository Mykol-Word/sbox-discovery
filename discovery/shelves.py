import json
import math
import random
import time
from collections import Counter
from pathlib import Path

from . import config, db, scores

DAY = 86400
RATING_WEIGHT = 10
RETENTION_WEIGHT = 25
SESSION_WEIGHT = 20
HOUR = 3600


# shortens text to the last whole word under limit
def clip(text, limit):
    if len(text) <= limit:
        return text
    return text[:limit].rsplit(' ', 1)[0].rstrip(',.;:') + '...'


# value of a counter at time ts, falling back to zero for games created after ts
def baseline(game, stat, snapshots, first, ts):
    row = snapshots.get(game['id'])
    if row:
        return row[stat]
    if game['time_created'] >= ts:
        return 0
    return first[game['id']][stat]


# builds one feature dict per live game from metadata and snapshot history
def features(conn, now):
    games = [dict(r) for r in conn.execute(
        """select g.*, c.name creator_name from games g
           left join creators c on c.steamid = g.creator where g.removed = 0""")]
    current = db.latest_stats(conn, now)
    day_ago = db.latest_stats(conn, now - DAY)
    week_ago = db.latest_stats(conn, now - 7 * DAY)
    first = db.first_stats(conn)
    oldest = conn.execute('select min(ts) from snapshots').fetchone()[0] or now
    has_day = oldest <= now - DAY
    games = [g for g in games if g['id'] in current]
    stats = [current[g['id']] for g in games]
    votes = sum(s['votes_up'] + s['votes_down'] for s in stats)
    rating_prior = sum(s['votes_up'] for s in stats) / votes if votes else 0.7
    lifetime = sum(s['lifetime_subscriptions'] for s in stats)
    retention_prior = sum(s['subscriptions'] for s in stats) / lifetime if lifetime else 0.5
    sessions = sum(s['lifetime_sessions'] for s in stats)
    session_prior = sum(s['lifetime_playtime'] for s in stats) / sessions if sessions else 1200
    out = []
    for g in games:
        s = current[g['id']]
        up, down = s['votes_up'], s['votes_down']
        life = s['lifetime_subscriptions']
        hours_7d = s['playtime_7d'] / HOUR
        hours_total = s['lifetime_playtime'] / HOUR
        hours_24h = None
        if has_day:
            played = scores.gain(s['lifetime_playtime'], baseline(g, 'lifetime_playtime', day_ago, first, now - DAY))
            hours_24h = min(played / HOUR, hours_7d)
        rating = scores.smoothed(up, up + down, rating_prior, RATING_WEIGHT)
        retention = scores.smoothed(min(s['subscriptions'], life), life, retention_prior, RETENTION_WEIGHT)
        session = (s['lifetime_playtime'] + session_prior * SESSION_WEIGHT) / (s['lifetime_sessions'] + SESSION_WEIGHT)
        age_days = max(now - g['time_created'], 0) / DAY
        out.append({
            'id': g['id'],
            'title': g['title'],
            'creator': g['creator'],
            'creatorName': g['creator_name'] or '',
            'preview': g['preview_url'],
            'description': clip(g['description'], config.DESCRIPTION_CHARS),
            'tags': [t for t in json.loads(g['tags']) if t not in config.REQUIRED_TAGS],
            'videos': json.loads(g['videos']),
            'ident': g['ident'],
            'created': g['time_created'],
            'updated': g['time_updated'],
            'subs': s['subscriptions'],
            'lifetimeSubs': life,
            'favs': s['favorited'],
            'views': s['views'],
            'comments': s['comments'],
            'votesUp': up,
            'votesDown': down,
            'hours7d': hours_7d,
            'hours24h': hours_24h,
            'sessions7d': s['sessions_7d'],
            'hoursTotal': hours_total,
            'sessionMinutes': session / 60,
            'gain24h': scores.gain(life, baseline(g, 'lifetime_subscriptions', day_ago, first, now - DAY)),
            'gain7d': scores.gain(life, baseline(g, 'lifetime_subscriptions', week_ago, first, now - 7 * DAY)),
            'ageDays': age_days,
            'wilson': scores.wilson(up, down),
            'rating': rating,
            'retention': retention,
            'momentum': scores.momentum(hours_24h, hours_7d) if has_day else 0,
            'trending': scores.trending(hours_24h, hours_7d) if has_day else 0,
            'growth': scores.growth(hours_7d, hours_total, age_days),
            'rising': scores.rising(hours_7d, hours_total, age_days),
        })
    popularity = scores.percentiles({f['id']: f['lifetimeSubs'] for f in out})
    heat = scores.percentiles({f['id']: f['trending'] for f in out})
    biggest = {f['id'] for f in sorted(out, key=lambda f: f['hoursTotal'], reverse=True)[:config.RISING_SKIP_BIGGEST]}
    for f in out:
        f['popularity'] = popularity[f['id']]
        f['established'] = f['id'] in biggest
        f['quality'] = scores.quality(f['rating'], f['retention'], bool(f['description']), bool(f['preview']))
        f['hot'] = f['trending'] > 0 and f['momentum'] >= config.TRENDING_MIN_MOMENTUM and heat[f['id']] >= config.HOT_PERCENTILE
    return out, has_day


# picks up to limit games in order, capping games per creator and shelf appearances per game
def pick(ranked, uses, limit=config.SHELF_LIMIT):
    chosen = []
    per_creator = Counter()
    for f in ranked:
        if uses[f['id']] >= config.MAX_SHELF_USES or per_creator[f['creator']] >= config.PER_CREATOR:
            continue
        chosen.append(f)
        per_creator[f['creator']] += 1
        if len(chosen) == limit:
            break
    for f in chosen:
        uses[f['id']] += 1
    return chosen


# shelf definitions in display order: key, title, material icon, card size, filter(f, now), sort key.
# each game appears on at most MAX_SHELF_USES shelves, so earlier shelves get first pick.
# only blended rankings live here; single stat sorts belong in the browse page (newest is the exception).
SHELVES = [
    ('up-and-coming', 'Up And Coming', 'rocket_launch', 'large',
     lambda f, now: (not f['established'] and f['ageDays'] <= config.RISING_MAX_AGE_DAYS
                     and f['hours7d'] >= config.RISING_MIN_HOURS and f['quality'] >= 0.4),
     lambda f: f['rising'] * (0.5 + f['quality'])),
    ('trending', 'Trending', 'local_fire_department', 'regular',
     lambda f, now: f['trending'] > 0 and f['momentum'] >= config.TRENDING_MIN_MOMENTUM,
     lambda f: f['trending'] * (0.5 + f['quality'])),
    ('newest', 'Newest', 'fiber_new', 'small',
     lambda f, now: f['preview'] and f['ageDays'] <= 30,
     lambda f: f['created']),
    ('most-played', 'Popular This Week', 'sports_esports', 'regular',
     lambda f, now: f['hours7d'] > 0,
     lambda f: f['hours7d'] * (0.5 + f['quality'])),
    ('hidden-gems', 'Hidden Gems', 'diamond', 'small',
     lambda f, now: f['votesUp'] + f['votesDown'] >= config.GEM_MIN_VOTES and f['rating'] >= 0.75 and f['popularity'] <= 0.5,
     lambda f: f['wilson'] * (1.5 - f['popularity'])),
    ('fresh-updates', 'Fresh Updates', 'update', 'regular',
     lambda f, now: (f['updated'] > now - 7 * DAY and f['updated'] - f['created'] > DAY
                     and f['quality'] >= 0.5 and f['hours7d'] >= 1),
     lambda f: f['quality'] + f['updated'] / (7 * DAY)),
    ('more-to-explore', 'More To Explore', 'travel_explore', 'large',
     lambda f, now: f['quality'] >= config.EXPLORE_QUALITY and f['votesUp'] >= 3 and f['preview'],
     lambda f: f['quality'] * (0.5 + f['shuffle'])),
]


# picks a random promising game published recently, widening the window if none qualify
def spotlight(feats, now, rng=random):
    for days in config.SPOTLIGHT_DAYS:
        fresh = [f for f in feats if f['ageDays'] <= days and f['preview'] and f['votesUp'] > 0]
        if fresh:
            ranked = sorted(fresh, key=lambda f: (f['rating'], f['hours7d']), reverse=True)
            return rng.choice(ranked[:config.SPOTLIGHT_POOL])['id']
    return None


# assembles the full discovery payload
def build(conn, now, rng=random):
    feats, has_day = features(conn, now)
    for f in feats:
        f['shuffle'] = rng.random()
    hero = spotlight(feats, now, rng)
    uses = Counter({hero: config.MAX_SHELF_USES} if hero else {})
    shelves = []
    for key, title, icon, style, keep, rank in SHELVES:
        ranked = sorted((f for f in feats if keep(f, now)), key=rank, reverse=True)
        chosen = pick(ranked, uses)
        if len(chosen) >= config.SHELF_MIN:
            shelves.append({'key': key, 'title': title, 'icon': icon, 'style': style,
                            'ids': [f['id'] for f in chosen]})
    for f in feats:
        del f['shuffle'], f['established']
        for k in ('wilson', 'rating', 'retention', 'momentum', 'trending', 'growth', 'rising', 'quality', 'popularity',
                  'ageDays', 'hours7d', 'hours24h', 'hoursTotal', 'sessionMinutes'):
            if f[k] is not None:
                f[k] = round(f[k], 4)
    return {'generatedAt': now, 'hasMomentum': has_day, 'hero': hero, 'shelves': shelves, 'games': feats}


# writes the payload as compact json for the site
def export(conn, out_dir=config.SITE_DATA_DIR, now=None):
    if now is None:
        row = conn.execute('select max(ts) from snapshots').fetchone()
        now = row[0] or int(time.time())
    payload = build(conn, now)
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / 'discovery.json'
    path.write_text(json.dumps(payload, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    return path, payload
