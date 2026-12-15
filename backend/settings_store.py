"""কানেকশন চালু/বন্ধের অবস্থা সংরক্ষণ। টোকেন এখানে থাকে না।"""
import json

from config import SETTINGS_FILE, STORES


def _default():
    return {s["id"]: {"shopify": True, "meta": True} for s in STORES}


def load():
    try:
        data = json.loads(SETTINGS_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        data = {}
    defaults = _default()
    for store_id, flags in defaults.items():
        data.setdefault(store_id, flags)
    return data


def save(data):
    SETTINGS_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
