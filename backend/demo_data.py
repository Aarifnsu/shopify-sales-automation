"""ডেমো মোডের নকল ডাটা। কোনো API কল হয় না। প্রতি স্টোরের জন্য আলাদা, কিন্তু প্রতিবার একই।"""
import random


def sales(store_id):
    r = random.Random(f"{store_id}-sales")
    orders = r.randint(18, 64)
    revenue = round(orders * r.uniform(650, 1400), 2)
    return {"orders": orders, "revenue": revenue, "currency": "BDT"}


def ads(store_id):
    r = random.Random(f"{store_id}-ads")
    spend = r.randint(4000, 18000)
    impressions = r.randint(60000, 240000)
    clicks = int(impressions * r.uniform(0.008, 0.03))
    purchases = r.randint(5, 40)
    roas = round(r.uniform(0.8, 3.6), 2)
    return {
        "spend": str(spend),
        "impressions": str(impressions),
        "clicks": str(clicks),
        "ctr": f"{clicks / impressions * 100:.2f}",
        "actions": [{"action_type": "purchase", "value": str(purchases)}],
        "purchase_roas": [{"value": str(roas)}],
    }
