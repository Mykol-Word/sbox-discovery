# s&box discovery

An unofficial game discovery page for s&box, in the style of the old sbox.game/games page. Facepunch moved
discovery into the Steam Workshop, so this site rebuilds it from Workshop data: shelves like Up And Coming,
Trending, Hidden Gems and Recently Updated, ranked with simple transparent statistics.

## How it runs

- GitHub Actions runs `.github/workflows/update.yml` every hour (minute 17).
- It downloads the sqlite database from the `db` release, crawls the Workshop, prunes, scores, uploads the
  database back, then deploys `site/` to GitHub Pages. Nothing generated is ever committed.
- At 00 utc it also uploads a rolling weekday backup (`backup-mon.db.gz` ...).
- Costs nothing except the domain. Secrets: `STEAM_API_KEY` (repo secret). Optional `DISCOVERY_TAGS` (repo variable).
- Scheduled workflows are disabled after 60 days without repo activity. The workflow re-enables itself through the
  api every monday at 00 utc (`actions: write`) to reset that; if it still gets disabled, run `gh workflow enable update`.

## Data source facts

- s&box is Steam app 590830. Its Workshop is queried with `IPublishedFileService/QueryFiles/v1` (needs a key),
  paged with `cursor`, 100 per page, ordered by publication date so a crawl sees every item once.
- `ISteamUser/GetPlayerSummaries/v2` gives creator names (100 ids per call, refreshed weekly).
- No live player counts exist in the Workshop API. Never show a green "playing now" style count; the card badge
  is current subscribers.
- Playtime is real (checked dec 2026): `playtime_stats` (with `return_playtime_stats=7`) is a rolling 7 day
  window of seconds and sessions, and `lifetime_playtime` / `lifetime_playtime_sessions` are totals. It is the
  strongest signal available and works from the first crawl, before any history exists.
- Games carry the `Game` tag (554 of 3227 items in dec 2026; the rest are dupes, maps, addons). `DISCOVERY_TAGS=Game`.
  Every item with a genre tag also has `Game`. The `Game` tag itself is stripped from the exported tags.
- `time_created` is the Workshop publish date. Discovery moved to the Workshop in nov 2026, so most older games
  look under a month old until early 2027. Age based shelves (Up And Coming, Just Created) are skewed until then.
- A full crawl takes about 8 seconds (6 pages for games).
- `return_previews=1` lists previews; `preview_type` 1 entries carry a `youtubevideoid` (about 1 in 5 games).
  Stored as `games.videos`, validated as 11 char youtube ids, embedded via youtube-nocookie.com.
- Schema changes to existing tables go through `ADDED_COLUMNS` in `db.py` so the live database migrates in place.
- Steam is the single source of truth for everything stored. Facepunch's public api
  (`public.facepunch.com/sbox`) changes often, so it is used for one thing only: live player counts, fetched by
  the browser through `/api/players` and never stored. Facepunch sends no cors headers, hence the proxy:
  `worker/players.js` (cloudflare worker, route `<domain>/api/players`, 60s edge cache so all visitors share one
  upstream request per minute) and `tools/dev_server.py` locally. Upstream query `type:game sort:playersnow`
  returns only games with players, in one small response.
- Live counts are matched to steam games by normalized title (also without `[tags]` and subtitles, and the
  facepunch package ident); ambiguous keys are skipped. About 95% of live games match. The browser keeps the
  counts for 60s in sessionStorage; if the proxy fails the site simply shows no live counts.
- Browse all defaults to sorting by Playing now; without live counts it falls back to Trending, then to
  hours played this week.
- sbox.watch (`sbox.watch/openapi.json`) wraps the same facepunch api plus its own history; not used.
- Do not scrape steamcommunity.com html or bypass its age gate; use the web api only.

## What is stored

- `games`: metadata per item (title, creator, description, preview, tags, created, updated, seen times, removed).
- `snapshots`: counters per item (subscriptions, lifetime subscriptions, favorites, views, comments, votes up and
  down, playtime). A row is written only when a value changed, so the value at time t is the latest row with
  `ts <= t`. Rows older than 14 days are thinned to the last row of each utc day.
- `creators`, `runs` (one row per crawl with counts, duration and error).
- Items missing from a complete crawl are flagged `removed`, never deleted.

## Scores (discovery/scores.py, discovery/shelves.py)

- `hours7d`: hours played in steam's 7 day window. `hours24h`: growth of lifetime playtime over 24h, null until
  24h of history exists (`hasMomentum` in the payload). `sessionMinutes`: lifetime playtime per session, smoothed.
- `gain24h`, `gain7d`: growth of `lifetime_subscriptions` (only rises). Exported, not yet used by shelves.
- `wilson`: 95% wilson lower bound of upvote share. Used where confidence matters (Highly Rated, Hidden Gems).
- `rating`, `retention`: bayesian smoothed upvote share and subscriptions / lifetime subscriptions, pulled toward
  the platform mean so tiny samples do not dominate.
- `momentum`: last 24h of play vs the daily average of the 6 days before. `trending`: `log1p(hours24h) *
  min(momentum, 4)^2`, so spikes beat size. Trending shelf needs momentum >= 1.15 and is hidden (and the browse
  default sort falls back to hours this week) until 24h of history exists.
- `growth`: this week's daily playtime vs the game's own lifetime daily average. Lifetime playtime also starts at
  the workshop publish date, so a share of lifetime would just measure age; this ratio does not.
- `rising`: `log1p(hours7d) * clamp(growth, 0.5, 3)`. Up And Coming skips the 10 games with the most lifetime
  playtime (a fixed count, not a percentile; the catalog is small) and needs 2+ hours this week.
- Fresh Updates ranks by quality plus update recency (one day of recency is worth ~0.14 quality), not playtime,
  so it does not repeat Popular This Week.
- `quality` (anti slop): `0.45 rating + 0.35 retention + 0.1 has description + 0.1 has preview`. Session length
  is shown but never ranked on; longer is not better. Most shelves multiply by `0.5 + quality` or need a floor.
- `popularity`: lifetime subscriber percentile. `hot`: top 3% trending.
- Shelves: Up And Coming, Trending, Newest, Popular This Week, Hidden Gems, Fresh Updates, More To Explore (good
  games, order reshuffled every update). Only blended rankings get a shelf, plus Newest; other single stat sorts
  belong in the browse page. A game may appear on up to 2 shelves; the goal is wide coverage, not zero repeats.
- New Game Spotlight: a random pick each update from the 5 best rated games published in the last 7 days (widens
  to 14, then 30) that have a preview and at least one upvote.
- Shelf picking caps 2 games per creator per shelf and 2 shelf appearances per game, so coverage stays wide.
  Shelves with fewer than 4 games are dropped.
- Similar games are computed in the browser from tag overlap and title words.
- Planned: text embeddings for similarity and search, llm tags and blurbs, thumbnail checks. Run these only for
  items whose `time_updated` changed.

## Commands

- `python -m discovery seed` fake games with 2 weeks of history into `data/seed.db` (no key needed)
- `python -m discovery --db data/seed.db score` write `site/data/discovery.json` from the seed database
- `python -m discovery update` collect, prune and score against `data/discovery.db` (needs `STEAM_API_KEY` in `.env`)
- `python -m discovery probe` print workshop tag counts
- `python -m unittest` run tests (seconds)
- `python tools/dev_server.py` serve the site with the `/api/players` proxy, then open http://localhost:8765
- headless check: `chrome --headless=new --screenshot=out.png --window-size=1440,1900 --virtual-time-budget=8000 http://localhost:8765/`

## Layout

- `discovery/` python pipeline, standard library only
  - `config.py` settings and `.env` loading, `schema.sql`, `db.py` storage helpers
  - `steam.py` web api client and item parsing, `collect.py` crawl
  - `scores.py` pure scoring functions, `shelves.py` features, shelf picking and json export
  - `seed.py` fake data, `__main__.py` cli
- `site/` static site, vanilla html/css/js modules, no build step
  - `index.html` (home shelves and `#browse` grid), `game.html?id=` (detail and similar games)
  - `js/data.js` loading and formatting, `js/cards.js` cards and shelves, `js/drag-scroll.js`, `js/home.js`, `js/game.js`, `js/spin.js`
  - `css/style.css` palette and sizes taken from the archived sbox.game styles (july 2026 snapshot)
  - `data/discovery.json` generated, not committed
- `worker/` cloudflare worker for live player counts (`npx wrangler deploy` from that folder after setting the route)
- `tools/` `dev_server.py` local server with the players proxy, `fetch_icons.py` icon font subset
- `tests/` unittest suite
- `data/` local databases, not committed

## Style

- Industrial but clean and calm. Do not add decoration that was not asked for (no section numbers, no extra
  rules or strips, no glows). Violet accent `#8b5cf6` / `#a78bfa`, otherwise flat colors.
- New Game Spotlight: the game's art fills the hero band behind the text, masked to fade at the left, right and
  bottom edges so it blends into the band.
- Page is a stack of full width background bands with hard edges: a violet hero band (subtle vertical gradient),
  then shelves alternating two close dark tones, `ink` `#0f0d15` and `deep` `#15121c` (`BAND_TONES` in
  `home.js`). Keep tones similar; contrasting stacked bands look spliced. Bands are just backgrounds, never
  framed boxes.
- The only hatching is the 16px seam at the top of each band: wide diagonal stripes alternating the previous
  band color (`--prev-bg`) and the band color, so the two blend. No hatching anywhere else.
- Boxes that would be rounded are chamfered octagons instead: one shared `clip-path` rule driven by `--cut`
  (4 to 14px, mostly rectangular). Card borders are a 1px outer layer that turns violet on hover.
- Shelf arrows sit on the left and right sides of each row, shown on hover, hidden at the ends.
- Live players: steady green dot with a soft glow and the count, bottom left of the card. No pulsing.
- Spin tab (`#spin`, `js/spin.js`): case opening style strip that glides (2.6s ease out) onto a random game under a
  center marker, then shows the winner. The last 5 winners are skipped when the pool allows (localStorage
  `spin-history`). Advanced options (collapsed by default): tags (a game must have all selected), only games with live players, minimum
  upvote share, release window. Games without a thumbnail never spin.
- Content aligns to `--gutter` (max width 1760px with modest padding) so there is no big empty margin; shelf
  rows bleed to the right edge.
- Fonts: Outfit for headings and titles, Plus Jakarta Sans for body (google fonts), Material Symbols Rounded for
  icons (self hosted subset).
- The icon font is a self hosted subset (`site/fonts/`). When using a new icon, add it to `ICONS` in
  `tools/fetch_icons.py` and run `python tools/fetch_icons.py`, or it renders as plain text. The script also
  stamps `?v=<hash>` on every font reference so browsers fetch the new subset instead of a cached one.
- `.icon` sets `text-transform: none`; ligatures break if an icon inherits uppercase or lowercase styling.
- All cards are square (steam thumbnails are square); variety comes from size: `small`, `regular`, `large`.
  Flairs top left, subscriber badge bottom right, play badge top right when a trailer exists. Hovering a card
  with a trailer plays it muted over the thumbnail.
- Mouse drag scrolling (`drag-scroll.js`): the row eases toward the pointer, keeps a little inertia on release
  (friction 0.92 per frame) and rubber bands past the ends, springing back. Touch uses native scrolling.
- Sizing scales with the screen: every size is in `rem` (only 1 to 3px hairlines stay px), and the root font
  size is fluid, `clamp(14px, 0.3vw + 11.7px, 26px)` (16px at 1440 wide, about 23px at 4k). Big monitors get
  larger ui and still see more cards per row. Under 760px the phone layout takes over with a fixed 16px root
  and its own rules (icon only nav, smaller cards, two column browse grid, stacked game page).
- Game page shows Playing now, Subscribers, Hours Played, Rating and Released up front; Played this week, Avg
  session, Retention and Updated sit in a collapsed More info section (`collapsible()` in `cards.js`).
- Calm motion with `--ease-out`; nothing snaps. Respect reduced motion. Switching tabs fades the old view out
  and the new one in (`route()` in `home.js`); page to page navigation uses a cross document view transition.
  Collapsible panels animate their height (`animateDetails` in `spin.js`), never jump open.
- Footer shows only the last updated time. No Facepunch logos.
- Relative times (released, updated, flairs) use the visitor's current time (`nowSeconds()`), not the data's
  generation time; the footer's "Updated ..." ticks live via `liveUpdated()`.

## Coding rules

- Minimal, concise, human readable code. No over-engineering or premature abstraction.
- Python uses the standard library only. The site uses no frameworks, dependencies or build steps.
- Scoring functions stay pure and tested; tunable numbers live in `config.py` or as named constants.
- Never put the api key in urls that get logged, in errors, or in committed files.
- Comments are rare, lowercase, no emojis. Every function gets a one line comment above it.

## Coding style

- python: `snake_case` functions and variables, `UPPER_CASE` constants, single quotes
- js: `camelCase` variables and functions, `UPPER_CASE` constants, `const` by default, `let` only when reassigned,
  never `var`, `===` only, braces on the same line, one statement per line
- `kebab-case` for site file names, css classes and ids
- json payload keys are `camelCase`

## Git rules

- Commit messages are one plain lowercase line, concise. No emojis, no ai attribution or co-author lines.
