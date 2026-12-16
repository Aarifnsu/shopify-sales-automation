"""N8N রিপোর্ট ওয়ার্কফ্লোর হিসাবের লজিক (Process Shopify Data) থেকে নেওয়া।

এখানে আছে: ক্যান্সেল রেট, রিপিট কাস্টমার, COD স্ট্যাটাস, সেলস-উৎস (UTM ভিত্তিক),
শহর ও প্রোডাক্ট ব্রেকডাউন, এবং নিয়মভিত্তিক পরামর্শ।
এখনো নেই: এলাকার বিস্তারিত অভিধান (ঢাকার ২৮ এলাকা, ৬৪ জেলা), VIP তালিকা, AI বিশ্লেষণ, ইমেইল।
"""
import re
from collections import Counter

BN_DIGITS = "০১২৩৪৫৬৭৮৯"
BN_TO_EN = {ord(ch): str(i) for i, ch in enumerate(BN_DIGITS)}

SOURCE_LABEL = {
    "fb_ads": "Facebook / Instagram অ্যাড",
    "fb_org": "Facebook / Instagram (অর্গানিক)",
    "google_ads": "Google অ্যাড",
    "google": "Google সার্চ",
    "tiktok": "TikTok",
    "youtube": "YouTube",
    "direct": "সরাসরি ওয়েবসাইটে",
    "manual": "ম্যানুয়াল (মেসেঞ্জার / ফোন)",
    "codform_unknown": "COD ফর্ম (উৎস অজানা)",
    "other": "অন্যান্য",
    "unknown": "অজানা",
}
PAID_RE = re.compile(r"paid|cpc|ppc|ads?$|cpm|sponsored|boost")
FB_RE = re.compile(r"facebook|^fb|instagram|^ig|meta|messenger")


def norm_phone(value):
    digits = re.sub(r"\D", "", str(value or "").translate(BN_TO_EN))
    m = re.search(r"1[3-9]\d{8}$", digits)
    if m:
        return "0" + m.group(0)
    return digits if len(digits) >= 10 else ""


def attr(order, keys):
    wanted = {k.lower() for k in keys}
    for a in order.get("customAttributes") or []:
        if str(a.get("key", "")).strip().lower() in wanted and a.get("value"):
            return str(a["value"])
    return ""


def _classify_touch(source, medium, campaign):
    s = (source or "").lower()
    m = (medium or "").lower()
    c = campaign or ""
    if FB_RE.search(s):
        ch = "fb_ads" if PAID_RE.search(m) or re.fullmatch(r"\d{6,}", c) else "fb_org"
        return ch, c
    if "google" in s:
        return ("google_ads" if PAID_RE.search(m) else "google"), c
    if "tiktok" in s:
        return "tiktok", c
    if "youtube" in s:
        return "youtube", c
    return "other", c


def classify_source(order):
    """রিপোর্টের মতোই: আগে অর্ডারের UTM অ্যাট্রিবিউট, তারপর প্রথম/শেষ ভিজিটের UTM, তারপর sourceName।"""
    cj = order.get("customerJourneySummary") or {}
    touches = [
        (attr(order, ["UTM source", "utm_source"]), attr(order, ["UTM medium", "utm_medium"]),
         attr(order, ["UTM campaign", "utm_campaign"])),
    ]
    for visit in (cj.get("lastVisit"), cj.get("firstVisit")):
        utm = (visit or {}).get("utmParameters") or {}
        touches.append((utm.get("source"), utm.get("medium"), utm.get("campaign")))
    for src, med, camp in touches:
        if src:
            return _classify_touch(src, med, camp)
    sn = str(order.get("sourceName") or "")
    if sn in ("shopify_draft_order", "pos"):
        return "manual", ""
    if sn == "5690175":
        return "codform_unknown", ""
    return "unknown", ""


def _amount(order):
    return float(((order.get("totalPriceSet") or {}).get("shopMoney") or {}).get("amount") or 0)


def build(orders):
    """সব হিসাব একসাথে। orders = Shopify GraphQL নোডের তালিকা।"""
    total = len(orders)
    live = [o for o in orders if not o.get("cancelledAt")]
    cancelled = total - len(live)
    sales = sum(_amount(o) for o in live)
    aov = round(sales / len(live)) if live else 0
    cancel_rate = round(cancelled / total * 100, 1) if total else 0.0

    # COD স্ট্যাটাস (ক্যান্সেল বাদে)
    fulfil = Counter(o.get("displayFulfillmentStatus") or "UNFULFILLED" for o in live)
    delivered = fulfil.get("FULFILLED", 0)
    in_transit = fulfil.get("IN_TRANSIT", 0)
    pending = len(live) - delivered - in_transit

    # রিপিট কাস্টমার: ফোন > ইমেইল > নাম
    customers = {}
    for o in orders:
        cust = o.get("customer") or {}
        addr = o.get("shippingAddress") or {}
        phone = norm_phone(attr(o, ["ফোন নাম্বার", "ফোন নম্বর", "phone", "Phone", "mobile"]) or addr.get("phone"))
        key = phone or cust.get("email") or cust.get("displayName")
        if not key:
            continue
        c = customers.setdefault(key, {"orders": 0, "max_count": 0})
        c["orders"] += 1
        c["max_count"] = max(c["max_count"], int(cust.get("numberOfOrders") or 1))
    repeat = sum(1 for c in customers.values() if c["max_count"] >= 2)
    repeat_rate = round(repeat / len(customers) * 100, 1) if customers else 0.0

    # সেলস উৎস (ক্যান্সেল সহ সব অর্ডার, রিপোর্টের মতো)
    src_counts = Counter()
    src_untagged = 0
    for o in orders:
        ch, _ = classify_source(o)
        src_counts[ch] += 1
        if ch in ("unknown", "other", "codform_unknown"):
            src_untagged += 1
    sources = [
        {"name": SOURCE_LABEL.get(k, k), "orders": n, "share": round(n / total * 100, 1) if total else 0}
        for k, n in src_counts.most_common()
    ]
    ads_share = round((src_counts.get("fb_ads", 0) + src_counts.get("google_ads", 0)) / total * 100, 1) if total else 0.0
    untagged_share = round(src_untagged / total * 100, 1) if total else 0.0

    # শহর ও প্রোডাক্ট (চালু অর্ডার)
    city_counts = Counter()
    for o in live:
        city = ((o.get("shippingAddress") or {}).get("city") or "").strip()
        if city:
            city_counts[city] += 1
    cities = city_counts.most_common(5)

    prod_counts = Counter()
    for o in live:
        for li in (o.get("lineItems") or {}).get("edges", []):
            node = li.get("node") or {}
            prod_counts[node.get("title") or "Unknown"] += int(node.get("quantity") or 1)
    products = prod_counts.most_common(5)

    metrics = {
        "orders": total, "live_orders": len(live), "cancelled": cancelled,
        "sales": round(sales), "aov": aov, "cancel_rate": cancel_rate,
        "delivered": delivered, "in_transit": in_transit, "pending": pending,
        "repeat_rate": repeat_rate, "ads_share": ads_share, "untagged_share": untagged_share,
    }
    return {"metrics": metrics, "sources": sources, "cities": cities, "products": products,
            "items": _sales_items(metrics, sources, cities, products)}


def _sales_items(m, sources, cities, products):
    items = [
        {"title": "মোট অর্ডার", "text": f"{m['orders']} টি (চালু {m['live_orders']}, ক্যান্সেল {m['cancelled']})"},
        {"title": "মোট সেলস", "text": f"{m['sales']:,} BDT, গড় অর্ডার ভ্যালু {m['aov']:,} BDT"},
        {"title": "ক্যান্সেল রেট", "text": f"{m['cancel_rate']}%"},
        {"title": "রিপিট কাস্টমার", "text": f"{m['repeat_rate']}%"},
        {"title": "ডেলিভারি স্ট্যাটাস", "text": f"ডেলিভারড {m['delivered']}, ট্রানজিটে {m['in_transit']}, পেন্ডিং {m['pending']}"},
        {"title": "অ্যাড থেকে অর্ডার", "text": f"{m['ads_share']}%"},
    ]
    if sources:
        top = sources[0]
        items.append({"title": "সবচেয়ে বড় উৎস", "text": f"{top['name']} ({top['orders']} অর্ডার, {top['share']}%)"})
    if cities:
        items.append({"title": "শীর্ষ শহর", "text": ", ".join(f"{c} ({n})" for c, n in cities)})
    if products:
        items.append({"title": "শীর্ষ প্রোডাক্ট", "text": ", ".join(f"{p} ({n})" for p, n in products[:3])})

    # নিয়মভিত্তিক পরামর্শ
    if m["cancel_rate"] >= 20:
        items.append({"title": "⚠ সমস্যা: ক্যান্সেল বেশি", "text": f"ক্যান্সেল রেট {m['cancel_rate']}%। কারণ খুঁজতে ক্যান্সেল হওয়া অর্ডারের উৎস ও শহর দেখুন।"})
    if m["untagged_share"] >= 40:
        items.append({"title": "⚠ সমস্যা: অর্ডার ট্র্যাকিং দুর্বল", "text": f"{m['untagged_share']}% অর্ডারের কোনো UTM বা উৎস নেই। Releasit-এ UTM/fbp/fbc চেকবক্স সব স্টোরে চালু আছে কিনা দেখুন।"})
    if m["live_orders"] and m["pending"] / m["live_orders"] >= 0.4:
        items.append({"title": "⚠ সমস্যা: পেন্ডিং বেশি", "text": f"চালু অর্ডারের {round(m['pending'] / m['live_orders'] * 100)}% এখনো পেন্ডিং। ফুলফিলমেন্ট আপডেট হচ্ছে কিনা দেখুন।"})
    if m["ads_share"] >= 80:
        items.append({"title": "ঝুঁকি: অ্যাডের ওপর নির্ভরতা", "text": f"{m['ads_share']}% অর্ডার অ্যাড থেকে। অর্গানিক উৎস বাড়ানোর পরিকল্পনা দরকার।"})
    if m["repeat_rate"] < 10 and m["live_orders"] >= 10:
        items.append({"title": "গ্যাপ: রিপিট কাস্টমার কম", "text": f"রিপিট কাস্টমার {m['repeat_rate']}%। প্রথম অর্ডারের পর ফলো-আপের সুযোগ আছে।"})
    return items


def ads_items(data):
    """Meta-র দৈনিক ডাটা থেকে অ্যাড বিশ্লেষণ। data = meta summarize() বা ডেমো ডাটা।"""
    spend = data.get("spend", 0)
    purchases = data.get("purchases", 0)
    clicks = data.get("clicks", 0)
    ctr = data.get("ctr", 0)
    items = [
        {"title": "মোট খরচ", "text": f"{spend:,.0f} {data.get('currency', 'BDT')}"},
        {"title": "ক্লিক ও CTR", "text": f"{clicks:,} টি ক্লিক, CTR {ctr}%"},
        {"title": "ক্রয় (purchase)", "text": f"{purchases} টি"},
    ]
    if purchases:
        items.append({"title": "প্রতি ক্রয়ের খরচ", "text": f"{spend / purchases:,.0f} {data.get('currency', 'BDT')}"})
    days = data.get("days", [])
    zero = [d for d in days if d.get("spend", 0) > 0 and d.get("purchases", 0) == 0]
    if zero:
        worst = max(zero, key=lambda d: d["spend"])
        items.append({"title": "⚠ খরচ হয়েছে, ক্রয় নেই",
                      "text": f"{len(zero)} দিন। সবচেয়ে বেশি খরচ {worst['date']} ({worst['spend']:,.0f})।"})
    if ctr and ctr < 1:
        items.append({"title": "⚠ সমস্যা: CTR কম", "text": f"CTR {ctr}% (১%-এর নিচে)। বিজ্ঞাপনের ছবি বা টেক্সট বদলে দেখুন।"})
    return items
