"""ড্যাশবোর্ডের ব্যাকএন্ড। ফ্রন্টএন্ডও এখান থেকেই দেখানো হয়। শুধু 127.0.0.1-এ খোলে।"""
from datetime import date, timedelta
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

import config
import demo_data
import meta_client
import secrets_store
import settings_store
import shopify_client
import status_store

FRONTEND = Path(__file__).resolve().parent.parent / "frontend"
app = Flask(__name__, static_folder=None)

KINDS = ("shopify", "meta")
STORE_KEYS = ("shopify_domain", "shopify_token", "meta_account")


# ---------- helpers ----------

def _store_def(store_id):
    return next((s for s in config.STORES if s["id"] == store_id), None)


def _enabled(store_id, kind):
    return bool(settings_store.load().get(store_id, {}).get(kind))


def _configured(store, kind):
    if kind == "shopify":
        return bool(store["shopify_domain"] and store["shopify_token"])
    return bool(store["meta_account"] and secrets_store.get_meta_token())


def _state(store, kind):
    """off | demo | missing | unknown | ok | fail"""
    if not _enabled(store["id"], kind):
        return "off"
    if config.MODE == "demo":
        return "demo"
    if not _configured(store, kind):
        return "missing"
    saved = status_store.get(store["id"], kind)
    if saved is None:
        return "unknown"
    return "ok" if saved["ok"] else "fail"


def _settings_payload():
    flags = settings_store.load()
    out = {
        "mode": config.MODE,
        "meta_token_masked": secrets_store.mask(secrets_store.get_meta_token()),
        "stores": {},
    }
    for s in config.STORES:
        st = secrets_store.get_store(s["id"])
        f = flags.get(s["id"], {})
        out["stores"][s["id"]] = {
            "name": s["name"],
            "shopify_domain": st["shopify_domain"],
            "shopify_token_masked": secrets_store.mask(st["shopify_token"]),
            "meta_account": st["meta_account"],
            "shopify_enabled": bool(f.get("shopify")),
            "meta_enabled": bool(f.get("meta")),
        }
    return out


# ---------- pages ----------

@app.get("/")
def home():
    return send_from_directory(FRONTEND, "index.html")


@app.get("/settings")
def settings_page():
    return send_from_directory(FRONTEND, "settings.html")


@app.get("/<path:filename>")
def static_files(filename):
    return send_from_directory(FRONTEND, filename)


# ---------- read APIs ----------

@app.get("/api/mode")
def mode():
    return jsonify({"mode": config.MODE})


@app.get("/api/stores")
def list_stores():
    out = []
    for s in config.STORES:
        st = secrets_store.get_store(s["id"])
        item = {"id": s["id"], "name": s["name"]}
        for kind in KINDS:
            saved = status_store.get(s["id"], kind) or {}
            item[kind] = {
                "enabled": _enabled(s["id"], kind),
                "configured": _configured(st, kind),
                "state": _state(st, kind),
                "message": saved.get("message", ""),
                "checked_at": saved.get("checked_at", ""),
            }
        out.append(item)
    return jsonify(out)


@app.get("/api/notifications")
def notifications():
    if config.MODE == "demo":
        return jsonify([])
    items = []
    for s in config.STORES:
        st = secrets_store.get_store(s["id"])
        for kind, label in (("shopify", "Shopify"), ("meta", "Meta")):
            if _state(st, kind) == "fail":
                saved = status_store.get(s["id"], kind) or {}
                items.append({
                    "store_id": s["id"],
                    "kind": kind,
                    "text": f"{s['name']}-এর {label} টোকেন কাজ করছে না: {saved.get('message', '')}. "
                            "সেটিংসে গিয়ে নতুন টোকেন বসান।",
                })
    return jsonify(items)


@app.get("/api/stores/<store_id>/sales")
def store_sales(store_id):
    store = _store_def(store_id)
    if store is None:
        return jsonify({"error": "স্টোর পাওয়া যায়নি"}), 404
    st = secrets_store.get_store(store_id)
    if not _enabled(store_id, "shopify"):
        return jsonify({"connected": False, "state": "off", "reason": "Shopify কানেকশন বন্ধ আছে"})
    if config.MODE == "demo":
        return jsonify({"connected": True, "demo": True, "period": "গত ৭ দিন",
                        **demo_data.sales(store_id)})
    if not _configured(st, "shopify"):
        return jsonify({"connected": False, "state": "missing",
                        "reason": "Shopify ডোমেইন বা টোকেন সেটিংসে বসানো হয়নি"})
    since = (date.today() - timedelta(days=7)).isoformat()
    try:
        orders = shopify_client.fetch_orders(st["shopify_domain"], st["shopify_token"], since)
    except shopify_client.ShopifyError as exc:
        status_store.record(store_id, "shopify", False, str(exc))
        return jsonify({"connected": False, "state": "fail", "reason": str(exc)}), 502
    status_store.record(store_id, "shopify", True, "সফলভাবে ডাটা এসেছে")
    return jsonify({"connected": True, "period": "গত ৭ দিন", **shopify_client.summarize(orders)})


@app.get("/api/stores/<store_id>/ads")
def store_ads(store_id):
    store = _store_def(store_id)
    if store is None:
        return jsonify({"error": "স্টোর পাওয়া যায়নি"}), 404
    st = secrets_store.get_store(store_id)
    if not _enabled(store_id, "meta"):
        return jsonify({"connected": False, "state": "off", "reason": "Meta কানেকশন বন্ধ আছে"})
    if config.MODE == "demo":
        return jsonify({"connected": True, "demo": True, "period": "গত ৭ দিন",
                        "insights": demo_data.ads(store_id)})
    if not _configured(st, "meta"):
        return jsonify({"connected": False, "state": "missing",
                        "reason": "Meta অ্যাকাউন্ট ID বা টোকেন সেটিংসে বসানো হয়নি"})
    try:
        row = meta_client.fetch_insights(st["meta_account"], secrets_store.get_meta_token())
    except meta_client.MetaError as exc:
        status_store.record(store_id, "meta", False, str(exc))
        return jsonify({"connected": False, "state": "fail", "reason": str(exc)}), 502
    status_store.record(store_id, "meta", True, "সফলভাবে ডাটা এসেছে")
    return jsonify({"connected": True, "period": "গত ৭ দিন", "insights": row})


# ---------- settings APIs (টোকেন শুধু সার্ভারে লেখা হয়) ----------

@app.get("/api/settings")
def get_settings():
    return jsonify(_settings_payload())


@app.post("/api/settings/store/<store_id>")
def update_store_settings(store_id):
    if _store_def(store_id) is None:
        return jsonify({"error": "স্টোর পাওয়া যায়নি"}), 404
    body = request.get_json(silent=True) or {}

    values = {k: body[k] for k in STORE_KEYS if isinstance(body.get(k), str) and body[k].strip()}
    clear = [k for k in (body.get("clear") or []) if k in STORE_KEYS]
    if values or clear:
        secrets_store.update_store(store_id, values, clear)
        touched = set(values) | set(clear)
        if touched & {"shopify_domain", "shopify_token"}:
            status_store.clear(store_id, "shopify")
        if touched & {"meta_account"}:
            status_store.clear(store_id, "meta")

    flags = settings_store.load()
    for kind in KINDS:
        key = f"{kind}_enabled"
        if key in body:
            flags.setdefault(store_id, {})[kind] = bool(body[key])
    settings_store.save(flags)
    return jsonify(_settings_payload())


@app.post("/api/settings/meta-token")
def set_meta_token():
    body = request.get_json(silent=True) or {}
    if body.get("clear"):
        secrets_store.set_meta_token("")
    elif isinstance(body.get("token"), str) and body["token"].strip():
        secrets_store.set_meta_token(body["token"])
    for s in config.STORES:
        status_store.clear(s["id"], "meta")
    return jsonify({"meta_token_masked": secrets_store.mask(secrets_store.get_meta_token())})


@app.post("/api/stores/<store_id>/test/<kind>")
def test_connection(store_id, kind):
    if _store_def(store_id) is None or kind not in KINDS:
        return jsonify({"ok": False, "message": "ভুল অনুরোধ"}), 400
    if config.MODE == "demo":
        return jsonify({"ok": True, "message": "ডেমো মোডে টেস্ট হয় না। লাইভ মোডে চালালে আসল টেস্ট হবে।"})

    st = secrets_store.get_store(store_id)
    try:
        if kind == "shopify":
            if not (st["shopify_domain"] and st["shopify_token"]):
                raise ValueError("ডোমেইন বা টোকেন বসানো নেই")
            name = shopify_client.test_connection(st["shopify_domain"], st["shopify_token"])
            msg = f"সংযুক্ত: {name}"
        else:
            token = secrets_store.get_meta_token()
            if not token:
                raise ValueError("Meta টোকেন বসানো নেই")
            if st["meta_account"]:
                name = meta_client.test_account(st["meta_account"], token)
                msg = f"অ্যাকাউন্ট ঠিক আছে: {name}"
            else:
                name = meta_client.test_token(token)
                msg = f"টোকেন ঠিক আছে: {name}"
    except (ValueError, shopify_client.ShopifyError, meta_client.MetaError) as exc:
        status_store.record(store_id, kind, False, str(exc))
        return jsonify({"ok": False, "message": str(exc)})

    status_store.record(store_id, kind, True, msg)
    return jsonify({"ok": True, "message": msg})


if __name__ == "__main__":
    print(f"Shopify Sales Automation - mode: {config.MODE}")
    print("Open http://127.0.0.1:5000 in your browser (Ctrl+C to stop)")
    app.run(host="127.0.0.1", port=5000, debug=False)
