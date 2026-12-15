"""Meta Marketing API থেকে শুধু পড়ার (read-only) অ্যাড ডাটা। কোনো বদল বা বাজেট পরিবর্তন হয় না।"""
import requests

GRAPH_VERSION = "v21.0"
INSIGHT_FIELDS = "spend,impressions,clicks,ctr,cpc,actions,action_values,purchase_roas"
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


def fetch_insights(ad_account, token, date_preset="last_7d"):
    data = _get(f"{ad_account}/insights", {
        "fields": INSIGHT_FIELDS,
        "date_preset": date_preset,
        "access_token": token,
    })
    rows = data.get("data", [])
    return rows[0] if rows else {}
