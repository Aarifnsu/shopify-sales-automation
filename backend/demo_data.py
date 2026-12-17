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


_PRODUCTS = ["প্রোডাক্ট ১", "প্রোডাক্ট ২", "প্রোডাক্ট ৩", "প্রোডাক্ট ৪", "প্রোডাক্ট ৫", "প্রোডাক্ট ৬"]
_CITIES = ["Dhaka", "Mirpur", "Uttara", "Dhanmondi", "Chattogram", "Sylhet", "Rajshahi", "Khulna"]
_SRC = [
    {"source": "facebook", "medium": "paid_social", "campaign": "120200000011111"},
    {"source": "facebook", "medium": "organic", "campaign": ""},
    {"source": "google", "medium": "cpc", "campaign": "g-1"},
    {"source": "tiktok", "medium": "", "campaign": ""},
    {"source": "", "medium": "", "campaign": ""},
]


def orders(store_id, start, end):
    """রিপোর্টের জন্য নকল Shopify অর্ডার। একই স্টোর ও তারিখে একই সেট আসে।"""
    out = []
    day = start
    while day <= end:
        r = random.Random(f"{store_id}-orders-{day.isoformat()}")
        n = r.randint(1, 14)
        for i in range(n):
            total = r.randint(2, 4)
            lines = []
            amount = 0.0
            for _ in range(total):
                price = r.randint(300, 900)
                qty = r.randint(1, 2)
                amount += price * qty
                lines.append({"node": {
                    "title": r.choice(_PRODUCTS), "quantity": qty,
                    "originalTotalSet": {"shopMoney": {"amount": str(price * qty)}},
                }})
            shipping = 60
            cancelled = r.random() < 0.08
            src = r.choice(_SRC)
            phone = f"01{r.choice([3,5,6,7,8,9])}{r.randint(10000000, 99999999)}"
            out.append({
                "name": f"#{store_id[:2]}{day.strftime('%m%d')}{i:03d}",
                "createdAt": f"{day.isoformat()}T{r.randint(0,23):02d}:{r.randint(0,59):02d}:00+06:00",
                "cancelledAt": f"{day.isoformat()}T23:00:00+06:00" if cancelled else None,
                "displayFulfillmentStatus": r.choice(["FULFILLED", "IN_TRANSIT", "UNFULFILLED"]),
                "displayFinancialStatus": r.choice(["PAID", "PENDING", "PENDING"]),
                "totalPriceSet": {"shopMoney": {"amount": str(amount + shipping), "currencyCode": "BDT"}},
                "subtotalPriceSet": {"shopMoney": {"amount": str(amount)}},
                "customAttributes": [],
                "customer": {"displayName": f"কাস্টমার {r.randint(1, 40)}", "email": "", "numberOfOrders": r.randint(1, 4)},
                "shippingAddress": {"phone": phone, "city": r.choice(_CITIES), "province": "", "address1": ""},
                "customerJourneySummary": {"firstVisit": None, "lastVisit": {"utmParameters": src}},
                "sourceName": "web",
                "lineItems": {"edges": lines},
            })
        day += timedelta(days=1)
    return out
