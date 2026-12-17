/* সেলস রিপোর্ট রেন্ডারার।
   n8n রিপোর্টের কাঠামো অনুযায়ী সেকশন বানায়:
   সামারি → সেলস উৎস → লোকেশন → COD → রিপিট/ক্যান্সেল → টপ প্রোডাক্ট →
   ট্রাফিক → VIP → সময়কাল তুলনা ও দিনভিত্তিক সেলস → AI বিশ্লেষণ।
   সব লেখা textContent দিয়ে বসে, তাই ডেটায় HTML থাকলেও চলে না। */
(function () {
  "use strict";

  const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
  const bn = (s) => String(s).replace(/[0-9]/g, (d) => BN_DIGITS[d]);
  const N = (n) => bn(Math.round(Number(n) || 0).toLocaleString("en-US"));
  const T = (n) => "৳" + N(n);
  const P = (n) => bn((Number(n) || 0).toFixed(1)) + "%";
  const SRC_COLORS = ["#5b7fb8", "#7fd1ff", "#ffc857", "#9ee6a0", "#ff8fa3", "#b4c3dc", "#c792ea", "#f2a65a"];

  function mk(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }

  function section(icon, bnTitle, enTitle) {
    const s = mk("section", "rp-sec");
    const t = mk("h3", "rp-title");
    t.appendChild(mk("span", "rp-icon", icon));
    t.appendChild(document.createTextNode(" " + bnTitle + " "));
    t.appendChild(mk("small", "", enTitle));
    s.appendChild(t);
    return s;
  }

  function kpis(items) {
    const g = mk("div", "rp-kpis");
    items.forEach((i) => {
      const c = mk("div", "rp-kpi " + (i.cls || ""));
      c.appendChild(mk("small", "", i.label));
      c.appendChild(mk("b", "", i.value));
      if (i.sub) c.appendChild(mk("span", "rp-sub", i.sub));
      g.appendChild(c);
    });
    return g;
  }

  // rows: array of arrays; a cell can be a string or {node}
  function table(head, rows, rightFrom) {
    const w = mk("div", "rp-tablewrap");
    const t = mk("table", "rp-table");
    const tr = mk("tr");
    head.forEach((h, i) => tr.appendChild(mk("th", i >= (rightFrom ?? 1) ? "r" : "", h)));
    t.appendChild(tr);
    rows.forEach((r) => {
      const row = mk("tr");
      r.forEach((c, i) => {
        const td = mk("td", i >= (rightFrom ?? 1) ? "r" : "");
        if (c && c.node) td.appendChild(c.node);
        else td.textContent = c === undefined || c === null ? "—" : String(c);
        row.appendChild(td);
      });
      t.appendChild(row);
    });
    w.appendChild(t);
    return w;
  }

  function bar(pct, cls) {
    const b = mk("div", "rp-bar");
    const f = mk("i", cls || "");
    f.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + "%";
    b.appendChild(f);
    return { node: b };
  }

  function note(text) { return mk("p", "rp-note", text); }

  function fmtKind(kind, v) {
    if (kind === "money") return T(v);
    if (kind === "pct") return P(v);
    return N(v);
  }

  function splitBar(parts) {
    const wrap = mk("div", "rp-split");
    parts.forEach((p) => {
      const seg = mk("i");
      seg.style.width = Math.max(0, p.share) + "%";
      seg.style.background = p.color;
      seg.title = p.name + " " + P(p.share);
      wrap.appendChild(seg);
    });
    return wrap;
  }

  function tag(text) {
    const cls = text === "HOT" ? "hot" : text === "WARM" ? "warm" : "";
    return { node: mk("span", "rp-tag " + cls, text || "") };
  }

  // ---------- sections ----------
  function sSummary(d) {
    const s = section("💰", "সেলস সামারি", "SALES SUMMARY");
    s.appendChild(kpis([
      { label: "মোট সেলস", value: T(d.summary.totalSales) },
      { label: "নেট সেলস (শিপিং ছাড়া)", value: T(d.summary.netSales) },
      { label: "অর্ডার (চালু)", value: N(d.summary.orders) + " টি" },
      { label: "গড় অর্ডার মূল্য", value: T(d.summary.aov) },
    ]));
    return s;
  }

  function sSources(d) {
    const s = section("📣", "সেলস কোথা থেকে এসেছে", "SALES SOURCE");
    s.appendChild(mk("p", "rp-big", P(d.adShare) + " অর্ডার এসেছে পেইড অ্যাড থেকে"));
    s.appendChild(splitBar(d.sources.map((x, i) => ({ name: x.name, share: x.share, color: SRC_COLORS[i % SRC_COLORS.length] }))));
    s.appendChild(table(
      ["উৎস", "অর্ডার", "ভাগ", "সেলস", "ক্যান্সেল"],
      d.sources.map((x) => [x.name, N(x.orders), P(x.share), T(x.revenue), P(x.cancelRate)])
    ));
    if (d.campaigns && d.campaigns.length) {
      s.appendChild(mk("div", "rp-subh", "অ্যাড ক্যাম্পেইন অনুযায়ী (Ads Manager-এ এই ID দিয়ে খুঁজুন)"));
      s.appendChild(table(
        ["ক্যাম্পেইন ID", "অর্ডার", "সেলস", "ক্যান্সেল"],
        d.campaigns.map((c) => [c.id, N(c.orders), T(c.revenue), P(c.cancelRate)])
      ));
    }
    return s;
  }

  function sLocation(d) {
    const s = section("🗺️", "লোকেশন ব্রেকডাউন", "LOCATION");
    s.appendChild(splitBar([
      { name: "ঢাকা", share: d.location.dhakaShare, color: "#5b7fb8" },
      { name: "ঢাকার বাইরে", share: 100 - d.location.dhakaShare, color: "#ffc857" },
    ]));
    s.appendChild(note("ঢাকা " + P(d.location.dhakaShare) + " · ঢাকার বাইরে " + P(100 - d.location.dhakaShare) + " · জায়গা বোঝা যায়নি " + P(d.location.unknownShare)));
    const cols = mk("div", "rp-cols");
    const c1 = mk("div", "rp-col");
    c1.appendChild(mk("div", "rp-subh", "ঢাকার এলাকা"));
    c1.appendChild(table(
      ["এলাকা", "অর্ডার", "ভাগ", "ক্যান্সেল", ""],
      d.location.dhakaAreas.map((a) => [a.name, N(a.orders), bar(a.share, ""), P(a.cancelRate), tag(a.tag)]),
      1
    ));
    const c2 = mk("div", "rp-col");
    c2.appendChild(mk("div", "rp-subh", "ঢাকার বাইরে: জেলা"));
    c2.appendChild(table(
      ["জেলা", "অর্ডার", "ভাগ", "ক্যান্সেল"],
      d.location.outside.map((a) => [a.name, N(a.orders), bar(a.share, "alt"), P(a.cancelRate)]),
      1
    ));
    cols.appendChild(c1);
    cols.appendChild(c2);
    s.appendChild(cols);
    return s;
  }

  function sCod(d) {
    const s = section("🚚", "COD পারফরম্যান্স ও পেমেন্ট", "COD & COLLECTION");
    const c = d.cod;
    s.appendChild(kpis([
      { label: "পরিশোধিত (Collected)", value: N(c.collected) + " টি", cls: "ok" },
      { label: "পেন্ডিং", value: N(c.pending) + " টি", cls: "warn" },
      { label: "কালেকশন রেট", value: P(c.collectionRate) },
      { label: "ক্যান্সেল", value: N(c.cancelled) + " টি", cls: c.cancelled > 3 ? "bad" : "" },
    ]));
    const total = c.delivered + c.inTransit + c.pendingDelivery || 1;
    s.appendChild(mk("div", "rp-subh", "ডেলিভারি স্ট্যাটাস"));
    s.appendChild(splitBar([
      { name: "ডেলিভারড", share: (c.delivered / total) * 100, color: "#22c55e" },
      { name: "ইন ট্রানজিট", share: (c.inTransit / total) * 100, color: "#3b82f6" },
      { name: "পেন্ডিং", share: (c.pendingDelivery / total) * 100, color: "#f59e0b" },
    ]));
    s.appendChild(note("ডেলিভারড " + N(c.delivered) + " · ইন ট্রানজিট " + N(c.inTransit) + " · পেন্ডিং " + N(c.pendingDelivery)));
    return s;
  }

  function sRepeat(d) {
    const s = section("🔄", "রিপিট কাস্টমার ও ক্যান্সেলেশন", "REPEAT & CANCEL");
    s.appendChild(kpis([
      { label: "রিপিট কাস্টমার রেট", value: P(d.repeatRate), cls: "ok" },
      { label: "ক্যান্সেল রেশিও", value: P(d.cancelRatio), cls: d.cancelRatio > 15 ? "bad" : "" },
    ]));
    return s;
  }

  function sProducts(d) {
    const s = section("🏆", "টপ প্রোডাক্ট", "TOP PRODUCTS");
    const max = Math.max(1, ...d.topProducts.map((p) => p.sales));
    s.appendChild(table(
      ["#", "প্রোডাক্ট", "সেলস", "অর্ডার", "ভাগ"],
      d.topProducts.map((p, i) => [String(i + 1), p.name, T(p.sales), N(p.orders), bar((p.sales / max) * 100, "")]),
      2
    ));
    return s;
  }

  function sVip(d) {
    const s = section("👑", "VIP কাস্টমার", "VIP CUSTOMERS");
    s.appendChild(table(
      ["নাম", "ফোন", "এলাকা", "অর্ডার", "খরচ", "শেষ অর্ডার"],
      d.vip.map((v) => [v.name, v.phone, v.area, N(v.orders), T(v.spent), v.last]),
      3
    ));
    return s;
  }

  function sComparison(d) {
    const s = section("📈", "সময়কাল তুলনা", "PERIOD COMPARISON");
    if (!d.comparison) {
      s.appendChild(note("আগের সময়ের ডেটা পাওয়া যায়নি।"));
      return s;
    }
    s.appendChild(mk("p", "rp-note", "আগের সময়: " + d.comparison.prevLabel));
    const rows = d.comparison.rows.map((r) => {
      const good = r.lowerIsBetter ? r.change < 0 : r.change > 0;
      const arrow = r.change > 0 ? "▲ " : r.change < 0 ? "▼ " : "";
      const unit = r.pp ? " pp" : r.pct ? "%" : "";
      const change = { node: mk("span", r.change === 0 ? "" : good ? "good" : "bad", arrow + bn(Math.abs(r.change).toFixed(r.pp ? 1 : 1)) + unit) };
      return [r.label, fmtKind(r.kind, r.current), fmtKind(r.kind, r.previous), change];
    });
    s.appendChild(table(["মেট্রিক", "এই সময়", "আগের সময়", "পরিবর্তন"], rows));
    if (d.daily && d.daily.length && d.periodKey !== "daily") {
      s.appendChild(mk("div", "rp-subh", "দিন অনুযায়ী সেলস"));
      const max = Math.max(1, ...d.daily.map((x) => x.sales));
      s.appendChild(table(
        ["তারিখ", "সেলস", "অর্ডার", "চার্ট"],
        d.daily.map((x) => [x.date, T(x.sales), N(x.orders), bar((x.sales / max) * 100, "")]),
        1
      ));
    }
    return s;
  }

  function sAi(d) {
    const s = section("🤖", "AI বিশ্লেষণ ও সাজেশন", "AI ANALYSIS");
    const a = d.ai;
    if (!a) { s.appendChild(note("AI বিশ্লেষণ এখনো যুক্ত হয়নি।")); return s; }
    s.appendChild(mk("div", "rp-aisum", a.summary));
    const cards = mk("div", "rp-cards");
    cards.appendChild(card("good", "✅ ভালো দিক", a.highlights));
    cards.appendChild(card("bad", "⚠️ সমস্যা ও ঝুঁকি", a.risks));
    cards.appendChild(card("", "📍 এলাকা ইনসাইট", a.areaInsights));
    cards.appendChild(card("", "📣 উৎস / অ্যাড ইনসাইট", a.sourceInsights));
    s.appendChild(cards);
    s.appendChild(mk("div", "rp-subh", "🚀 করণীয় (অগ্রাধিকার অনুযায়ী)"));
    s.appendChild(table(
      ["অগ্রাধিকার", "কী করবেন", "কেন"],
      a.actions.map((x) => [{ node: mk("span", "rp-pri " + (x.priority === "উচ্চ" ? "p1" : x.priority === "মধ্যম" ? "p2" : "p3"), x.priority) }, x.action, x.why]),
      9
    ));
    return s;
  }

  function card(cls, title, items) {
    const c = mk("div", "rp-card " + cls);
    c.appendChild(mk("h4", "", title));
    const ul = mk("ul");
    (items || []).forEach((t) => ul.appendChild(mk("li", "", t)));
    c.appendChild(ul);
    return c;
  }

  function head(d) {
    const h = mk("header", "rp-head");
    const left = mk("div");
    left.appendChild(mk("div", "rp-kicker", "Sales Automation · সেলস রিপোর্ট"));
    left.appendChild(mk("h2", "", d.store));
    left.appendChild(mk("div", "rp-period", d.periodLabel + " · " + d.rangeLabel));
    h.appendChild(left);
    const right = mk("div", "rp-meta");
    if (d.demo) right.appendChild(mk("span", "badge", "ডেমো ডেটা"));
    right.appendChild(mk("small", "", "তৈরি: " + d.generatedAt));
    h.appendChild(right);
    return h;
  }

  function footer(d) {
    const f = mk("footer", "rp-foot");
    f.appendChild(mk("span", "", "Developed by Arif · AI Automation Expert"));
    f.appendChild(mk("span", "", "রিপোর্ট অটোমেটিক্যালি জেনারেটেড"));
    return f;
  }

  function render(container, d) {
    container.innerHTML = "";
    const wrap = mk("article", "rp-report");
    wrap.appendChild(head(d));
    wrap.appendChild(sSummary(d));
    wrap.appendChild(sSources(d));
    wrap.appendChild(sLocation(d));
    wrap.appendChild(sCod(d));
    wrap.appendChild(sRepeat(d));
    wrap.appendChild(sProducts(d));
    wrap.appendChild(sVip(d));
    wrap.appendChild(sComparison(d));
    wrap.appendChild(sAi(d));
    wrap.appendChild(footer(d));
    container.appendChild(wrap);
  }

  // ---------- plain text (কপি করার জন্য) ----------
  function toText(d) {
    const L = [];
    L.push(d.store + " — সেলস রিপোর্ট");
    L.push(d.periodLabel + " · " + d.rangeLabel);
    L.push("");
    L.push("সামারি");
    L.push("মোট সেলস: " + T(d.summary.totalSales));
    L.push("নেট সেলস: " + T(d.summary.netSales));
    L.push("অর্ডার: " + N(d.summary.orders));
    L.push("গড় অর্ডার: " + T(d.summary.aov));
    L.push("");
    L.push("সেলস উৎস (পেইড অ্যাড: " + P(d.adShare) + ")");
    d.sources.forEach((x) => L.push("- " + x.name + ": " + N(x.orders) + " অর্ডার, " + T(x.revenue)));
    L.push("");
    L.push("টপ প্রোডাক্ট");
    d.topProducts.slice(0, 5).forEach((p, i) => L.push((i + 1) + ". " + p.name + " — " + T(p.sales) + " (" + N(p.orders) + " অর্ডার)"));
    L.push("");
    L.push("COD: পরিশোধিত " + N(d.cod.collected) + ", পেন্ডিং " + N(d.cod.pending) + ", কালেকশন রেট " + P(d.cod.collectionRate));
    L.push("রিপিট কাস্টমার: " + P(d.repeatRate) + " · ক্যান্সেল: " + P(d.cancelRatio));
    if (d.ai) {
      L.push("");
      L.push("AI বিশ্লেষণ");
      L.push(d.ai.summary);
      d.ai.actions.forEach((a) => L.push("- [" + a.priority + "] " + a.action + " — " + a.why));
    }
    return L.join("\n");
  }

  window.Report = { render, toText };
})();
