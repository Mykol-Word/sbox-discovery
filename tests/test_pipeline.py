import json
import random
import tempfile
import unittest
from collections import Counter
from pathlib import Path

from discovery import config, db, scores, seed, shelves, steam

STATS = {f: 0 for f in db.STAT_FIELDS}


class ScoreTests(unittest.TestCase):
    def test_wilson_prefers_more_evidence(self):
        self.assertGreater(scores.wilson(900, 100), scores.wilson(5, 0))
        self.assertEqual(scores.wilson(0, 0), 0.0)

    def test_trending_rewards_acceleration(self):
        self.assertGreater(scores.trending(50, 60), scores.trending(50, 350))

    def test_momentum_flat_week_is_one(self):
        self.assertAlmostEqual(scores.momentum(10, 70), 1.0)
        self.assertGreater(scores.momentum(40, 70), 3)

    def test_growth_ignores_age_for_steady_games(self):
        steady_old = scores.growth(70, 300, 30)
        steady_young = scores.growth(70, 140, 14)
        speeding_up = scores.growth(70, 100, 30)
        self.assertAlmostEqual(steady_old, steady_young, places=1)
        self.assertGreater(speeding_up, 2 * steady_old)
        self.assertAlmostEqual(scores.growth(20, 20, 3), 1.0)

    def test_percentiles(self):
        self.assertEqual(scores.percentiles({'a': 1, 'b': 5, 'c': 9}), {'a': 0, 'b': 0.5, 'c': 1})


class DbTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.conn = db.connect(Path(self.dir.name) / 't.db')
        db.upsert_game(self.conn, {'id': '1', 'creator': 'c', 'title': 't', 'description': '',
                                   'preview_url': None, 'tags': [], 'file_size': 0,
                                   'time_created': 0, 'time_updated': 0}, 0)

    def tearDown(self):
        self.conn.close()
        self.dir.cleanup()

    def test_snapshot_only_on_change(self):
        self.assertTrue(db.add_snapshot(self.conn, '1', 10, STATS, None))
        self.assertFalse(db.add_snapshot(self.conn, '1', 20, dict(STATS), STATS))
        self.assertTrue(db.add_snapshot(self.conn, '1', 30, {**STATS, 'views': 1}, STATS))
        self.assertEqual(db.latest_stats(self.conn, 25)['1']['ts'], 10)

    def test_prune_keeps_last_row_per_day(self):
        for h in range(48):
            db.add_snapshot(self.conn, '1', h * 3600, {**STATS, 'views': h}, None)
        db.prune(self.conn, 10 ** 9)
        rows = [r[0] for r in self.conn.execute('select views from snapshots order by ts')]
        self.assertEqual(rows, [23, 47])

    def test_package_ident_from_kv_tags(self):
        kv = [{'key': 'minPlayers', 'value': '1'}, {'key': 'package', 'value': 'shadb.horde_breaker'}]
        self.assertEqual(steam.package_ident(kv), 'shadb.horde_breaker')
        self.assertIsNone(steam.package_ident([{'key': 'package', 'value': 'not an ident'}]))
        self.assertIsNone(steam.package_ident([]))

    def test_plain_text_keeps_lines(self):
        raw = ('A [url=https://x]link[/url]\r\n\r\n[h3]Features[/h3]\r\n[list]\r\n[*]one [b]bold[/b]\r\n'
               '[*]two\r\n[/list]\r\n[img]http://a.png[/img]\r\n[hr][/hr]\r\nTags [EN]')
        self.assertEqual(steam.plain_text(raw), 'A link\n\nFeatures\n• one bold\n• two\n\nTags [EN]')


class ShelfTests(unittest.TestCase):
    def test_seeded_build(self):
        with tempfile.TemporaryDirectory() as d:
            conn = db.connect(Path(d) / 's.db')
            seed.seed(conn, count=80, days=9, rng=random.Random(1))
            path, payload = shelves.export(conn, Path(d))
            json.loads(path.read_text(encoding='utf-8'))
            conn.close()
        ids = {g['id'] for g in payload['games']}
        uses = Counter(i for s in payload['shelves'] for i in s['ids'])
        self.assertIn(payload['hero'], ids)
        self.assertTrue(payload['shelves'])
        self.assertLessEqual(max(uses.values()), config.MAX_SHELF_USES)
        by_id = {g['id']: g for g in payload['games']}
        for s in payload['shelves']:
            creators = Counter(by_id[i]['creator'] for i in s['ids'])
            self.assertLessEqual(max(creators.values()), config.PER_CREATOR)


if __name__ == '__main__':
    unittest.main()
