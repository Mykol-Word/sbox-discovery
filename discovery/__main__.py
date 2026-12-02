import argparse
import sys
import time

from . import collect, config, db, seed, shelves


# entry point: python -m discovery <command>
def main():
    parser = argparse.ArgumentParser(prog='discovery')
    parser.add_argument('--db', help='database path (default data/discovery.db, or data/seed.db for seed)')
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('collect', help='crawl the workshop and store changed stats')
    sub.add_parser('prune', help='thin old snapshots to one per day')
    sub.add_parser('score', help='compute shelves and write site/data/discovery.json')
    sub.add_parser('update', help='collect, prune and score in one go')
    sub.add_parser('probe', help='print workshop tag counts')
    sub.add_parser('seed', help='fill a database with fake games for local development')
    args = parser.parse_args()

    if args.command == 'probe':
        total, tags = collect.probe(require_key())
        print(f'{total} items')
        for tag, n in tags.most_common():
            print(f'{n:6}  {tag}')
        return

    seeding = args.command == 'seed'
    conn = db.connect(args.db or (config.SEED_DB_PATH if seeding else config.DB_PATH))
    if seeding:
        print(f'seeded {seed.seed(conn)} games')
        return
    if args.command in ('collect', 'update'):
        items, changed = collect.collect(conn, require_key(), config.REQUIRED_TAGS)
        print(f'collected {items} items, {changed} changed')
    if args.command in ('prune', 'update'):
        removed = db.prune(conn, int(time.time()) - config.HOURLY_DAYS * 86400)
        conn.commit()
        print(f'pruned {removed} snapshots')
    if args.command in ('score', 'update'):
        path, payload = shelves.export(conn)
        print(f'wrote {path} ({len(payload["games"])} games, {len(payload["shelves"])} shelves)')


# returns the steam api key or exits with a hint
def require_key():
    if not config.STEAM_API_KEY:
        sys.exit('STEAM_API_KEY is not set (add it to .env)')
    return config.STEAM_API_KEY


if __name__ == '__main__':
    main()
