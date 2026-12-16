// স্টোর পেজ: সেলস রিপোর্ট ও অ্যাড অ্যানালাইসিস, সময়কাল বাছাই, দিনভিত্তিক হিসাব, বিশ্লেষণ।
// সব লেখা textContent দিয়ে বসে, HTML হিসেবে নয়।
(function () {
  "use strict";

  const params = new URLSearchParams(location.search);
  const storeId = params.get("id");

  const el = (id) => document.getElementById(id);
  const nameEl = el("storeName");
  const modeEl = el("modeBadge");
  const rangeEl = el("rangeLabel");
  const msgEl = el("message");
  const metricsEl = el("metrics");
  const headEl = el("daysHead");
  const bodyEl = el("daysBody");
  const analysisEl = el("analysisList");
  const noteEl = el("analysisNote");
  const customEl = el("customRange");

  const state = { kind: "sales", period: "weekly", from: "", to: "" };

  const money = (n, cur) => {
    const v = Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 });
    return (cur === "BDT" ? "৳" : "") + v + (cur && cur !== "BDT" ? " " + cur : "");
  };
  const num = (n) => Number(n || 0).toLocaleString("en-US");

  function setMessage(text, cls) {
    msgEl.className = "message " + (cls || "");
    msgEl.textContent = text;
  }
  function clearMessage() {
    msgEl.className = "message hidden";
    msgEl.textContent = "";
  }

  function query() {
    const q = new URLSearchParams({ period: state.period });
    if (state.period === "custom") {
      q.set("from", state.from);
      q.set("to", state.to);
    }
    return q.toString();
  }

  function metric(label, value) {
    const wrap = document.createElement("div");
    wrap.className = "metric";
    const l = document.createElement("div");
    l.className = "label";
    l.textContent = label;
    const v = document.createElement("div");
    v.className = "value";
    v.textContent = value;
    wrap.append(l, v);
    return wrap;
  }

  function fillTable(headers, rows) {
    headEl.innerHTML = "";
    const tr = document.createElement("tr");
    headers.forEach((h) => {
      const th = document.createElement("th");
      th.textContent = h;
      tr.appendChild(th);
    });
    headEl.appendChild(tr);

    bodyEl.innerHTML = "";
    rows.forEach((cells) => {
      const row = document.createElement("tr");
      cells.forEach((c) => {
        const td = document.createElement("td");
        td.textContent = c;
        row.appendChild(td);
      });
      bodyEl.appendChild(row);
    });
  }

  function renderSales(d) {
    metricsEl.innerHTML = "";
    metricsEl.append(metric("মোট অর্ডার", num(d.orders)), metric("মোট আয়", money(d.revenue, d.currency)));
    fillTable(["তারিখ", "অর্ডার", "আয়"], d.days.map((x) => [x.date, num(x.orders), money(x.revenue, d.currency)]));
  }

  function renderAds(d) {
    metricsEl.innerHTML = "";
    metricsEl.append(
      metric("মোট খরচ", money(d.spend, d.currency)),
      metric("ইমপ্রেশন", num(d.impressions)),
      metric("ক্লিক", num(d.clicks)),
      metric("CTR", d.ctr + "%"),
      metric("ক্রয়", num(d.purchases))
    );
    fillTable(["তারিখ", "খরচ", "ক্লিক", "ক্রয়"],
      d.days.map((x) => [x.date, money(x.spend, d.currency), num(x.clicks), num(x.purchases)]));
  }

  function renderAnalysis(a) {
    analysisEl.innerHTML = "";
    (a.items || []).forEach((item) => {
      const li = document.createElement("li");
      li.className = "analysis-item";
      const t = document.createElement("strong");
      t.textContent = item.title;
      const s = document.createElement("span");
      s.textContent = item.text;
      li.append(t, s);
      analysisEl.appendChild(li);
    });
    noteEl.textContent = a.note || "";
  }

  async function load() {
    clearMessage();
    metricsEl.innerHTML = "";
    headEl.innerHTML = "";
    bodyEl.innerHTML = "";
    analysisEl.innerHTML = "";
    noteEl.textContent = "";

    const qs = query();
    const dataUrl = "/api/stores/" + storeId + "/" + state.kind + "?" + qs;
    const analysisUrl = "/api/stores/" + storeId + "/analysis/" + state.kind + "?" + qs;

    try {
      const [dataRes, analysisRes] = await Promise.all([fetch(dataUrl), fetch(analysisUrl)]);
      const data = await dataRes.json();
      const analysis = await analysisRes.json();

      if (!data.connected) {
        setMessage(data.reason || "ডেটা পাওয়া যায়নি", data.state === "fail" ? "bad" : "warn");
        return;
      }

      rangeEl.textContent = (data.period || "") + " · " + data.start + (data.end !== data.start ? " থেকে " + data.end : "");
      modeEl.textContent = data.demo ? "ডেমো ডেটা" : "লাইভ ডেটা";
      modeEl.className = "mode-badge " + (data.demo ? "demo" : "live");

      if (state.kind === "sales") renderSales(data); else renderAds(data);
      if (analysis.connected) renderAnalysis(analysis);
    } catch (err) {
      setMessage("সার্ভারের সাথে যোগাযোগ হয়নি", "bad");
    }
  }

  function setActive(selector, attr, value) {
    document.querySelectorAll(selector).forEach((b) => b.classList.toggle("active", b.dataset[attr] === value));
  }

  document.querySelectorAll(".sub-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.kind = btn.dataset.kind;
      setActive(".sub-btn", "kind", state.kind);
      load();
    });
  });

  document.querySelectorAll(".period-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.period = btn.dataset.period;
      setActive(".period-btn", "period", state.period);
      customEl.classList.toggle("hidden", state.period !== "custom");
      if (state.period !== "custom") load();
    });
  });

  el("applyCustom").addEventListener("click", () => {
    state.from = el("fromDate").value;
    state.to = el("toDate").value;
    if (!state.from || !state.to) {
      setMessage("শুরু ও শেষ, দুটি তারিখই বাছাই করুন", "warn");
      return;
    }
    load();
  });

  async function init() {
    if (!storeId) {
      setMessage("স্টোর বাছাই করা হয়নি। হোমে ফিরে একটি স্টোর বেছে নিন।", "bad");
      return;
    }
    try {
      const stores = await (await fetch("/api/stores")).json();
      const store = stores.find((s) => s.id === storeId);
      if (!store) {
        setMessage("এই স্টোর পাওয়া যায়নি", "bad");
        return;
      }
      nameEl.textContent = store.name;
      document.title = store.name + " · Shopify Sales Automation";
      const { mode } = await (await fetch("/api/mode")).json();
      modeEl.textContent = mode === "live" ? "লাইভ ডেটা" : "ডেমো মোড (নকল ডেটা)";
      modeEl.className = "mode-badge " + (mode === "live" ? "live" : "demo");
    } catch (_) {
      setMessage("সার্ভারের সাথে যোগাযোগ হয়নি", "bad");
      return;
    }
    load();
  }

  init();
})();
