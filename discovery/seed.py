import random
import time

from . import db

HOUR = 3600
ADJECTIVES = ['Neon', 'Tiny', 'Feral', 'Cozy', 'Haunted', 'Turbo', 'Sky', 'Rusty', 'Pixel', 'Lunar',
              'Soggy', 'Mega', 'Silent', 'Wobbly', 'Frozen', 'Cursed', 'Golden', 'Sandy']
NOUNS = ['Drift', 'Heist', 'Bakery', 'Arena', 'Outpost', 'Golf', 'Prophunt', 'Tycoon', 'Survival',
         'Racers', 'Dungeon', 'Party', 'Backrooms', 'Fishing', 'Parkour', 'Deathrun', 'Kart', 'Defense']
TAGS = ['game', 'multiplayer', 'singleplayer', 'shooter', 'horror', 'racing', 'puzzle', 'sandbox',
        'party', 'simulation', 'roleplay', 'platformer', 'casual', 'competitive']


# fills a database with fake games and two weeks of hourly history for local development
def seed(conn, count=160, days=14, rng=None):
    rng = rng or random.Random(7)
    now = int(time.time()) // HOUR * HOUR
    start = now - days * 86400
    creators = [str(76561198000000000 + i) for i in range(count // 3)]
    for i, steamid in enumerate(creators):
        conn.execute('insert or replace into creators values (?, ?, null, ?)', (steamid, f'creator{i}', now))
    for i in range(count):
        created = now - int(rng.expovariate(1 / 60) * 86400) - HOUR
        appeal = rng.lognormvariate(0, 1.2)
        likeable = rng.betavariate(6, 2)
        game = {
            'id': str(3100000000 + i),
            'creator': rng.choice(creators),
            'title': f'{rng.choice(ADJECTIVES)} {rng.choice(NOUNS)}',
            'description': '' if rng.random() < 0.15 else 'A fake game generated for local development.',
            'preview_url': None if rng.random() < 0.1 else f'https://picsum.photos/seed/sbox{i}/640/360',
            'tags': ['game'] + rng.sample(TAGS[1:], rng.randint(1, 3)),
            'file_size': rng.randint(10, 900) * 1_000_000,
            'time_created': created,
            'time_updated': created,
        }
        if rng.random() < 0.3:
            game['time_updated'] = now - rng.randint(0, 10) * 86400
        game['time_updated'] = max(game['time_updated'], created)
        db.upsert_game(conn, game, now)
        stats = None
        lifetime = int(appeal * 40 * min((start - created) / 86400, 30)) if created < start else 0
        hot = rng.random() < 0.1
        for ts in range(max(start, created), now + 1, HOUR):
            rate = appeal * (3 if hot and ts > now - 2 * 86400 else 1) * (2 if ts - created < 7 * 86400 else 1)
            lifetime += sum(rng.random() < rate / 6 for _ in range(6))
            subs = int(lifetime * (0.35 + 0.55 * likeable))
            votes = int(lifetime * 0.08)
            up = sum(rng.random() < likeable for _ in range(votes)) if votes < 400 else int(votes * likeable)
            new = {
                'subscriptions': subs, 'lifetime_subscriptions': lifetime,
                'favorited': int(lifetime * 0.05), 'lifetime_favorited': int(lifetime * 0.06),
                'views': lifetime * 4, 'comments': votes // 5, 'votes_up': up, 'votes_down': votes - up,
                'playtime_7d': int(lifetime * likeable * 900), 'sessions_7d': int(lifetime * likeable),
                'lifetime_playtime': lifetime * int(likeable * 3600), 'lifetime_sessions': lifetime * 2,
            }
            if db.add_snapshot(conn, game['id'], ts, new, stats):
                stats = new
    conn.commit()
    return count
