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
  const PERIOD_LABELS = { daily: "আজ", weekly: "গত ৭ দিন", monthly: "গত ৩০ দিন", custom: "কাস্টম সময়কাল" };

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

  function resolveRange(q) {
    const period = q.get("period") || "weekly";
    const today = todayDhaka();
    let start = today, end = today;
    if (period === "weekly") start = addDays(today, -6);
    else if (period === "monthly") start = addDays(today, -29);
    else if (period === "custom") {
      start = q.get("from") || ""; end = q.get("to") || "";
      if (!start || !end) return { error: "কাস্টম তারিখ ঠিকমতো দিন (শুরু ও শেষ)" };
      if (start > end) return { error: "শুরুর তারিখ শেষের তারিখের আগে হতে হবে" };
    }
    return { period: PERIOD_LABELS[period] || PERIOD_LABELS.weekly, start, end };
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
