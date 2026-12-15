"""ড্যাশবোর্ডের ব্যাকএন্ড। ফ্রন্টএন্ডও এখান থেকেই পরিবেশন হয়।"""
from datetime import date, timedelta
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

import config
import meta_client
import settings_store
import shopify_client

FRONTEND = Path(__file__).resolve().parent.parent / "frontend"

app = Flask(__name__, static_folder=None)


def _store(store_id):
    return next((s for s in config.STORES if s["id"] == store_id), None)


@app.get("/")
def home():
    return send_from_directory(FRONTEND, "index.html")


@app.get("/settings")
def settings_page():
    return send_from_directory(FRONTEND, "settings.html")


@app.get("/<path:filename>")
def static_files(filename):
    return send_from_directory(FRONTEND, filename)


@app.get("/api/stores")
def list_stores():
    flags = settings_store.load()
    stores = []
    for s in config.STORES:
        conn = flags.get(s["id"], {})
        stores.append({
            "id": s["id"],
            "name": s["name"],
            "shopify": {
                "enabled": bool(conn.get("shopify")),
                "configured": bool(s["shopify_domain"] and s["shopify_token"]),
            },
            "meta": {
                "enabled": bool(conn.get("meta")),
                "configured": bool(s["meta_account"] and config.META_ACCESS_TOKEN),
            },
        })
    return jsonify(stores)


@app.get("/api/stores/<store_id>/sales")
def store_sales(store_id):
    store = _store(store_id)
    if not store:
        return jsonify({"error": "স্টোর পাওয়া যায়নি"}), 404
    flags = settings_store.load().get(store_id, {})
    if not flags.get("shopify"):
        return jsonify({"connected": False, "reason": "Shopify কানেকশন বন্ধ আছে"})
    if not (store["shopify_domain"] and store["shopify_token"]):
        return jsonify({"connected": False, "reason": "Shopify টোকেন .env-এ বসানো হয়নি"})
    since = (date.today() - timedelta(days=7)).isoformat()
    try:
        orders = shopify_client.fetch_orders(store["shopify_domain"], store["shopify_token"], since)
    except shopify_client.ShopifyError as exc:
        return jsonify({"connected": False, "reason": str(exc)}), 502
    return jsonify({"connected": True, "period": "গত ৭ দিন", **shopify_client.summarize(orders)})


@app.get("/api/stores/<store_id>/ads")
def store_ads(store_id):
    store = _store(store_id)
    if not store:
        return jsonify({"error": "স্টোর পাওয়া যায়নি"}), 404
    flags = settings_store.load().get(store_id, {})
    if not flags.get("meta"):
        return jsonify({"connected": False, "reason": "Meta কানেকশন বন্ধ আছে"})
    if not (store["meta_account"] and config.META_ACCESS_TOKEN):
        return jsonify({"connected": False, "reason": "Meta অ্যাকাউন্ট বা টোকেন .env-এ বসানো হয়নি"})
    try:
        row = meta_client.fetch_insights(store["meta_account"], config.META_ACCESS_TOKEN)
    except meta_client.MetaError as exc:
        return jsonify({"connected": False, "reason": str(exc)}), 502
    return jsonify({"connected": True, "period": "গত ৭ দিন", "insights": row})


@app.get("/api/settings")
def get_settings():
    return jsonify(settings_store.load())


@app.post("/api/settings")
def update_settings():
    body = request.get_json(silent=True) or {}
    current = settings_store.load()
    for store_id, flags in body.items():
        if store_id not in current or not isinstance(flags, dict):
            continue
        for key in ("shopify", "meta"):
            if key in flags:
                current[store_id][key] = bool(flags[key])
    settings_store.save(current)
    return jsonify(current)


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=False)
