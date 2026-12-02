import json
import sqlite3
from pathlib import Path

SCHEMA = Path(__file__).with_name('schema.sql')
ADDED_COLUMNS = (
    ('games', 'videos', "text not null default '[]'"),
    ('games', 'ident', 'text'),
)
STAT_FIELDS = (
    'subscriptions', 'lifetime_subscriptions', 'favorited', 'lifetime_favorited',
    'views', 'comments', 'votes_up', 'votes_down',
    'playtime_7d', 'sessions_7d', 'lifetime_playtime', 'lifetime_sessions',
)


# opens the database, creating the file and schema if needed
def connect(path):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    conn.row_factory = sqlite3.Row
    conn.executescript(SCHEMA.read_text())
    for table, column, ddl in ADDED_COLUMNS:
        if column not in {r['name'] for r in conn.execute(f'pragma table_info({table})')}:
            conn.execute(f'alter table {table} add column {column} {ddl}')
    return conn


# inserts or refreshes a game's metadata
def upsert_game(conn, game, now):
    conn.execute(
        '''insert into games (id, creator, title, description, preview_url, tags, videos, ident, file_size,
             time_created, time_updated, first_seen, last_seen, removed)
           values (:id, :creator, :title, :description, :preview_url, :tags, :videos, :ident, :file_size,
             :time_created, :time_updated, :now, :now, 0)
           on conflict(id) do update set creator = excluded.creator, title = excluded.title,
             description = excluded.description, preview_url = excluded.preview_url,
             tags = excluded.tags, videos = excluded.videos, ident = excluded.ident, file_size = excluded.file_size,
             time_created = excluded.time_created, time_updated = excluded.time_updated,
             last_seen = excluded.last_seen, removed = 0''',
        {**game, 'tags': json.dumps(game['tags']), 'videos': json.dumps(game.get('videos', [])), 'ident': game.get('ident'), 'now': now},
    )


# latest stat row per game, keyed by game id
def latest_stats(conn, at=None):
    at = at if at is not None else 2**62
    rows = conn.execute(
        '''select s.* from snapshots s
           join (select game_id, max(ts) ts from snapshots where ts <= ? group by game_id) l
           using (game_id, ts)''',
        (at,),
    )
    return {r['game_id']: dict(r) for r in rows}


# earliest stat row per game, keyed by game id
def first_stats(conn):
    rows = conn.execute(
        '''select s.* from snapshots s
           join (select game_id, min(ts) ts from snapshots group by game_id) f
           using (game_id, ts)'''
    )
    return {r['game_id']: dict(r) for r in rows}


# writes a snapshot only when a stat differs from the previous one; returns whether it wrote
def add_snapshot(conn, game_id, ts, stats, previous):
    if previous and all(previous[f] == stats[f] for f in STAT_FIELDS):
        return False
    conn.execute(
        f'''insert or replace into snapshots (game_id, ts, {", ".join(STAT_FIELDS)})
            values (?, ?, {", ".join("?" * len(STAT_FIELDS))})''',
        (game_id, ts, *(stats[f] for f in STAT_FIELDS)),
    )
    return True


# thins snapshots older than the cutoff to the last row of each utc day
def prune(conn, cutoff):
    cur = conn.execute(
        '''delete from snapshots where ts < :cutoff and (game_id, ts) not in (
             select game_id, max(ts) from snapshots where ts < :cutoff
             group by game_id, ts / 86400)''',
        {'cutoff': cutoff},
    )
    return cur.rowcount
