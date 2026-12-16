"""ডেমো মোডের নকল ডাটা। কোনো API কল হয় না। একই স্টোর ও একই তারিখে সবসময় একই মান আসে।"""
import random
from datetime import timedelta


def _each_day(start, end):
    day = start
    while day <= end:
        yield day
        day += timedelta(days=1)


def sales(store_id, start, end):
    days = []
    total_orders = 0
    total_revenue = 0.0
    for day in _each_day(start, end):
        r = random.Random(f"{store_id}-sales-{day.isoformat()}")
        orders = r.randint(0, 14)
        revenue = round(orders * r.uniform(650, 1400), 2)
        total_orders += orders
        total_revenue += revenue
        days.append({"date": day.isoformat(), "orders": orders, "revenue": revenue})
    return {
        "orders": total_orders,
        "revenue": round(total_revenue, 2),
        "currency": "BDT",
        "days": days,
    }


def ads(store_id, start, end):
    days = []
    spend = impressions = clicks = purchases = 0
    for day in _each_day(start, end):
        r = random.Random(f"{store_id}-ads-{day.isoformat()}")
        d_spend = r.randint(200, 1500)
        d_impr = r.randint(3000, 20000)
        d_clicks = int(d_impr * r.uniform(0.008, 0.03))
        d_purch = r.randint(0, 4)
        spend += d_spend
        impressions += d_impr
        clicks += d_clicks
        purchases += d_purch
        days.append({
            "date": day.isoformat(), "spend": d_spend, "impressions": d_impr,
            "clicks": d_clicks, "purchases": d_purch,
        })
    ctr = round(clicks / impressions * 100, 2) if impressions else 0.0
    return {
        "spend": spend, "impressions": impressions, "clicks": clicks,
        "purchases": purchases, "ctr": ctr, "currency": "BDT", "days": days,
    }
