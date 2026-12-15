"""Shopify Admin GraphQL থেকে শুধু পড়ার (read-only) ডাটা।"""
import requests

API_VERSION = "2025-01"

ORDERS_QUERY = """
query Orders($query: String!) {
  orders(first: 100, query: $query, sortKey: CREATED_AT, reverse: true) {
    edges { node { id name createdAt totalPriceSet { shopMoney { amount currencyCode } } } }
  }
}
"""

SHOP_QUERY = "query { shop { name myshopifyDomain } }"


class ShopifyError(Exception):
    pass


def _gql(domain, token, query, variables=None):
    url = f"https://{domain}/admin/api/{API_VERSION}/graphql.json"
    headers = {"X-Shopify-Access-Token": token, "Content-Type": "application/json"}
    try:
        resp = requests.post(url, json={"query": query, "variables": variables or {}},
                             headers=headers, timeout=30)
    except requests.RequestException as exc:
        raise ShopifyError(f"Shopify-এর সাথে যোগাযোগ হয়নি: {exc}") from exc
    if resp.status_code in (401, 403):
        raise ShopifyError("টোকেন কাজ করছে না বা মেয়াদ শেষ (Shopify অনুমতি দেয়নি)")
    if resp.status_code == 404:
        raise ShopifyError("ডোমেইন পাওয়া যায়নি, ডোমেইন ঠিক আছে কিনা দেখুন")
    if resp.status_code != 200:
        raise ShopifyError(f"Shopify উত্তর দিয়েছে HTTP {resp.status_code}")
    body = resp.json()
    if body.get("errors"):
        raise ShopifyError("Shopify ত্রুটি দিয়েছে: " + str(body["errors"][0].get("message", "")))
    return body["data"]


def test_connection(domain, token):
    """হালকা পড়ার অনুরোধ; দোকানের নাম ফেরত দেয়।"""
    data = _gql(domain, token, SHOP_QUERY)
    return data["shop"]["name"]


def fetch_orders(domain, token, since_iso):
    data = _gql(domain, token, ORDERS_QUERY, {"query": f"created_at:>={since_iso}"})
    return [edge["node"] for edge in data["orders"]["edges"]]


def summarize(orders):
    total = 0.0
    currency = None
    for order in orders:
        money = order["totalPriceSet"]["shopMoney"]
        total += float(money["amount"])
        currency = currency or money["currencyCode"]
    return {"orders": len(orders), "revenue": round(total, 2), "currency": currency or "BDT"}
