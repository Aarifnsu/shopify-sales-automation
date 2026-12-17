/* Sales Automation Dashboard — SPA Controller
   সব ভিউ এই একটা পেজেই টগল হয়; কোনো পেজ রিলোড নেই। */
(function () {
  "use strict";

  // ======== Helpers ========
  const $ = (sel, ctx) => (ctx || document).querySelector(sel);
  const $$ = (sel, ctx) => [...(ctx || document).querySelectorAll(sel)];
  const el = (tag, cls, html) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (html !== undefined) e.innerHTML = html;
    return e;
  };
  const txt = (tag, cls, t) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    e.textContent = t;
    return e;
  };
  const fmt = (n) => Number(n).toLocaleString("en-US");
  const fmtBDT = (n) => "৳" + fmt(n);

  const STORES = [
    { id: "style-maniacs", name: "Style Maniacs" },
    { id: "beauty-thai", name: "Beauty with Thai" },
    { id: "maniacs-man", name: "Maniacs Man" },
  ];
  const COLORS = {
    cyan: "#7fd1ff",
    amber: "#ffc857",
    green: "#9ee6a0",
    pink: "#ff8fa3",
    accent: "#5b7fb8",
  };

  // ======== State ========
  let currentView = "home"; // home | store | settings
  let currentStore = null;  // "style-maniacs" etc.
  let currentSub = "sales"; // sales | ads
  let currentPeriod = "daily";
  let chartInstance = null;

  // ======== DOM refs ========
  const mainBar = $("#mainBar");
  const periodBar = $("#periodBar");
  const customRange = $("#customRange");
  const viewHome = $("#view-home");
  const viewStore = $("#view-store");
  const viewSettings = $("#view-settings");

  // ======== Init ========
  function init() {
    setToday();
    bindMenuBar();
    bindSubBars();
    bindPeriodBar();
    bindCustomRange();
    bindReportActions();
    loadMode();
    showHome();
  }

  function setToday() {
    const d = new Date();
    const opts = { timeZone: "Asia/Dhaka", year: "numeric", month: "long", day: "numeric", weekday: "long" };
    const label = d.toLocaleDateString("bn-BD", opts);
    $("#today").textContent = label;
  }

  // ======== Menu Bar ========
  function bindMenuBar() {
    mainBar.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const view = btn.dataset.view;
      $$("button", mainBar).forEach((b) => b.classList.toggle("on", b === btn));

      if (view === "home") { showHome(); return; }
      if (view === "settings") { showSettings(); return; }
      // It's a store button
      currentStore = view;
      currentSub = "sales";
      showStoreView();
    });
  }

  function bindSubBars() {
    STORES.forEach((s) => {
      const bar = $(`#subBar-${s.id}`);
      if (!bar) return;
      bar.addEventListener("click", (e) => {
        const btn = e.target.closest("button");
        if (!btn) return;
        currentSub = btn.dataset.sub;
        $$("button", bar).forEach((b) => b.classList.toggle("on", b === btn));
        loadStoreData();
      });
    });
  }

  function bindPeriodBar() {
    periodBar.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      currentPeriod = btn.dataset.period;
      $$("button", periodBar).forEach((b) => b.classList.toggle("on", b === btn));
      customRange.classList.toggle("hidden", currentPeriod !== "custom");
      if (currentPeriod !== "custom") loadStoreData();
    });
  }

  function bindCustomRange() {
    $("#btnCustomGo").addEventListener("click", () => {
      if ($("#dateFrom").value && $("#dateTo").value) loadStoreData();
    });
  }

  // ======== View Switching ========
  function hideAllViews() {
    viewHome.classList.add("hidden");
    viewStore.classList.add("hidden");
    viewSettings.classList.add("hidden");
    // Hide all sub-bars
    STORES.forEach((s) => {
      const bar = $(`#subBar-${s.id}`);
      if (bar) bar.classList.add("hidden");
    });
    periodBar.classList.add("hidden");
    customRange.classList.add("hidden");
  }

  function showHome() {
    currentView = "home";
    currentStore = null;
    hideAllViews();
    viewHome.classList.remove("hidden");
    viewHome.classList.add("enter");
    loadHomeDashboard();
  }

  function showStoreView() {
    currentView = "store";
    hideAllViews();

    // Show this store's sub-bar
    const sub = $(`#subBar-${currentStore}`);
    if (sub) {
      sub.classList.remove("hidden");
      $$("button", sub).forEach((b) => b.classList.toggle("on", b.dataset.sub === currentSub));
    }

    // Show period bar
    periodBar.classList.remove("hidden");
    customRange.classList.toggle("hidden", currentPeriod !== "custom");

    viewStore.classList.remove("hidden");
    viewStore.classList.add("enter");
    loadStoreData();
  }

  function showSettings() {
    currentView = "settings";
    currentStore = null;
    hideAllViews();
    viewSettings.classList.remove("hidden");
    viewSettings.classList.add("enter");
    loadSettings();
  }

  // ======== Mode ========
  async function loadMode() {
    try {
      const r = await fetch("/api/mode");
      const d = await r.json();
      const badge = $("#modeBadge");
      const foot = $("#footMode");
      if (d.mode === "live") {
        badge.textContent = "লাইভ";
        badge.classList.add("live");
        foot.textContent = "লাইভ মোড";
      } else {
        badge.textContent = "ডেমো";
        badge.classList.remove("live");
        foot.textContent = "ডেমো মোড";
      }
    } catch (_) { /* ok */ }
  }

  // ======== HOME Dashboard ========
  async function loadHomeDashboard() {
    const statsEl = $("#homeStats");
    const storesEl = $("#homeStores");
    statsEl.innerHTML = "";
    storesEl.innerHTML = "";

    // Fetch all stores' sales for today (daily)
    const results = await Promise.all(
      STORES.map(async (s) => {
        try {
          const r = await fetch(`/api/stores/${s.id}/sales?period=daily`);
          const data = await r.json();
          const ra = await fetch(`/api/stores/${s.id}/ads?period=daily`);
          const adsD = await ra.json();
          return { store: s, sales: data, ads: adsD };
        } catch (_) {
          return { store: s, sales: null, ads: null };
        }
      })
    );

    // Aggregate stats
    let totalOrders = 0, totalRevenue = 0, totalSpend = 0, totalClicks = 0;
    results.forEach((r) => {
      if (r.sales) { totalOrders += r.sales.orders || 0; totalRevenue += r.sales.revenue || 0; }
      if (r.ads) { totalSpend += r.ads.spend || 0; totalClicks += r.ads.clicks || 0; }
    });

    // Top stats tiles
    const tiles = [
      { label: "গতকালের অর্ডার", value: totalOrders + " টি", cls: "st-cyan" },
      { label: "গতকালের আয়", value: fmtBDT(totalRevenue), cls: "st-amber" },
      { label: "গতকালের অ্যাড খরচ", value: fmtBDT(totalSpend), cls: "st-pink" },
      { label: "মোট ক্লিক", value: fmt(totalClicks) + " টি", cls: "st-green" },
    ];
    tiles.forEach((t) => {
      const tile = el("div", `stat-tile ${t.cls}`);
      tile.appendChild(txt("small", "", t.label));
      tile.appendChild(txt("b", "", t.value));
      statsEl.appendChild(tile);
    });

    // Per-store section cards
    results.forEach((r, idx) => {
      const section = el("div", "store-section enter");
      section.style.animationDelay = `${idx * 0.1}s`;

      const h = el("h2", "");
      h.textContent = r.store.name + " ";
      const badge = txt("span", "badge", r.sales ? (r.sales.demo ? "ডেমো" : "লাইভ") : "—");
      h.appendChild(badge);
      section.appendChild(h);

      // Mini metrics
      const metrics = el("div", "section-metrics");
      const salesOrders = r.sales ? (r.sales.orders || 0) : 0;
      const salesRev = r.sales ? (r.sales.revenue || 0) : 0;
      const adsSpend = r.ads ? (r.ads.spend || 0) : 0;
      const adsPurchases = r.ads ? (r.ads.purchases || 0) : 0;

      const miniTiles = [
        { label: "অর্ডার", value: salesOrders + " টি" },
        { label: "আয়", value: fmtBDT(salesRev) },
        { label: "অ্যাড খরচ", value: fmtBDT(adsSpend) },
        { label: "অ্যাড ক্রয়", value: adsPurchases + " টি" },
      ];
      miniTiles.forEach((m) => {
        const mt = el("div", "sm-tile");
        mt.appendChild(txt("small", "", m.label));
        mt.appendChild(txt("b", "", m.value));
        metrics.appendChild(mt);
      });
      section.appendChild(metrics);

      // Mini chart (7-day trend)
      loadMiniChart(section, r);

      storesEl.appendChild(section);
    });
  }

  async function loadMiniChart(container, result) {
    const store = result.store;
    // Fetch 7-day data
    try {
      const r = await fetch(`/api/stores/${store.id}/sales?period=weekly`);
      const data = await r.json();
      if (!data.days || !data.days.length) return;

      const wrap = el("div", "mini-chart");
      const canvas = document.createElement("canvas");
      wrap.appendChild(canvas);
      container.appendChild(wrap);

      new Chart(canvas, {
        type: "bar",
        data: {
          labels: data.days.map((d) => d.date.slice(5)), // MM-DD
          datasets: [{
            label: "অর্ডার",
            data: data.days.map((d) => d.orders),
            backgroundColor: COLORS.cyan + "99",
            borderColor: COLORS.cyan,
            borderWidth: 1,
            borderRadius: 4,
          }],
        },
        options: chartOpts("অর্ডার", true),
      });
    } catch (_) { /* ok */ }
  }

  // ======== STORE DETAIL ========
  // Meta অ্যাড অ্যাকাউন্ট কানেক্টেড স্টোর। বাকিগুলোর অ্যাড অ্যানালাইসিস এখনো নেই।
  const META_CONNECTED = ["maniacs-man"];
  let lastReport = null;

  // সেলস রিপোর্ট (n8n কাঠামো) বা অ্যাড অ্যানালাইসিস, কোনটা দেখাবে সেটা ঠিক করে
  async function loadStoreData() {
    const store = STORES.find((s) => s.id === currentStore);
    const storeName = store ? store.name : currentStore;
    const header = $("#storeHeader");
    const notice = $("#storeNotice");
    const reportWrap = $("#reportWrap");
    const actions = $("#reportActions");
    const statsEl = $("#storeStats");
    const chartBox = $("#chartBox");
    const analysisEl = $("#storeAnalysis");

    [notice, reportWrap, actions, statsEl, chartBox, analysisEl].forEach((x) => x.classList.add("hidden"));
    lastReport = null;

    if (currentSub === "ads") {
      if (!META_CONNECTED.includes(currentStore)) {
        header.innerHTML = "";
        header.appendChild(txt("h2", "", storeName));
        header.appendChild(txt("p", "period-label", "অ্যাড অ্যানালাইসিস"));
        notice.textContent = "এই স্টোরের Meta অ্যাড অ্যাকাউন্ট এখনো কানেক্ট করা নেই। কানেক্ট হলে এখানে অ্যাড অ্যানালাইসিস দেখাবে।";
        notice.classList.remove("hidden");
        return;
      }
      statsEl.classList.remove("hidden");
      chartBox.classList.remove("hidden");
      analysisEl.classList.remove("hidden");
      return loadAdsData();
    }

    // ---- সেলস রিপোর্ট ----
    header.classList.add("hidden");
    actions.classList.remove("hidden");
    reportWrap.classList.remove("hidden");
    reportWrap.innerHTML = '<p class="rp-note">রিপোর্ট লোড হচ্ছে…</p>';

    const qs = currentPeriod === "custom"
      ? `period=custom&from=${$("#dateFrom").value}&to=${$("#dateTo").value}`
      : `period=${currentPeriod}`;
    try {
      const r = await fetch(`/api/stores/${currentStore}/report?${qs}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.reason || d.error || "রিপোর্ট লোড হয়নি");
      lastReport = d;
      Report.render(reportWrap, d);
    } catch (err) {
      reportWrap.innerHTML = "";
      reportWrap.classList.add("hidden");
      actions.classList.add("hidden");
      notice.textContent = "রিপোর্ট দেখানো যাচ্ছে না: " + err.message + ". লাইভ ডেটার রুট এখনো backend-এ যুক্ত হয়নি হলে পরের ধাপে যুক্ত হবে।";
      notice.classList.remove("hidden");
    }
  }

  // ---- কপি / PDF / ডাউনলোড ----
  function bindReportActions() {
    $("#btnCopy").addEventListener("click", async () => {
      if (!lastReport) return;
      const text = Report.toText(lastReport);
      try {
        await navigator.clipboard.writeText(text);
        flash("রিপোর্ট কপি হয়েছে");
      } catch (_) {
        fallbackCopy(text);
      }
    });
    $("#btnPdf").addEventListener("click", () => { if (lastReport) window.print(); });
    $("#btnDownload").addEventListener("click", downloadHtml);
  }

  function flash(msg) {
    const m = $("#actMsg");
    m.textContent = msg;
    setTimeout(() => { m.textContent = ""; }, 2500);
  }

  function fallbackCopy(text) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand("copy"); } catch (_) { ok = false; }
    ta.remove();
    flash(ok ? "রিপোর্ট কপি হয়েছে" : "কপি করা যায়নি");
  }

  async function downloadHtml() {
    if (!lastReport) return;
    let css = "";
    try {
      css = (await (await fetch("css/style.css")).text()) + "\n" + (await (await fetch("css/report.css")).text());
    } catch (_) { /* ok */ }
    const title = `${lastReport.store} — ${lastReport.periodLabel} (${lastReport.rangeLabel})`;
    const doc = '<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8">'
      + '<meta name="viewport" content="width=device-width, initial-scale=1">'
      + "<title>" + title + "</title><style>" + css + "</style></head><body>"
      + '<div class="wrap">' + $("#reportWrap").innerHTML + "</div></body></html>";
    const blob = new Blob([doc], { type: "text/html;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${lastReport.store.replace(/\s+/g, "-")}-${lastReport.periodKey}.html`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  // ---- অ্যাড অ্যানালাইসিস (পুরনো লজিক) ----
  async function loadAdsData() {
    const storeName = STORES.find((s) => s.id === currentStore)?.name || currentStore;
    const header = $("#storeHeader");
    header.innerHTML = "";
    const h = txt("h2", "", storeName);
    header.appendChild(h);
    const periodLabel = txt("p", "period-label", currentSub === "sales" ? "সেলস রিপোর্ট" : "অ্যাড অ্যানালাইসিস");
    header.appendChild(periodLabel);

    // Build query params
    let qs = `period=${currentPeriod}`;
    if (currentPeriod === "custom") {
      const from = $("#dateFrom").value;
      const to = $("#dateTo").value;
      qs = `period=custom&from=${from}&to=${to}`;
    }

    const endpoint = currentSub === "sales" ? "sales" : "ads";
    const analysisEndpoint = currentSub === "sales" ? "analysis/sales" : "analysis/ads";

    const statsEl = $("#storeStats");
    const analysisEl = $("#storeAnalysis");
    statsEl.innerHTML = "";
    analysisEl.innerHTML = "";

    try {
      const [dataR, analysisR] = await Promise.all([
        fetch(`/api/stores/${currentStore}/${endpoint}?${qs}`),
        fetch(`/api/stores/${currentStore}/${analysisEndpoint}?${qs}`),
      ]);
      const data = await dataR.json();
      const analysis = await analysisR.json();

      // Stats tiles
      if (currentSub === "sales") {
        renderSalesTiles(statsEl, data);
        renderSalesChart(data);
      } else {
        renderAdsTiles(statsEl, data);
        renderAdsChart(data);
      }

      // Analysis
      renderAnalysis(analysisEl, analysis);
    } catch (err) {
      statsEl.innerHTML = '<div class="stat-tile st-pink"><small>ত্রুটি</small><b>ডেটা লোড হয়নি</b></div>';
    }
  }

  function renderSalesTiles(container, data) {
    const tiles = [
      { label: "মোট অর্ডার", value: (data.orders || 0) + " টি", cls: "st-cyan" },
      { label: "মোট আয়", value: fmtBDT(data.revenue || 0), cls: "st-amber" },
      { label: "দিনের সংখ্যা", value: (data.days?.length || 0) + " দিন", cls: "st-green" },
      { label: "গড় অর্ডার/দিন", value: data.days?.length ? Math.round((data.orders || 0) / data.days.length) + " টি" : "—", cls: "st-pink" },
    ];
    tiles.forEach((t) => {
      const tile = el("div", `stat-tile ${t.cls}`);
      tile.appendChild(txt("small", "", t.label));
      tile.appendChild(txt("b", "", t.value));
      container.appendChild(tile);
    });
  }

  function renderAdsTiles(container, data) {
    const tiles = [
      { label: "মোট খরচ", value: fmtBDT(data.spend || 0), cls: "st-pink" },
      { label: "ইম্প্রেশন", value: fmt(data.impressions || 0), cls: "st-cyan" },
      { label: "ক্লিক", value: fmt(data.clicks || 0) + " টি", cls: "st-amber" },
      { label: "CTR", value: (data.ctr || 0) + "%", cls: "st-green" },
    ];
    tiles.forEach((t) => {
      const tile = el("div", `stat-tile ${t.cls}`);
      tile.appendChild(txt("small", "", t.label));
      tile.appendChild(txt("b", "", t.value));
      container.appendChild(tile);
    });
  }

  function renderSalesChart(data) {
    if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
    const canvas = $("#storeChart");
    if (!data.days || !data.days.length) return;

    chartInstance = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.days.map((d) => d.date.slice(5)),
        datasets: [
          {
            label: "অর্ডার",
            data: data.days.map((d) => d.orders),
            backgroundColor: COLORS.cyan + "99",
            borderColor: COLORS.cyan,
            borderWidth: 1,
            borderRadius: 4,
            yAxisID: "y",
          },
          {
            label: "আয় (৳)",
            data: data.days.map((d) => d.revenue),
            type: "line",
            borderColor: COLORS.amber,
            backgroundColor: COLORS.amber + "33",
            pointRadius: 3,
            tension: 0.3,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        ...chartOpts(""),
        scales: {
          x: { ticks: { color: "#b4c3dc" }, grid: { color: "#3d558233" } },
          y: { position: "left", ticks: { color: COLORS.cyan }, grid: { color: "#3d558233" }, title: { display: true, text: "অর্ডার", color: COLORS.cyan } },
          y1: { position: "right", ticks: { color: COLORS.amber }, grid: { drawOnChartArea: false }, title: { display: true, text: "আয় (৳)", color: COLORS.amber } },
        },
      },
    });
  }

  function renderAdsChart(data) {
    if (chartInstance) { chartInstance.destroy(); chartInstance = null; }
    const canvas = $("#storeChart");
    if (!data.days || !data.days.length) return;

    chartInstance = new Chart(canvas, {
      type: "bar",
      data: {
        labels: data.days.map((d) => d.date.slice(5)),
        datasets: [
          {
            label: "খরচ (৳)",
            data: data.days.map((d) => d.spend),
            backgroundColor: COLORS.pink + "99",
            borderColor: COLORS.pink,
            borderWidth: 1,
            borderRadius: 4,
            yAxisID: "y",
          },
          {
            label: "ক্লিক",
            data: data.days.map((d) => d.clicks),
            type: "line",
            borderColor: COLORS.cyan,
            backgroundColor: COLORS.cyan + "33",
            pointRadius: 3,
            tension: 0.3,
            yAxisID: "y1",
          },
        ],
      },
      options: {
        ...chartOpts(""),
        scales: {
          x: { ticks: { color: "#b4c3dc" }, grid: { color: "#3d558233" } },
          y: { position: "left", ticks: { color: COLORS.pink }, grid: { color: "#3d558233" }, title: { display: true, text: "খরচ (৳)", color: COLORS.pink } },
          y1: { position: "right", ticks: { color: COLORS.cyan }, grid: { drawOnChartArea: false }, title: { display: true, text: "ক্লিক", color: COLORS.cyan } },
        },
      },
    });
  }

  function chartOpts(title, compact) {
    return {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { labels: { color: "#eef3fb", font: { family: "Noto Sans Bengali" } } },
        title: title ? { display: true, text: title, color: "#eef3fb", font: { size: compact ? 13 : 15, family: "Noto Sans Bengali" } } : { display: false },
        tooltip: { backgroundColor: "#2a4068", titleColor: "#eef3fb", bodyColor: "#b4c3dc", borderColor: "#3d5582", borderWidth: 1 },
      },
      scales: compact ? {
        x: { ticks: { color: "#b4c3dc", font: { size: 10 } }, grid: { color: "#3d558233" } },
        y: { ticks: { color: "#b4c3dc", font: { size: 10 } }, grid: { color: "#3d558233" } },
      } : undefined,
    };
  }

  function renderAnalysis(container, analysis) {
    if (!analysis.items || !analysis.items.length) return;

    const h = txt("h3", "", currentSub === "sales" ? "সেলস বিশ্লেষণ" : "অ্যাড বিশ্লেষণ");
    container.appendChild(h);

    const list = el("div", "analysis-list");
    analysis.items.forEach((item) => {
      const isWarn = (item.title || "").includes("⚠");
      const card = el("div", isWarn ? "analysis-item warn" : "analysis-item");
      card.appendChild(txt("div", "a-title", item.title));
      card.appendChild(txt("div", "a-text", item.text));
      list.appendChild(card);
    });
    container.appendChild(list);

    if (analysis.note) {
      const note = txt("p", "setting-note", analysis.note);
      container.appendChild(note);
    }
  }

  // ======== SETTINGS ========
  async function loadSettings() {
    const grid = $("#settingsGrid");
    grid.innerHTML = "";

    try {
      const r = await fetch("/api/settings");
      const data = await r.json();

      // Per-store cards
      STORES.forEach((s) => {
        const storeData = data.stores?.[s.id] || {};
        const card = el("div", "setting-card enter");

        card.appendChild(txt("h3", "", s.name));

        // Shopify connection
        const shopifyConn = el("div", "connection");
        const shopifyDot = el("span", storeData.shopify_domain ? "st-dot st-on" : "st-dot st-off");
        shopifyConn.appendChild(txt("span", "st-label", "Shopify API:"));
        shopifyConn.appendChild(txt("span", "st-val", storeData.shopify_domain || "সংযুক্ত নয়"));
        shopifyConn.appendChild(shopifyDot);
        card.appendChild(shopifyConn);

        if (storeData.shopify_token_masked) {
          const tokenRow = el("div", "connection");
          tokenRow.appendChild(txt("span", "st-label", "টোকেন:"));
          tokenRow.appendChild(txt("span", "st-val", storeData.shopify_token_masked));
          card.appendChild(tokenRow);
        }

        // Meta connection
        const metaConn = el("div", "connection");
        const metaDot = el("span", storeData.meta_account ? "st-dot st-on" : "st-dot st-off");
        metaConn.appendChild(txt("span", "st-label", "Meta Ad:"));
        metaConn.appendChild(txt("span", "st-val", storeData.meta_account || "সংযুক্ত নয়"));
        metaConn.appendChild(metaDot);
        card.appendChild(metaConn);

        // Actions
        const actions = el("div", "conn-actions");
        const testBtn = el("button", "conn-btn test", "টেস্ট");
        testBtn.addEventListener("click", () => testStore(s.id));
        actions.appendChild(testBtn);
        card.appendChild(actions);

        grid.appendChild(card);
      });

      // Meta token
      const metaVal = $("#metaTokenVal");
      const metaDotGlobal = $("#metaTokenDot");
      if (data.meta_token_masked) {
        metaVal.textContent = data.meta_token_masked;
        metaDotGlobal.className = "st-dot st-on";
      } else {
        metaVal.textContent = "সেট করা নেই";
        metaDotGlobal.className = "st-dot st-off";
      }
    } catch (_) {
      grid.innerHTML = '<div class="setting-card"><h3>ত্রুটি</h3><p class="setting-note">সেটিংস লোড হয়নি। লাইভ মোডে আপনার PC-তে চালান।</p></div>';
    }
  }

  async function testStore(storeId) {
    try {
      const r = await fetch(`/api/stores/${storeId}/test/shopify`);
      const d = await r.json();
      alert(d.message || (d.ok ? "✓ সফল" : "✗ ব্যর্থ"));
    } catch (_) {
      alert("টেস্ট করা যায়নি। সার্ভার চালু আছে?");
    }
  }

  // ======== Boot ========
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
