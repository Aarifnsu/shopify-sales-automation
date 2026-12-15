"""Shopify Admin GraphQL থেকে শুধু পড়ার (read-only) সেলস ডাটা।"""
import requests

API_VERSION = "2025-01"

ORDERS_QUERY = """
query Orders($query: String!) {
  orders(first: 100, query: $query, sortKey: CREATED_AT, reverse: true) {
    edges {
      node {
        id
        name
        createdAt
        totalPriceSet { shopMoney { amount currencyCode } }
      }
    }
  }
}
"""


class ShopifyError(Exception):
    pass


def fetch_orders(domain, token, since_iso):
    """since_iso (যেমন 2026-12-01) এর পর থেকে অর্ডার আনে।"""
    url = f"https://{domain}/admin/api/{API_VERSION}/graphql.json"
    headers = {"X-Shopify-Access-Token": token, "Content-Type": "application/json"}
    payload = {"query": ORDERS_QUERY, "variables": {"query": f"created_at:>={since_iso}"}}
    try:
        resp = requests.post(url, json=payload, headers=headers, timeout=30)
    except requests.RequestException as exc:
        raise ShopifyError(f"Shopify-এর সাথে যোগাযোগ হয়নি: {exc}") from exc
    if resp.status_code != 200:
        raise ShopifyError(f"Shopify উত্তর দিয়েছে HTTP {resp.status_code}")
    body = resp.json()
    if body.get("errors"):
        raise ShopifyError("Shopify ত্রুটি দিয়েছে")
    edges = body["data"]["orders"]["edges"]
    return [edge["node"] for edge in edges]


def summarize(orders):
    total = 0.0
    currency = None
    for order in orders:
        money = order["totalPriceSet"]["shopMoney"]
        total += float(money["amount"])
        currency = currency or money["currencyCode"]
    return {"orders": len(orders), "revenue": round(total, 2), "currency": currency}
