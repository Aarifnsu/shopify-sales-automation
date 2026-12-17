"""Shopify Admin GraphQL থেকে শুধু পড়ার (read-only) ডাটা।"""
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import requests

API_VERSION = "2025-01"
DHAKA = ZoneInfo("Asia/Dhaka")

ORDERS_QUERY = """
query Orders($query: String!) {
  orders(first: 250, query: $query, sortKey: CREATED_AT, reverse: true) {
    edges { node {
      id name createdAt cancelledAt sourceName
      displayFulfillmentStatus displayFinancialStatus
      totalPriceSet { shopMoney { amount currencyCode } }
      subtotalPriceSet { shopMoney { amount } }
      customAttributes { key value }
      customer { displayName email numberOfOrders defaultAddress { city province } }
      shippingAddress { phone city province address1 }
      customerJourneySummary {
        firstVisit { utmParameters { source medium campaign } }
        lastVisit { utmParameters { source medium campaign } }
      }
      lineItems(first: 20) { edges { node { title quantity originalTotalSet { shopMoney { amount } } } } }
    } }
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


def fetch_orders(domain, token, start, end):
    """start ও end (date) দুটোই অন্তর্ভুক্ত। Shopify-র end তারিখ পরের দিনের আগে পর্যন্ত ধরা হয়।"""
    query = f"created_at:>={start.isoformat()} created_at:<{(end + timedelta(days=1)).isoformat()}"
    data = _gql(domain, token, ORDERS_QUERY, {"query": query})
    return [edge["node"] for edge in data["orders"]["edges"]]


def summarize(orders, start, end):  # noqa: D401
    """ঢাকার সময় অনুযায়ী প্রতিদিনের হিসাব; অর্ডার না থাকলেও দিনটি শূন্য দিয়ে দেখানো হয়।"""
    by_date = {}
    currency = None
    for order in orders:
        money = order["totalPriceSet"]["shopMoney"]
        currency = currency or money["currencyCode"]
        created = datetime.fromisoformat(order["createdAt"].replace("Z", "+00:00")).astimezone(DHAKA)
        key = created.date().isoformat()
        row = by_date.setdefault(key, {"orders": 0, "revenue": 0.0})
        row["orders"] += 1
        row["revenue"] += float(money["amount"])

    days = []
    total_orders = 0
    total_revenue = 0.0
    day = start
    while day <= end:
        row = by_date.get(day.isoformat(), {"orders": 0, "revenue": 0.0})
        total_orders += row["orders"]
        total_revenue += row["revenue"]
        days.append({"date": day.isoformat(), "orders": row["orders"], "revenue": round(row["revenue"], 2)})
        day += timedelta(days=1)

    return {
        "orders": total_orders,
        "revenue": round(total_revenue, 2),
        "currency": currency or "BDT",
        "days": days,
    }
