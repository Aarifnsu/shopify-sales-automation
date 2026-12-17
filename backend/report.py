"""সেলস রিপোর্টের ডেটা (n8n রিপোর্টের সেকশন অনুযায়ী)।

ইনপুট: Shopify অর্ডারের তালিকা (লাইভ বা ডেমো) — একই আকার।
আউটপুট: ফ্রন্টএন্ড (js/report.js) যে কাঠামো চায়, ঠিক সেই JSON।
AI বিশ্লেষণ এখানে নেই; সেটা আলাদাভাবে যুক্ত হবে, তাই এখন ai = None।
"""
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import analysis

DHAKA = ZoneInfo("Asia/Dhaka")
DHAKA_WORDS = ("dhaka", "ঢাকা")


def _money(order, key="totalPriceSet"):
    return float(((order.get(key) or {}).get("shopMoney") or {}).get("amount") or 0)


def _day(order):
    created = datetime.fromisoformat(order["createdAt"].replace("Z", "+00:00"))
    return created.astimezone(DHAKA).date().isoformat()


def _pct(part, whole):
    return round(part / whole * 100, 1) if whole else 0.0


def _city(order):
    return ((order.get("shippingAddress") or {}).get("city") or "").strip()


def _is_dhaka(city):
    c = city.lower()
    return any(w in c for w in DHAKA_WORDS)


def _phone(order):
    return analysis.norm_phone(
        analysis.attr(order, ["ফোন নাম্বার", "ফোন নম্বর", "phone", "Phone", "mobile"])
        or (order.get("shippingAddress") or {}).get("phone")
    )


def _group(orders_list):
    """একটি অর্ডার-সেট থেকে মূল সংখ্যা (চালু ও ক্যান্সেল আলাদা)।"""
    live = [o for o in orders_list if not o.get("cancelledAt")]
    cancelled = len(orders_list) - len(live)
    sales = sum(_money(o) for o in live)
    subtotal = sum(_money(o, "subtotalPriceSet") for o in live)
    return {"live": live, "cancelled": cancelled, "total": len(orders_list), "sales": sales, "subtotal": subtotal}


def _sources(orders_list, total):
    """উৎস অনুযায়ী (ক্যান্সেল সহ সব অর্ডার, রিপোর্টের মতো)। ক্যাম্পেইনও একই পাসে।"""
    agg = defaultdict(lambda: {"orders": 0, "revenue": 0.0, "cancelled": 0})
    camp = defaultdict(lambda: {"orders": 0, "revenue": 0.0, "cancelled": 0})
    for o in orders_list:
        ch, campaign = analysis.classify_source(o)
        a = agg[ch]
        a["orders"] += 1
        a["revenue"] += 0 if o.get("cancelledAt") else _money(o)
        a["cancelled"] += 1 if o.get("cancelledAt") else 0
        if ch == "fb_ads" and campaign:
            c = camp[campaign]
            c["orders"] += 1
            c["revenue"] += 0 if o.get("cancelledAt") else _money(o)
            c["cancelled"] += 1 if o.get("cancelledAt") else 0
    sources = []
    for key, a in sorted(agg.items(), key=lambda kv: -kv[1]["orders"]):
        sources.append({
            "key": key,
            "name": analysis.SOURCE_LABEL.get(key, key),
            "orders": a["orders"],
            "share": _pct(a["orders"], total),
            "revenue": round(a["revenue"]),
            "cancelRate": _pct(a["cancelled"], a["orders"]),
        })
    campaigns = [
        {"id": cid, "orders": c["orders"], "revenue": round(c["revenue"]), "cancelRate": _pct(c["cancelled"], c["orders"])}
        for cid, c in sorted(camp.items(), key=lambda kv: -kv[1]["orders"])[:8]
    ]
    return sources, campaigns


def _location(live, all_orders):
    """শহর অনুযায়ী। এলাকার বিস্তারিত অভিধান (ঢাকার ২৮ এলাকা, ৬৪ জেলা) এখনো যুক্ত হয়নি।"""
    total = len(all_orders)
    dhaka_c, out_c = Counter(), Counter()
    cancel_by_city = Counter()
    for o in all_orders:
        city = _city(o)
        if not city:
            continue
        if _is_dhaka(city):
            dhaka_c[city] += 1
            cancel_by_city[city] += 1 if o.get("cancelledAt") else 0
        else:
            out_c[city] += 1
            cancel_by_city[city] += 1 if o.get("cancelledAt") else 0
    unknown = sum(1 for o in all_orders if not _city(o))
    dhaka_total = sum(dhaka_c.values())
    dhaka_areas = [
        {"name": c, "orders": n, "share": _pct(n, total), "cancelRate": _pct(cancel_by_city[c], n), "tag": ""}
        for c, n in dhaka_c.most_common(10)
    ]
    outside = [
        {"name": c, "orders": n, "share": _pct(n, total), "cancelRate": _pct(cancel_by_city[c], n)}
        for c, n in out_c.most_common(10)
    ]
    return {
        "dhakaShare": _pct(dhaka_total, total),
        "unknownShare": _pct(unknown, total),
        "dhakaAreas": dhaka_areas,
        "outside": outside,
    }


def _cod(live, cancelled):
    paid = sum(1 for o in live if o.get("displayFinancialStatus") == "PAID")
    pending_pay = sum(1 for o in live if o.get("displayFinancialStatus") in ("PENDING", "AUTHORIZED"))
    delivered = sum(1 for o in live if o.get("displayFulfillmentStatus") == "FULFILLED")
    in_transit = sum(1 for o in live if o.get("displayFulfillmentStatus") == "IN_TRANSIT")
    return {
        "collected": paid,
        "pending": pending_pay,
        "collectionRate": _pct(paid, paid + pending_pay),
        "cancelled": cancelled,
        "delivered": delivered,
        "inTransit": in_transit,
        "pendingDelivery": max(0, len(live) - delivered - in_transit),
    }


def _products(live):
    sales, qty = Counter(), Counter()
    for o in live:
        for li in (o.get("lineItems") or {}).get("edges", []):
            node = li.get("node") or {}
            name = node.get("title") or "অজানা"
            sales[name] += _money(node, "originalTotalSet")
            qty[name] += int(node.get("quantity") or 1)
    return [
        {"name": n, "sales": round(s), "orders": qty[n]}
        for n, s in sales.most_common(10)
    ]


def _vip(live):
    by = {}
    for o in live:
        key = _phone(o) or (o.get("customer") or {}).get("email") or (o.get("customer") or {}).get("displayName")
        if not key:
            continue
        c = by.setdefault(key, {"name": (o.get("customer") or {}).get("displayName") or "কাস্টমার",
                                "phone": _phone(o), "area": _city(o), "orders": 0, "spent": 0.0, "last": ""})
        c["orders"] += 1
        c["spent"] += _money(o)
        day = _day(o)
        if day > c["last"]:
            c["last"] = day
    vips = [c for c in by.values() if c["orders"] > 1 or c["spent"] > 2000]
    vips.sort(key=lambda c: -c["spent"])
    for c in vips:
        c["spent"] = round(c["spent"])
    return vips[:10]


def _daily(live, start, end):
    by = defaultdict(lambda: {"sales": 0.0, "orders": 0})
    for o in live:
        d = _day(o)
        by[d]["sales"] += _money(o)
        by[d]["orders"] += 1
    out = []
    day = start
    while day <= end:
        k = day.isoformat()
        out.append({"date": k, "sales": round(by[k]["sales"]), "orders": by[k]["orders"]})
        day += timedelta(days=1)
    return out


def build(store_name, orders, prev_orders, period_key, period_label, start, end, prev_start, prev_end, demo):
    cur = _group(orders)
    prev = _group(prev_orders)
    live = cur["live"]
    total = cur["total"]
    metrics = analysis.build(orders)["metrics"]
    sources, campaigns = _sources(orders, total)
    cod = _cod(live, cur["cancelled"])

    cur_sales, prev_sales = cur["sales"], prev["sales"]
    cur_orders, prev_orders_n = len(live), len(prev["live"])
    cur_cancel = _pct(cur["cancelled"], total)
    prev_cancel = _pct(prev["cancelled"], prev["total"])

    def change(a, b):
        return round((a - b) / b * 100, 1) if b else 0.0

    comparison = None
    if prev["total"]:
        comparison = {
            "prevLabel": prev_start.isoformat() if prev_start == prev_end else f"{prev_start.isoformat()} → {prev_end.isoformat()}",
            "rows": [
                {"label": "সেলস", "kind": "money", "current": round(cur_sales), "previous": round(prev_sales),
                 "change": change(cur_sales, prev_sales), "pct": True},
                {"label": "অর্ডার (চালু)", "kind": "count", "current": cur_orders, "previous": prev_orders_n,
                 "change": change(cur_orders, prev_orders_n), "pct": True},
                {"label": "ক্যান্সেল রেট", "kind": "pct", "current": cur_cancel, "previous": prev_cancel,
                 "change": round(cur_cancel - prev_cancel, 1), "pp": True, "lowerIsBetter": True},
            ],
        }

    range_label = start.isoformat() if start == end else f"{start.isoformat()} → {end.isoformat()}"
    return {
        "store": store_name,
        "demo": demo,
        "periodKey": period_key,
        "periodLabel": period_label,
        "rangeLabel": range_label,
        "generatedAt": datetime.now(DHAKA).strftime("%d/%m/%Y, %I:%M %p"),
        "summary": {
            "totalSales": round(cur_sales),
            "netSales": round(cur["subtotal"]),
            "orders": cur_orders,
            "aov": round(cur_sales / cur_orders) if cur_orders else 0,
        },
        "adShare": metrics["ads_share"],
        "sources": sources,
        "campaigns": campaigns,
        "location": _location(live, orders),
        "cod": cod,
        "repeatRate": metrics["repeat_rate"],
        "cancelRatio": cur_cancel,
        "topProducts": _products(live),
        "vip": _vip(live),
        "comparison": comparison,
        "daily": _daily(live, start, end),
        "ai": None,
    }
