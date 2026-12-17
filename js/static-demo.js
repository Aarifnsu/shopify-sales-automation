// পাবলিক (GitHub Pages) সংস্করণের জন্য ডেমো ডেটা।
// Python সার্ভার ছাড়া /api/... কলগুলো এখানে বানানো নকল ডেটা দিয়ে উত্তর পায়।
// লোকাল Flask সার্ভারে (127.0.0.1) এই ফাইল কিছু করে না, আসল API ব্যবহার হয়।
(function () {
  "use strict";

  const host = location.hostname;
  const isPublic = /github\.io$/.test(host) || new URLSearchParams(location.search).has("static");
  if (!isPublic) return;

  const realFetch = window.fetch.bind(window);

  const STORES = [
    { id: "style-maniacs", name: "Style Maniacs" },
    { id: "beauty-thai", name: "Beauty with Thai" },
    { id: "maniacs-man", name: "Maniacs Man" },
  ];
  const PERIOD_LABELS = { daily: "গতকাল", weekly: "গত ৭ দিন", monthly: "গত মাস", custom: "কাস্টম সময়কাল" };

  // একই বীজে (seed) একই সংখ্যা আসে, তাই প্রতিবার একই ডেমো দেখায়
  function rng(seed) {
    let h = 2166136261;
    for (const ch of seed) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    return function () {
      h ^= h << 13; h ^= h >>> 17; h ^= h << 5;
      return ((h >>> 0) % 1000000) / 1000000;
    };
  }
  const between = (r, a, b) => a + Math.floor(r() * (b - a + 1));

  const todayDhaka = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" });
  function addDays(iso, n) {
    const d = new Date(iso + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
  }
  function eachDay(start, end) {
    const out = [];
    for (let d = start; d <= end; d = addDays(d, 1)) out.push(d);
    return out;
  }

  // n8n স্পেস অনুযায়ী: Daily = গতকাল, Weekly = আগের ৭ দিন, Monthly = আগের পুরো মাস
  function resolveRange(q) {
    const period = q.get("period") || "daily";
    const today = todayDhaka();
    const yesterday = addDays(today, -1);
    let start = yesterday, end = yesterday;
    if (period === "weekly") start = addDays(yesterday, -6);
    else if (period === "monthly") {
      const first = today.slice(0, 8) + "01";
      end = addDays(first, -1);
      start = end.slice(0, 8) + "01";
    } else if (period === "custom") {
      start = q.get("from") || ""; end = q.get("to") || "";
      if (!start || !end) return { error: "কাস্টম তারিখ ঠিকমতো দিন (শুরু ও শেষ)" };
      if (start > end) return { error: "শুরুর তারিখ শেষের তারিখের আগে হতে হবে" };
    }
    const n = eachDay(start, end).length;
    const prevEnd = addDays(start, -1);
    const prevStart = addDays(prevEnd, -(n - 1));
    return {
      period: PERIOD_LABELS[period] || PERIOD_LABELS.daily, periodKey: period,
      start, end, prevStart, prevEnd,
    };
  }

  // ---- রিপোর্ট (n8n-এর সব সেকশন) ----
  function sumDays(id, start, end, tag) {
    const days = eachDay(start, end).map((d) => {
      const r = rng(id + "-" + tag + "-" + d);
      const orders = between(r, 1, 14);
      const sales = Math.round(orders * (650 + r() * 750));
      return { date: d, orders, sales };
    });
    return {
      days,
      orders: days.reduce((a, x) => a + x.orders, 0),
      sales: days.reduce((a, x) => a + x.sales, 0),
    };
  }

  function buildReport(id, storeName, r) {
    const cur = sumDays(id, r.start, r.end, "cur");
    const prev = sumDays(id, r.prevStart, r.prevEnd, "cur");
    const R = rng(id + "-rep-" + r.start + "-" + r.end);
    const shipping = cur.orders * 60;
    const totalSales = cur.sales + shipping;
    const aov = cur.orders ? Math.round(cur.sales / cur.orders) : 0;
    const cancelled = Math.floor(cur.orders * (0.05 + R() * 0.12));
    const cancelRatio = cur.orders + cancelled ? +((cancelled / (cur.orders + cancelled)) * 100).toFixed(1) : 0;
    const repeatRate = +(18 + R() * 20).toFixed(1);

    // সেলস উৎস (UTM-ভিত্তিক)
    const srcNames = ["Facebook অ্যাড", "Facebook অর্গানিক", "Google", "TikTok", "সরাসরি", "ম্যানুয়াল / COD ফর্ম (অজানা)"];
    const weights = srcNames.map(() => 0.5 + R());
    const wsum = weights.reduce((a, b) => a + b, 0);
    let assigned = 0;
    const sources = srcNames.map((name, i) => {
      const last = i === srcNames.length - 1;
      const o = last ? cur.orders - assigned : Math.min(Math.round((weights[i] / wsum) * cur.orders), cur.orders - assigned);
      assigned += o;
      return {
        name, orders: o, share: cur.orders ? +((o / cur.orders) * 100).toFixed(1) : 0,
        revenue: o * aov, cancelRate: +(R() * 14).toFixed(1),
      };
    });
    const adShare = +(sources[0].share + sources[2].share + sources[3].share).toFixed(1);
    const campaigns = [0, 1, 2, 3].map((i) => {
      const o = Math.max(0, Math.round(cur.orders * (0.12 + R() * 0.1)));
      return { id: "120" + String(200000000000 + Math.floor(R() * 99999999)) + "-" + i, orders: o, revenue: o * aov, cancelRate: +(R() * 25).toFixed(1) };
    });

    // লোকেশন
    const dhakaShare = +(55 + R() * 20).toFixed(1);
    const areaNames = ["মিরপুর", "ধানমন্ডি", "উত্তরা", "মোহাম্মদপুর", "বনানী", "গুলশান", "মতিঝিল", "বাড্ডা"];
    const dhakaOrdersTotal = Math.round(cur.orders * dhakaShare / 100);
    const aw = areaNames.map(() => 0.3 + R());
    const aws = aw.reduce((a, b) => a + b, 0);
    const dhakaAreas = areaNames.map((name, i) => {
      const o = Math.round((aw[i] / aws) * dhakaOrdersTotal);
      return {
        name, orders: o, share: cur.orders ? +((o / cur.orders) * 100).toFixed(1) : 0,
        cancelRate: +(R() * 18).toFixed(1), tag: i < 2 ? "HOT" : i < 4 ? "WARM" : "",
      };
    });
    const outNames = ["চট্টগ্রাম", "সিলেট", "রাজশাহী", "খুলনা", "বরিশাল"];
    const outOrdersTotal = cur.orders - dhakaOrdersTotal;
    const ow = outNames.map(() => 0.3 + R());
    const ows = ow.reduce((a, b) => a + b, 0);
    const outside = outNames.map((name, i) => {
      const o = Math.round((ow[i] / ows) * outOrdersTotal);
      return { name, orders: o, share: cur.orders ? +((o / cur.orders) * 100).toFixed(1) : 0, cancelRate: +(R() * 18).toFixed(1) };
    });

    // COD
    const delivered = Math.floor(cur.orders * (0.35 + R() * 0.2));
    const inTransit = Math.floor(cur.orders * 0.15);
    const pendingDelivery = Math.max(0, cur.orders - delivered - inTransit);
    const collected = delivered;
    const pendingPay = pendingDelivery + inTransit;
    const collectionRate = collected + pendingPay ? +((collected / (collected + pendingPay)) * 100).toFixed(1) : 0;

    // টপ প্রোডাক্ট
    const topProducts = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => {
      const sales = Math.round(cur.sales * (0.22 - i * 0.018) * (0.9 + R() * 0.2));
      return { name: "প্রোডাক্ট " + (i + 1), sales: Math.max(0, sales), orders: Math.max(0, Math.round(cur.orders * (0.2 - i * 0.015))) };
    });

    // VIP
    const vip = [0, 1, 2, 3, 4].map((i) => ({
      name: "কাস্টমার " + (i + 1),
      phone: "017000000" + String(10 + i),
      area: areaNames[i % areaNames.length],
      orders: 2 + Math.floor(R() * 4),
      spent: 2500 + Math.floor(R() * 4000),
      last: r.end,
    }));

    // তুলনা
    const comparison = {
      prevLabel: r.prevStart === r.prevEnd ? r.prevEnd : r.prevStart + " → " + r.prevEnd,
      rows: [
        { label: "সেলস", kind: "money", current: cur.sales, previous: prev.sales, change: +(((cur.sales - prev.sales) / (prev.sales || 1)) * 100).toFixed(1), pct: true },
        { label: "অর্ডার", kind: "count", current: cur.orders, previous: prev.orders, change: +(((cur.orders - prev.orders) / (prev.orders || 1)) * 100).toFixed(1), pct: true },
        { label: "ক্যান্সেল রেট", kind: "pct", current: cancelRatio, previous: +(cancelRatio + (R() - 0.5) * 6).toFixed(1), change: 0, pp: true, lowerIsBetter: true },
      ],
    };
    const cr = comparison.rows[2];
    cr.change = +(cr.current - cr.previous).toFixed(1);

    // AI (ডেমো: সংখ্যা থেকে তৈরি)
    const sgn = comparison.rows[0].change >= 0 ? "বেড়েছে" : "কমেছে";
    const ai = {
      summary: storeName + " এই সময়ে " + N(cur.orders) + " অর্ডার থেকে " + T(cur.sales) + " সেলস করেছে। আগের সময়ের তুলনায় সেলস " + Math.abs(comparison.rows[0].change) + "% " + sgn + "। এটি পাবলিক ডেমো, সংখ্যা নকল।",
      highlights: ["পেইড অ্যাড থেকে " + adShare + "% অর্ডার এসেছে", "শীর্ষ এলাকা " + dhakaAreas[0].name + " (" + dhakaAreas[0].orders + " অর্ডার)"],
      risks: ["ক্যান্সেল রেশিও " + cancelRatio + "%", "পেন্ডিং পেমেন্ট " + pendingPay + " টি"],
      areaInsights: ["ঢাকায় " + dhakaShare + "% অর্ডার; " + dhakaAreas[0].name + " ও " + dhakaAreas[1].name + " সবচেয়ে বেশি"],
      sourceInsights: ["Facebook অ্যাড বড় উৎস; ক্যাম্পেইন ID দিয়ে Ads Manager-এ মিলিয়ে নিন"],
      actions: [
        { priority: "উচ্চ", action: "ক্যান্সেল রেশিও কমাতে কনফার্মেশন কল বাড়ান", why: "ক্যান্সেল " + cancelRatio + "%" },
        { priority: "মধ্যম", action: "শীর্ষ প্রোডাক্টের স্টক ঠিক রাখুন", why: topProducts[0].name + " সবচেয়ে বেশি বিক্রি" },
        { priority: "নিম্ন", action: "পেন্ডিং COD অর্ডার ফলো-আপ করুন", why: pendingPay + " টি পেন্ডিং" },
      ],
    };

    const daily = cur.days.map((d) => ({ date: d.date, sales: d.sales, orders: d.orders }));
    const rangeLabel = r.start === r.end ? r.start : r.start + " → " + r.end;
    return {
      store: storeName, demo: true,
      periodKey: r.periodKey, periodLabel: r.period, rangeLabel,
      generatedAt: new Date().toLocaleString("bn-BD", { timeZone: "Asia/Dhaka" }),
      summary: { totalSales, netSales: cur.sales, orders: cur.orders, aov },
      adShare, sources, campaigns,
      location: { dhakaShare, unknownShare: 3.6, dhakaAreas, outside },
      cod: { collected, pending: pendingPay, collectionRate, cancelled, delivered, inTransit, pendingDelivery },
      repeatRate, cancelRatio,
      topProducts, vip, comparison, daily, ai,
    };
  }

  function salesData(id, start, end) {
    let orders = 0, revenue = 0;
    const days = eachDay(start, end).map((d) => {
      const r = rng(id + "-sales-" + d);
      const o = between(r, 0, 14);
      const rev = Math.round(o * (650 + r() * 750));
      orders += o; revenue += rev;
      return { date: d, orders: o, revenue: rev };
    });
    return { orders, revenue, currency: "BDT", days };
  }

  function adsData(id, start, end) {
    let spend = 0, impressions = 0, clicks = 0, purchases = 0;
    const days = eachDay(start, end).map((d) => {
      const r = rng(id + "-ads-" + d);
      const s = between(r, 200, 1500);
      const imp = between(r, 3000, 20000);
      const cl = Math.floor(imp * (0.008 + r() * 0.022));
      const p = between(r, 0, 4);
      spend += s; impressions += imp; clicks += cl; purchases += p;
      return { date: d, spend: s, impressions: imp, clicks: cl, purchases: p };
    });
    const ctr = impressions ? Math.round((clicks / impressions) * 10000) / 100 : 0;
    return { spend, impressions, clicks, purchases, ctr, currency: "BDT", days };
  }

  const fmt = (n) => Number(n).toLocaleString("en-US");
  const N = fmt;
  const T = (n) => "৳" + fmt(Math.round(n));

  function salesAnalysis(d) {
    const items = [
      { title: "মোট অর্ডার", text: d.orders + " টি" },
      { title: "মোট আয়", text: fmt(d.revenue) + " " + d.currency },
    ];
    if (d.days.length) {
      const best = d.days.reduce((a, b) => (b.orders > a.orders ? b : a));
      const worst = d.days.reduce((a, b) => (b.orders < a.orders ? b : a));
      items.push({ title: "সবচেয়ে ভালো দিন", text: best.date + " (" + best.orders + " অর্ডার)" });
      items.push({ title: "সবচেয়ে কম দিন", text: worst.date + " (" + worst.orders + " অর্ডার)" });
    }
    return items;
  }

  function adsAnalysis(d) {
    const items = [
      { title: "মোট খরচ", text: fmt(d.spend) + " " + d.currency },
      { title: "ক্লিক ও CTR", text: fmt(d.clicks) + " টি ক্লিক, CTR " + d.ctr + "%" },
      { title: "ক্রয় (purchase)", text: d.purchases + " টি" },
    ];
    if (d.purchases) items.push({ title: "প্রতি ক্রয়ের খরচ", text: fmt(Math.round(d.spend / d.purchases)) + " " + d.currency });
    const zero = d.days.filter((x) => x.spend > 0 && x.purchases === 0);
    if (zero.length) {
      const worst = zero.reduce((a, b) => (b.spend > a.spend ? b : a));
      items.push({ title: "⚠ খরচ হয়েছে, ক্রয় নেই", text: zero.length + " দিন। সবচেয়ে বেশি খরচ " + worst.date + " (" + fmt(worst.spend) + ")।" });
    }
    if (d.ctr && d.ctr < 1) items.push({ title: "⚠ সমস্যা: CTR কম", text: "CTR " + d.ctr + "% (১%-এর নিচে)। বিজ্ঞাপনের ছবি বা টেক্সট বদলে দেখুন।" });
    return items;
  }

  const NOTE = "পাবলিক ডেমো। কেন বিক্রি হচ্ছে না, গ্যাপ কোথায়, অর্ডার ট্র্যাকিং, এই বিশ্লেষণ লাইভ ডেটায় আপনার PC-তে চালালে আসল সংখ্যায় দেখা যাবে।";

  function storeState() {
    return { enabled: true, configured: false, state: "demo", message: "", checked_at: "" };
  }

  function settingsPayload() {
    const stores = {};
    STORES.forEach((s) => {
      stores[s.id] = {
        name: s.name, shopify_domain: "", shopify_token_masked: "", meta_account: "",
        shopify_enabled: true, meta_enabled: true,
      };
    });
    return { mode: "demo", meta_token_masked: "", stores };
  }

  function route(url, method) {
    const p = url.pathname;
    const q = url.searchParams;
    if (p === "/api/mode") return { status: 200, body: { mode: "demo" } };
    if (p === "/api/notifications") return { status: 200, body: [] };
    if (p === "/api/stores") {
      return { status: 200, body: STORES.map((s) => ({ id: s.id, name: s.name, shopify: storeState(), meta: storeState() })) };
    }
    if (p === "/api/settings") {
      if (method !== "GET") return { status: 200, body: settingsPayload() };
      return { status: 200, body: settingsPayload() };
    }
    if (p === "/api/settings/meta-token") return { status: 200, body: { meta_token_masked: "" } };

    let m = p.match(/^\/api\/settings\/store\/([^/]+)$/);
    if (m) return { status: 200, body: settingsPayload() };

    m = p.match(/^\/api\/stores\/([^/]+)\/test\/(shopify|meta)$/);
    if (m) return { status: 200, body: { ok: true, message: "পাবলিক ডেমোতে টেস্ট হয় না। লাইভ মোডে আপনার PC-তে চালালে আসল টেস্ট হবে।" } };

    m = p.match(/^\/api\/stores\/([^/]+)\/(sales|ads)$/);
    if (m) {
      const r = resolveRange(q);
      if (r.error) return { status: 400, body: { connected: false, state: "fail", reason: r.error } };
      const data = m[2] === "sales" ? salesData(m[1], r.start, r.end) : adsData(m[1], r.start, r.end);
      return { status: 200, body: { connected: true, demo: true, period: r.period, start: r.start, end: r.end, ...data } };
    }

    m = p.match(/^\/api\/stores\/([^/]+)\/report$/);
    if (m) {
      const r = resolveRange(q);
      if (r.error) return { status: 400, body: { connected: false, state: "fail", reason: r.error } };
      const store = STORES.find((s) => s.id === m[1]);
      if (!store) return { status: 404, body: { error: "স্টোর পাওয়া যায়নি" } };
      return { status: 200, body: buildReport(m[1], store.name, r) };
    }

    m = p.match(/^\/api\/stores\/([^/]+)\/analysis\/(sales|ads)$/);
    if (m) {
      const r = resolveRange(q);
      if (r.error) return { status: 400, body: { connected: false, state: "fail", reason: r.error } };
      const data = m[2] === "sales" ? salesData(m[1], r.start, r.end) : adsData(m[1], r.start, r.end);
      const items = m[2] === "sales" ? salesAnalysis(data) : adsAnalysis(data);
      return { status: 200, body: { connected: true, demo: true, items, note: NOTE } };
    }
    return { status: 404, body: { error: "পাওয়া যায়নি" } };
  }

  window.fetch = function (input, init) {
    const raw = typeof input === "string" ? input : input.url;
    const url = new URL(raw, location.href);
    if (!url.pathname.startsWith("/api/")) return realFetch(input, init);
    const method = ((init && init.method) || "GET").toUpperCase();
    const out = route(url, method);
    return Promise.resolve(new Response(JSON.stringify(out.body), {
      status: out.status,
      headers: { "Content-Type": "application/json" },
    }));
  };

  // উপরে একটি পরিষ্কার নোটিশ
  function banner() {
    const bar = document.createElement("div");
    bar.className = "notice public-note";
    bar.textContent = "এটি পাবলিক ডেমো সংস্করণ। সব সংখ্যা নকল। আসল ডেটার জন্য আপনার PC-তে ড্যাশবোর্ড চালান।";
    const holder = document.getElementById("notices") || document.body;
    holder.prepend(bar);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", banner);
  else banner();
})();
