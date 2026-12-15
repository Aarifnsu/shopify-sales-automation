"""Meta Marketing API (Insights) থেকে শুধু পড়ার (read-only) অ্যাড ডাটা।"""
import requests

GRAPH_VERSION = "v21.0"
FIELDS = "spend,impressions,clicks,ctr,cpc,actions,action_values,purchase_roas"


class MetaError(Exception):
    pass


def fetch_insights(ad_account, token, date_preset="last_7d"):
    """অ্যাকাউন্ট লেভেলের সামারি ইনসাইট আনে। কোনো বদল বা বাজেট পরিবর্তন করে না।"""
    url = f"https://graph.facebook.com/{GRAPH_VERSION}/{ad_account}/insights"
    params = {"fields": FIELDS, "date_preset": date_preset, "access_token": token}
    try:
        resp = requests.get(url, params=params, timeout=30)
    except requests.RequestException as exc:
        raise MetaError(f"Meta-র সাথে যোগাযোগ হয়নি: {exc}") from exc
    if resp.status_code != 200:
        raise MetaError(f"Meta উত্তর দিয়েছে HTTP {resp.status_code}")
    rows = resp.json().get("data", [])
    return rows[0] if rows else {}
