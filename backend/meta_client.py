"""Meta Marketing API থেকে শুধু পড়ার (read-only) অ্যাড ডাটা। কোনো বদল বা বাজেট পরিবর্তন হয় না।"""
import json
from datetime import timedelta

import requests

GRAPH_VERSION = "v21.0"
BASE = f"https://graph.facebook.com/{GRAPH_VERSION}"


class MetaError(Exception):
    pass


def _get(path, params):
    try:
        resp = requests.get(f"{BASE}/{path}", params=params, timeout=30)
    except requests.RequestException as exc:
        raise MetaError(f"Meta-র সাথে যোগাযোগ হয়নি: {exc}") from exc
    if resp.status_code != 200:
        message = ""
        try:
            message = resp.json().get("error", {}).get("message", "")
        except ValueError:
            pass
        raise MetaError(f"Meta টোকেন বা অ্যাকাউন্ট কাজ করছে না (HTTP {resp.status_code}). {message}".strip())
    return resp.json()


def test_token(token):
    data = _get("me", {"fields": "id,name", "access_token": token})
    return data.get("name") or data.get("id", "")


def test_account(ad_account, token):
    data = _get(ad_account, {"fields": "name,account_status", "access_token": token})
    return data.get("name") or ad_account


def fetch_insights(ad_account, token, start, end):
    """প্রতিদিনের আলাদা সারি (time_increment=1) ফেরত দেয়।"""
    rows = []
    url_path = f"{ad_account}/insights"
    params = {
        "fields": "spend,impressions,clicks,actions",
        "time_increment": 1,
        "time_range": json.dumps({"since": start.isoformat(), "until": end.isoformat()}),
        "access_token": token,
        "limit": 500,
    }
    while True:
        data = _get(url_path, params)
        rows.extend(data.get("data", []))
        next_url = data.get("paging", {}).get("next")
        if not next_url:
            break
        # পরের পাতার জন্য সম্পূর্ণ URL; access_token তার ভেতরেই আছে
        url_path, params = next_url.replace(BASE + "/", ""), {}
    return rows


def summarize(rows, start, end):
    by_date = {}
    for row in rows:
        purchases = 0
        for action in row.get("actions", []) or []:
            if action.get("action_type") == "purchase":
                purchases += int(float(action.get("value", 0)))
        by_date[row.get("date_start", "")] = {
            "spend": float(row.get("spend", 0) or 0),
            "impressions": int(row.get("impressions", 0) or 0),
            "clicks": int(row.get("clicks", 0) or 0),
            "purchases": purchases,
        }

    days = []
    totals = {"spend": 0.0, "impressions": 0, "clicks": 0, "purchases": 0}
    day = start
    while day <= end:
        d = by_date.get(day.isoformat(), {"spend": 0.0, "impressions": 0, "clicks": 0, "purchases": 0})
        for k in totals:
            totals[k] += d[k]
        days.append({"date": day.isoformat(), **{k: (round(v, 2) if isinstance(v, float) else v) for k, v in d.items()}})
        day += timedelta(days=1)

    ctr = round(totals["clicks"] / totals["impressions"] * 100, 2) if totals["impressions"] else 0.0
    return {
        "spend": round(totals["spend"], 2),
        "impressions": totals["impressions"],
        "clicks": totals["clicks"],
        "purchases": totals["purchases"],
        "ctr": ctr,
        "currency": "BDT",
        "days": days,
    }
