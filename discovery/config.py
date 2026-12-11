import os
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


# loads KEY=value lines from .env into the environment without overriding it
def load_env(path=ROOT / '.env'):
    if not path.exists():
        return
    for line in path.read_text().splitlines():
        key, sep, value = line.partition('=')
        if sep and not line.lstrip().startswith('#'):
            os.environ.setdefault(key.strip(), value.strip().strip('"'))


load_env()

APP_ID = 590830
STEAM_API_KEY = os.environ.get('STEAM_API_KEY', '')
REQUIRED_TAGS = [t for t in os.environ.get('DISCOVERY_TAGS', '').split(',') if t]

DB_PATH = Path(os.environ.get('DISCOVERY_DB', ROOT / 'data' / 'discovery.db'))
SEED_DB_PATH = ROOT / 'data' / 'seed.db'
SITE_DATA_DIR = ROOT / 'site' / 'data'

PAGE_SIZE = 100
PAGE_DELAY = 0.25
PLAYTIME_DAYS = 7
HOURLY_DAYS = 14
DESCRIPTION_CHARS = 8000  # steam's own limit, so descriptions export in full

SHELF_LIMIT = 20
SHELF_MIN = 4
PER_CREATOR = 2
MAX_SHELF_USES = 2
EXPLORE_QUALITY = 0.6
# votes a hidden gem needs. few games are both little known and much voted on, so this stays low; the smoothed
# rating and the wilson ranking already discount thin votes
GEM_MIN_VOTES = 3
RISING_SKIP_BIGGEST = 10
RISING_MAX_AGE_DAYS = 90
RISING_MIN_HOURS = 2
TRENDING_MIN_MOMENTUM = 1.15
HOT_PERCENTILE = 0.97
SPOTLIGHT_DAYS = (7, 14, 30)
SPOTLIGHT_POOL = 5
