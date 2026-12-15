""".env থেকে সেটিংস পড়ে। টোকেন কখনো অন্য কোথাও লেখা হয় না।"""
import os
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env")

DATA_DIR = ROOT / "data"
DATA_DIR.mkdir(exist_ok=True)
SETTINGS_FILE = DATA_DIR / "settings.json"

# তিনটি স্টোরের স্থায়ী তালিকা। ID ফ্রন্টএন্ড ও ব্যাকএন্ড দুই জায়গাতেই এক।
STORES = [
    {
        "id": "beauty-thai",
        "name": "Beauty Thai",
        "shopify_domain": os.getenv("SHOPIFY_BEAUTY_THAI_DOMAIN", ""),
        "shopify_token": os.getenv("SHOPIFY_BEAUTY_THAI_TOKEN", ""),
        "meta_account": os.getenv("META_AD_ACCOUNT_BEAUTY_THAI", ""),
    },
    {
        "id": "style-maniacs",
        "name": "Style Maniacs",
        "shopify_domain": os.getenv("SHOPIFY_STYLE_MANIACS_DOMAIN", ""),
        "shopify_token": os.getenv("SHOPIFY_STYLE_MANIACS_TOKEN", ""),
        "meta_account": os.getenv("META_AD_ACCOUNT_STYLE_MANIACS", ""),
    },
    {
        "id": "maniacs-man",
        "name": "Maniacs Man",
        "shopify_domain": os.getenv("SHOPIFY_MANIACS_MAN_DOMAIN", ""),
        "shopify_token": os.getenv("SHOPIFY_MANIACS_MAN_TOKEN", ""),
        "meta_account": os.getenv("META_AD_ACCOUNT_MANIACS_MAN", ""),
    },
]

META_ACCESS_TOKEN = os.getenv("META_ACCESS_TOKEN", "")
