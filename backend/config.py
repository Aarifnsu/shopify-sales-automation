"""পাথ ও ডিফল্ট সেটিংস। আসল টোকেন এখানে থাকে না; সেগুলো data/secrets.json-এ যায়।"""
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

DATA_DIR = ROOT / "data"
DATA_DIR.mkdir(exist_ok=True)
SECRETS_FILE = DATA_DIR / "secrets.json"   # টোকেন ও অ্যাকাউন্ট ID (GitHub-এ যায় না)
SETTINGS_FILE = DATA_DIR / "settings.json"  # চালু/বন্ধ সুইচ
STATUS_FILE = DATA_DIR / "status.json"      # শেষ যাচাইয়ের ফল

# run/launch.bat থেকে আসে: "live" = আসল ডাটা, "demo" = নকল ডাটা
MODE = os.getenv("DASHBOARD_MODE", "demo").lower()
if MODE not in ("live", "demo"):
    MODE = "demo"

META_ENV_TOKEN = os.getenv("META_ACCESS_TOKEN", "")

# হোম পেজের বাটনের ক্রম: Style Maniacs, Beauty with Thai, Maniacs Man
STORES = [
    {
        "id": "style-maniacs",
        "name": "Style Maniacs",
        "shopify_domain": os.getenv("SHOPIFY_STYLE_MANIACS_DOMAIN", ""),
        "shopify_token": os.getenv("SHOPIFY_STYLE_MANIACS_TOKEN", ""),
        "meta_account": os.getenv("META_AD_ACCOUNT_STYLE_MANIACS", ""),
    },
    {
        "id": "beauty-thai",
        "name": "Beauty with Thai",
        "shopify_domain": os.getenv("SHOPIFY_BEAUTY_THAI_DOMAIN", ""),
        "shopify_token": os.getenv("SHOPIFY_BEAUTY_THAI_TOKEN", ""),
        "meta_account": os.getenv("META_AD_ACCOUNT_BEAUTY_THAI", ""),
    },
    {
        "id": "maniacs-man",
        "name": "Maniacs Man",
        "shopify_domain": os.getenv("SHOPIFY_MANIACS_MAN_DOMAIN", ""),
        "shopify_token": os.getenv("SHOPIFY_MANIACS_MAN_TOKEN", ""),
        "meta_account": os.getenv("META_AD_ACCOUNT_MANIACS_MAN", ""),
    },
]
