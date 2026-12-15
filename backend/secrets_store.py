"""টোকেন ও অ্যাকাউন্ট তথ্য সংরক্ষণ। ফাইল: data/secrets.json (GitHub-এ যায় না)।
ব্রাউজারে কখনো পূর্ণ টোকেন ফেরত যায় না; শুধু শেষের কয়েকটা অক্ষর দেখানো হয়।"""
import json

from config import META_ENV_TOKEN, SECRETS_FILE, STORES

STORE_FIELDS = ("shopify_domain", "shopify_token", "meta_account")


def _read():
    try:
        return json.loads(SECRETS_FILE.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


def _write(data):
    SECRETS_FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def mask(value):
    if not value:
        return ""
    return "••••" + value[-4:] if len(value) > 4 else "••••"


def store_ids():
    return [s["id"] for s in STORES]


def get_store(store_id):
    base = next(s for s in STORES if s["id"] == store_id)
    saved = _read().get("stores", {}).get(store_id, {})
    return {
        "id": store_id,
        "name": base["name"],
        "shopify_domain": saved.get("shopify_domain") or base["shopify_domain"],
        "shopify_token": saved.get("shopify_token") or base["shopify_token"],
        "meta_account": saved.get("meta_account") or base["meta_account"],
    }


def get_meta_token():
    return _read().get("meta_access_token") or META_ENV_TOKEN


def update_store(store_id, values, clear=()):
    """values: যে ঘরে নতুন মান এসেছে। clear: যে ঘর মুছতে হবে।"""
    data = _read()
    entry = data.setdefault("stores", {}).setdefault(store_id, {})
    for key in STORE_FIELDS:
        if key in values and values[key].strip():
            entry[key] = values[key].strip()
    for key in clear:
        if key in STORE_FIELDS:
            entry.pop(key, None)
    _write(data)


def set_meta_token(token):
    data = _read()
    token = (token or "").strip()
    if token:
        data["meta_access_token"] = token
    else:
        data.pop("meta_access_token", None)
    _write(data)
