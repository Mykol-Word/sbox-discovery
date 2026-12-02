-- one row per workshop item, metadata only (changes rarely)
create table if not exists games (
  id text primary key,                 -- steam publishedfileid
  creator text not null,               -- steamid64 of the author
  title text not null,
  description text not null default '',
  preview_url text,
  tags text not null default '[]',     -- json array of tag strings
  videos text not null default '[]',   -- json array of youtube video ids, in workshop order
  ident text,                          -- s&box package ident (org.name) from the workshop kv tags
  file_size integer,
  time_created integer not null,
  time_updated integer not null,
  first_seen integer not null,
  last_seen integer not null,
  removed integer not null default 0   -- 1 once a full crawl no longer returns it
);

-- stat history; a row is only written when a value changed since the previous row.
-- the value at time t is the latest row with ts <= t.
-- rows older than HOURLY_DAYS are thinned to the last row of each utc day.
create table if not exists snapshots (
  game_id text not null references games(id),
  ts integer not null,
  subscriptions integer not null,
  lifetime_subscriptions integer not null,
  favorited integer not null,
  lifetime_favorited integer not null,
  views integer not null,
  comments integer not null,
  votes_up integer not null,
  votes_down integer not null,
  playtime_7d integer not null,        -- seconds played in steam's rolling 7 day window
  sessions_7d integer not null,
  lifetime_playtime integer not null,  -- seconds played ever
  lifetime_sessions integer not null,
  primary key (game_id, ts)
) without rowid;

create table if not exists creators (
  steamid text primary key,
  name text not null,
  avatar_url text,
  fetched_at integer not null
);

create table if not exists runs (
  ts integer primary key,
  items integer not null,
  changed integer not null,
  seconds real not null,
  error text
);

create index if not exists snapshots_ts on snapshots(ts);
