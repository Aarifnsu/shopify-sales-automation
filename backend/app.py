"""ড্যাশবোর্ডের ব্যাকএন্ড। ফ্রন্টএন্ডও এখান থেকেই দেখানো হয়। শুধু 127.0.0.1-এ খোলে।"""
from datetime import datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from flask import Flask, jsonify, request, send_from_directory

import analysis
import config
import demo_data
import report as report_mod
import meta_client
import secrets_store
import settings_store
import shopify_client
import status_store

ROOT = Path(__file__).resolve().parent.parent
FRONTEND = ROOT  # index.html, css/, js/ রুটে আছে
DHAKA = ZoneInfo("Asia/Dhaka")
app = Flask(__name__, static_folder=None)

KINDS = ("shopify", "meta")
STORE_KEYS = ("shopify_domain", "shopify_token", "meta_account")
PERIOD_LABELS = {
    "daily": "গতকাল",
    "weekly": "গত ৭ দিন",
    "monthly": "গত মাস",
    "custom": "কাস্টম সময়কাল",
}


class DataError(Exception):
    """ডেটা আনা যায়নি। state: off | missing | fail"""

    def __init__(self, state, reason, status=200):
        super().__init__(reason)
        self.state = state
        self.reason = reason
        self.status = status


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


def resolve_range(args):
    """period ও তারিখ থেকে (period, start, end) বের করে। ভুল হলে ValueError।
    n8n স্পেস অনুযায়ী: daily = গতকাল, weekly = আগের ৭ দিন, monthly = আগের পুরো মাস।"""
    period = args.get("period", "daily")
    today = datetime.now(DHAKA).date()
    yesterday = today - timedelta(days=1)
    if period == "daily":
        start = end = yesterday
    elif period == "monthly":
        end = today.replace(day=1) - timedelta(days=1)
        start = end.replace(day=1)
    elif period == "custom":
        try:
            start = datetime.fromisoformat(args["from"]).date()
            end = datetime.fromisoformat(args["to"]).date()
        except (KeyError, ValueError) as exc:
            raise ValueError("কাস্টম তারিখ ঠিকমতো দিন (শুরু ও শেষ)") from exc
        if start > end:
            raise ValueError("শুরুর তারিখ শেষের তারিখের আগে হতে হবে")
        if (end - start).days > 366:
            raise ValueError("কাস্টম সময়কাল এক বছরের বেশি হতে পারবে না")
    else:
        period = "weekly"
        start, end = yesterday - timedelta(days=6), yesterday
    return period, start, end


def previous_range(start, end):
    """ঠিক আগের সমান দিনের সময়কাল (তুলনার জন্য)।"""
    days = (end - start).days + 1
    prev_end = start - timedelta(days=1)
    return prev_end - timedelta(days=days - 1), prev_end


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


# ---------- data loaders (সেলস ও অ্যাড, রিপোর্ট ও বিশ্লেষণ দুই জায়গায় ব্যবহার হয়) ----------

def load_sales(store_id, start, end):
    if not _enabled(store_id, "shopify"):
        raise DataError("off", "Shopify কানেকশন বন্ধ আছে")
    if config.MODE == "demo":
        return {"demo": True, **demo_data.sales(store_id, start, end)}
    st = secrets_store.get_store(store_id)
    if not _configured(st, "shopify"):
        raise DataError("missing", "Shopify ডোমেইন বা টোকেন সেটিংসে বসানো হয়নি")
    try:
        orders = shopify_client.fetch_orders(st["shopify_domain"], st["shopify_token"], start, end)
    except shopify_client.ShopifyError as exc:
        status_store.record(store_id, "shopify", False, str(exc))
        raise DataError("fail", str(exc), 502)
    status_store.record(store_id, "shopify", True, "সফলভাবে ডাটা এসেছে")
    return {"demo": False, "_orders": orders, **shopify_client.summarize(orders, start, end)}


def load_orders(store_id, start, end):
    """রিপোর্টের জন্য কাঁচা অর্ডার (লাইভ বা ডেমো)।"""
    if not _enabled(store_id, "shopify"):
        raise DataError("off", "Shopify কানেকশন বন্ধ আছে")
    if config.MODE == "demo":
        return demo_data.orders(store_id, start, end)
    st = secrets_store.get_store(store_id)
    if not _configured(st, "shopify"):
        raise DataError("missing", "Shopify ডোমেইন বা টোকেন সেটিংসে বসানো হয়নি")
    try:
        orders = shopify_client.fetch_orders(st["shopify_domain"], st["shopify_token"], start, end)
    except shopify_client.ShopifyError as exc:
        status_store.record(store_id, "shopify", False, str(exc))
        raise DataError("fail", str(exc), 502)
    status_store.record(store_id, "shopify", True, "সফলভাবে ডাটা এসেছে")
    return orders


def load_ads(store_id, start, end):
    if not _enabled(store_id, "meta"):
        raise DataError("off", "Meta কানেকশন বন্ধ আছে")
    if config.MODE == "demo":
        return {"demo": True, **demo_data.ads(store_id, start, end)}
    st = secrets_store.get_store(store_id)
    if not _configured(st, "meta"):
        raise DataError("missing", "Meta অ্যাকাউন্ট ID বা টোকেন সেটিংসে বসানো হয়নি")
    try:
        rows = meta_client.fetch_insights(st["meta_account"], secrets_store.get_meta_token(), start, end)
    except meta_client.MetaError as exc:
        status_store.record(store_id, "meta", False, str(exc))
        raise DataError("fail", str(exc), 502)
    status_store.record(store_id, "meta", True, "সফলভাবে ডাটা এসেছে")
    return {"demo": False, **meta_client.summarize(rows, start, end)}


def _error_response(exc):
    return jsonify({"connected": False, "state": exc.state, "reason": exc.reason}), exc.status


def _range_error(exc):
    return jsonify({"connected": False, "state": "fail", "reason": str(exc)}), 400


def _sales_analysis(data):
    days = data.get("days", [])
    items = [
        {"title": "মোট অর্ডার", "text": f"{data['orders']} টি"},
        {"title": "মোট আয়", "text": f"{data['revenue']:,.0f} {data['currency']}"},
    ]
    if days:
        best = max(days, key=lambda d: d["orders"])
        worst = min(days, key=lambda d: d["orders"])
        items.append({"title": "সবচেয়ে ভালো দিন", "text": f"{best['date']} ({best['orders']} অর্ডার)"})
        items.append({"title": "সবচেয়ে কম দিন", "text": f"{worst['date']} ({worst['orders']} অর্ডার)"})
    return items


def _ads_analysis(data):
    return [
        {"title": "মোট খরচ", "text": f"{data['spend']:,.0f} {data['currency']}"},
        {"title": "ক্লিক ও CTR", "text": f"{data['clicks']:,} টি ক্লিক, CTR {data['ctr']}%"},
        {"title": "ক্রয় (purchase)", "text": f"{data['purchases']} টি"},
    ]


PENDING_NOTE = ("কেন বিক্রি হচ্ছে না, কোথায় গ্যাপ, কীভাবে আটকানো যায়, অর্ডার ট্র্যাকিং — "
                "এই বিশ্লেষণের নিয়মগুলো N8N লজিক থেকে এনে পরের ধাপে যুক্ত হবে।")


# ---------- pages ----------

@app.get("/")
def home():
    return send_from_directory(FRONTEND, "index.html")


@app.get("/<path:filename>")
def static_files(filename):
    # শুধু ফ্রন্টএন্ড ফাইল। data/ (টোকেন) ও backend/ কখনো বাইরে যাবে না।
    if filename != "index.html" and not filename.startswith(("css/", "js/")):
        return jsonify({"error": "পাওয়া যায়নি"}), 404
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
    if _store_def(store_id) is None:
        return jsonify({"error": "স্টোর পাওয়া যায়নি"}), 404
    try:
        period, start, end = resolve_range(request.args)
    except ValueError as exc:
        return _range_error(exc)
    try:
        data = load_sales(store_id, start, end)
    except DataError as exc:
        return _error_response(exc)
    data.pop("_orders", None)
    return jsonify({"connected": True, "period": PERIOD_LABELS[period],
                    "start": start.isoformat(), "end": end.isoformat(), **data})


@app.get("/api/stores/<store_id>/report")
def store_report(store_id):
    store = _store_def(store_id)
    if store is None:
        return jsonify({"error": "স্টোর পাওয়া যায়নি"}), 404
    try:
        period, start, end = resolve_range(request.args)
    except ValueError as exc:
        return _range_error(exc)
    prev_start, prev_end = previous_range(start, end)
    try:
        cur = load_orders(store_id, start, end)
        prev = load_orders(store_id, prev_start, prev_end)
    except DataError as exc:
        return _error_response(exc)
    body = report_mod.build(
        store["name"], cur, prev, period, PERIOD_LABELS[period], start, end, prev_start, prev_end,
        demo=config.MODE == "demo",
    )
    return jsonify(body)


@app.get("/api/stores/<store_id>/ads")
def store_ads(store_id):
    if _store_def(store_id) is None:
        return jsonify({"error": "স্টোর পাওয়া যায়নি"}), 404
    try:
        period, start, end = resolve_range(request.args)
    except ValueError as exc:
        return _range_error(exc)
    try:
        data = load_ads(store_id, start, end)
    except DataError as exc:
        return _error_response(exc)
    return jsonify({"connected": True, "period": PERIOD_LABELS[period],
                    "start": start.isoformat(), "end": end.isoformat(), **data})


@app.get("/api/stores/<store_id>/analysis/<kind>")
def store_analysis(store_id, kind):
    if _store_def(store_id) is None or kind not in ("sales", "ads"):
        return jsonify({"error": "ভুল অনুরোধ"}), 404
    try:
        period, start, end = resolve_range(request.args)
    except ValueError as exc:
        return _range_error(exc)
    try:
        if kind == "sales":
            data = load_sales(store_id, start, end)
            orders = data.pop("_orders", [])
            items = analysis.build(orders)["items"] if orders else _sales_analysis(data)
        else:
            data = load_ads(store_id, start, end)
            items = analysis.ads_items(data)
    except DataError as exc:
        return _error_response(exc)
    return jsonify({"connected": True, "demo": data["demo"], "items": items, "note": PENDING_NOTE})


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
