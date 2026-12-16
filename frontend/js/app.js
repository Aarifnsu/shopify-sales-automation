// একটাই পাতা। উপরের বাটনে ক্লিক করলে শুধু সেকশন বদলায়, পেজ রিলোড হয় না।
// ঠিকানা (#/home, #/store/<id>/sales, #/settings) দিয়ে রুট চেনা হয়, তাই ব্রাউজারের ব্যাক বাটনও কাজ করে।
// সব লেখা textContent দিয়ে বসে, HTML হিসেবে নয়।
(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const PERIODS = [["daily", "আজ"], ["weekly", "গত ৭ দিন"], ["monthly", "গত ৩০ দিন"], ["custom", "কাস্টম"]];
  const KINDS = [["sales", "সেলস রিপোর্ট"], ["ads", "অ্যাড অ্যানালাইসিস"]];
  const C = { accent: "#5b7fb8", cyan: "#7fd1ff", amber: "#ffc857", green: "#9ee6a0", pink: "#ff8fa3", ink: "#dbe6f7", grid: "#3d5582" };

  const state = { stores: [], period: "weekly", from: "", to: "", route: { view: "home" }, charts: {}, mode: "" };

  // ---------- ছোট সাহায্যকারী ----------
  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  const num = (n) => Number(n || 0).toLocaleString("en-US");
  const money = (n, cur) => (cur === "BDT" || !cur ? "৳ " : "") + Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 0 }) + (cur && cur !== "BDT" ? " " + cur : "");

  async function api(url, opts) {
    const r = await fetch(url, opts);
    return r.json();
  }

  function setMessage(text, cls) {
    const m = $("message");
    m.className = "message " + (cls || "");
    m.textContent = text;
  }
  function clearMessage() {
    $("message").className = "message hidden";
    $("message").textContent = "";
  }

  function periodQuery() {
    const q = new URLSearchParams({ period: state.period });
    if (state.period === "custom") { q.set("from", state.from); q.set("to", state.to); }
    return q.toString();
  }
  function customReady() {
    return state.period !== "custom" || (state.from && state.to);
  }

  // স্টোরের অবস্থা থেকে একটি ছোট লেবেল ও রঙ
  function statusPill(enabled, st) {
    if (!enabled) return ["বিচ্ছিন্ন", "off"];
    switch (st) {
      case "ok": return ["সংযুক্ত", "on"];
      case "demo": return ["ডেমো ডেটা", "demo"];
      case "fail": return ["সমস্যা আছে", "bad"];
      case "missing": return ["সেটআপ বাকি", "warn"];
      default: return ["যাচাই বাকি", "warn"];
    }
  }
  function storeSummary(store) {
    const states = [store.shopify.state, store.meta.state];
    if (!store.shopify.enabled && !store.meta.enabled) return ["সব বন্ধ", "off"];
    if (states.includes("fail")) return ["সমস্যা আছে", "bad"];
    if (states.includes("missing")) return ["সেটআপ বাকি", "warn"];
    if (states.includes("unknown")) return ["যাচাই বাকি", "warn"];
    if (states.includes("demo")) return ["ডেমো ডেটা", "demo"];
    return ["সংযুক্ত", "on"];
  }

  // ---------- চার্ট ----------
  function drawChart(key, canvas, config) {
    if (!window.Chart || !canvas) return;
    if (state.charts[key]) state.charts[key].destroy();
    config.options = Object.assign({
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: C.ink } } },
      scales: {
        x: { ticks: { color: "#b4c3dc" }, grid: { color: C.grid } },
        y: { ticks: { color: "#b4c3dc" }, grid: { color: C.grid }, beginAtZero: true },
      },
    }, config.options || {});
    state.charts[key] = new Chart(canvas, config);
  }

  // ---------- মেনু, সাব-বার, সময়কাল ----------
  function buildMenu() {
    const bar = $("mainBar");
    bar.innerHTML = "";
    const add = (label, hash, cls) => {
      const b = el("button", "menu-btn " + (cls || ""), label);
      b.type = "button";
      b.dataset.hash = hash;
      b.addEventListener("click", () => go(hash));
      bar.appendChild(b);
    };
    add("হোম", "#/home");
    state.stores.forEach((s) => add(s.name, "#/store/" + s.id + "/sales"));
    add("সেটিংস", "#/settings", "settings");
  }

  function buildPeriod() {
    const box = $("periodButtons");
    box.innerHTML = "";
    PERIODS.forEach(([key, label]) => {
      const b = el("button", "period-btn", label);
      b.type = "button";
      b.dataset.period = key;
      b.addEventListener("click", () => {
        state.period = key;
        $("customRange").classList.toggle("hidden", key !== "custom");
        markPeriod();
        if (key !== "custom") loadCurrent();
      });
      box.appendChild(b);
    });
    $("applyCustom").addEventListener("click", () => {
      state.from = $("fromDate").value;
      state.to = $("toDate").value;
      loadCurrent();
    });
  }

  function markPeriod() {
    document.querySelectorAll(".period-btn").forEach((b) => b.classList.toggle("active", b.dataset.period === state.period));
  }

  function markMenu() {
    const r = state.route;
    document.querySelectorAll(".menu-btn").forEach((b) => {
      const h = b.dataset.hash;
      const active = (r.view === "home" && h === "#/home") ||
        (r.view === "settings" && h === "#/settings") ||
        (r.view === "store" && h === "#/store/" + r.id + "/sales");
      b.classList.toggle("active", active);
    });
  }

  function buildSub(storeId, kind) {
    const bar = $("subBar");
    bar.innerHTML = "";
    KINDS.forEach(([key, label]) => {
      const b = el("button", "sub-btn" + (key === kind ? " active" : ""), label);
      b.type = "button";
      b.addEventListener("click", () => go("#/store/" + storeId + "/" + key));
      bar.appendChild(b);
    });
  }

  // ---------- রুট ----------
  function parseHash() {
    const parts = (location.hash || "").replace(/^#\/?/, "").split("/");
    if (parts[0] === "store" && parts[1]) {
      return { view: "store", id: parts[1], kind: parts[2] === "ads" ? "ads" : "sales" };
    }
    if (parts[0] === "settings") return { view: "settings" };
    return { view: "home" };
  }

  function go(hash) {
    if (location.hash === hash) route();
    else location.hash = hash;
  }

  function show(viewId) {
    ["view-home", "view-store", "view-settings"].forEach((id) => $(id).classList.toggle("hidden", id !== viewId));
  }

  function route() {
    clearMessage();
    state.route = parseHash();
    const r = state.route;
    markMenu();
    if (r.view === "settings") {
      show("view-settings");
      $("subBar").classList.add("hidden");
      $("periodBar").classList.add("hidden");
      loadSettings();
      return;
    }
    $("periodBar").classList.remove("hidden");
    markPeriod();
    if (r.view === "store") {
      const store = state.stores.find((s) => s.id === r.id);
      if (!store) { show("view-home"); setMessage("এই স্টোর পাওয়া যায়নি", "bad"); return; }
      show("view-store");
      buildSub(r.id, r.kind);
      $("subBar").classList.remove("hidden");
      $("storeTitle").textContent = store.name;
      document.title = store.name + " · Sales Automation";
      loadCurrent();
      return;
    }
    show("view-home");
    $("subBar").classList.add("hidden");
    document.title = "Shopify Sales Automation";
    loadCurrent();
  }

  function loadCurrent() {
    if (!customReady()) { setMessage("শুরু ও শেষ, দুটি তারিখই বাছাই করুন", "warn"); return; }
    clearMessage();
    const r = state.route;
    if (r.view === "store") loadStore(r.id, r.kind);
    else if (r.view === "home") loadHome();
  }

  // ---------- হোম: প্রতিটি স্টোরের সারাংশ সেকশন ----------
  function metricTile(label, value) {
    const t = el("div", "metric");
    t.append(el("div", "label", label), el("div", "value", value));
    return t;
  }

  function buildHomeSkeleton() {
    const grid = $("homeGrid");
    grid.innerHTML = "";
    state.stores.forEach((s) => {
      const card = el("section", "card store-card");
      card.dataset.store = s.id;
      const head = el("div", "store-card-head");
      const title = el("h2", "", s.name);
      const pill = el("span", "status", "");
      pill.dataset.pill = s.id;
      const open = el("button", "btn small", "খুলুন →");
      open.type = "button";
      open.addEventListener("click", () => go("#/store/" + s.id + "/sales"));
      head.append(title, pill, open);
      const tiles = el("div", "metrics");
      tiles.dataset.tiles = s.id;
      const chartBox = el("div", "chart-box small");
      const canvas = el("canvas");
      canvas.id = "home-chart-" + s.id;
      chartBox.appendChild(canvas);
      card.append(head, tiles, chartBox);
      grid.appendChild(card);
    });
  }

  async function loadHome() {
    buildHomeSkeleton();
    const q = periodQuery();
    const storesStatus = await api("/api/stores").catch(() => []);
    storesStatus.forEach((st) => {
      const pill = document.querySelector('[data-pill="' + st.id + '"]');
      if (pill) {
        const [text, cls] = storeSummary(st);
        pill.textContent = text;
        pill.className = "status " + cls;
      }
    });
    await Promise.all(state.stores.map(async (s) => {
      const tiles = document.querySelector('[data-tiles="' + s.id + '"]');
      try {
        const [sales, ads] = await Promise.all([
          api("/api/stores/" + s.id + "/sales?" + q),
          api("/api/stores/" + s.id + "/ads?" + q),
        ]);
        if (!sales.connected || !ads.connected) {
          tiles.innerHTML = "";
          tiles.appendChild(el("p", "muted", sales.reason || ads.reason || "ডেটা পাওয়া যায়নি। সেটিংসে কানেকশন দিন।"));
          return;
        }
        const avg = sales.orders ? Math.round(sales.revenue / sales.orders) : 0;
        tiles.innerHTML = "";
        tiles.append(
          metricTile("অর্ডার", num(sales.orders)),
          metricTile("আয়", money(sales.revenue, sales.currency)),
          metricTile("গড় অর্ডার", money(avg, sales.currency)),
          metricTile("বিজ্ঞাপন খরচ", money(ads.spend, ads.currency)),
          metricTile("ক্রয় (Meta)", num(ads.purchases)),
          metricTile("CTR", ads.ctr + "%")
        );
        drawChart("home-" + s.id, $("home-chart-" + s.id), {
          type: "bar",
          data: {
            labels: sales.days.map((d) => d.date.slice(5)),
            datasets: [{ label: "অর্ডার", data: sales.days.map((d) => d.orders), backgroundColor: C.accent }],
          },
          options: { plugins: { legend: { display: false } } },
        });
      } catch (err) {
        tiles.innerHTML = "";
        tiles.appendChild(el("p", "muted", "সার্ভারের সাথে যোগাযোগ হয়নি"));
      }
    }));
  }

  // ---------- স্টোর ভিউ: সেলস বা অ্যাড ----------
  function fillTable(headers, rows) {
    const head = $("daysHead"), body = $("daysBody");
    head.innerHTML = "";
    body.innerHTML = "";
    const htr = el("tr");
    headers.forEach((h) => htr.appendChild(el("th", "", h)));
    head.appendChild(htr);
    rows.forEach((cells) => {
      const tr = el("tr");
      cells.forEach((c) => tr.appendChild(el("td", "", c)));
      body.appendChild(tr);
    });
  }

  async function loadStore(storeId, kind) {
    const q = periodQuery();
    const metrics = $("storeMetrics");
    metrics.innerHTML = "";
    $("analysisList").innerHTML = "";
    $("analysisNote").textContent = "";
    $("rangeLabel").textContent = "";
    fillTable([], []);
    try {
      const [data, analysis] = await Promise.all([
        api("/api/stores/" + storeId + "/" + kind + "?" + q),
        api("/api/stores/" + storeId + "/analysis/" + kind + "?" + q),
      ]);
      if (!data.connected) {
        setMessage(data.reason || "ডেটা পাওয়া যায়নি। সেটিংসে কানেকশন দিন।", data.state === "fail" ? "bad" : "warn");
        return;
      }
      $("rangeLabel").textContent = (data.period || "") + " · " + data.start + (data.end !== data.start ? " থেকে " + data.end : "") + (data.demo ? " · ডেমো ডেটা" : " · লাইভ ডেটা");

      const canvasKey = "store";
      if (kind === "sales") {
        const avg = data.orders ? Math.round(data.revenue / data.orders) : 0;
        metrics.append(metricTile("মোট অর্ডার", num(data.orders)), metricTile("মোট আয়", money(data.revenue, data.currency)), metricTile("গড় অর্ডার", money(avg, data.currency)));
        $("chartTitle").textContent = "দিনভিত্তিক অর্ডার";
        drawChart(canvasKey, $("storeChart"), {
          type: "bar",
          data: { labels: data.days.map((d) => d.date.slice(5)), datasets: [{ label: "অর্ডার", data: data.days.map((d) => d.orders), backgroundColor: C.accent }] },
          options: { plugins: { legend: { display: false } } },
        });
        fillTable(["তারিখ", "অর্ডার", "আয়"], data.days.map((x) => [x.date, num(x.orders), money(x.revenue, data.currency)]));
      } else {
        const cpp = data.purchases ? Math.round(data.spend / data.purchases) : 0;
        metrics.append(
          metricTile("মোট খরচ", money(data.spend, data.currency)),
          metricTile("ক্লিক", num(data.clicks)),
          metricTile("CTR", data.ctr + "%"),
          metricTile("ক্রয়", num(data.purchases)),
          metricTile("প্রতি ক্রয়ে খরচ", money(cpp, data.currency))
        );
        $("chartTitle").textContent = "দিনভিত্তিক খরচ ও ক্রয়";
        drawChart(canvasKey, $("storeChart"), {
          type: "bar",
          data: {
            labels: data.days.map((d) => d.date.slice(5)),
            datasets: [
              { label: "খরচ", data: data.days.map((d) => d.spend), backgroundColor: C.accent },
              { label: "ক্রয়", data: data.days.map((d) => d.purchases), type: "line", borderColor: C.green, backgroundColor: C.green, yAxisID: "y" },
            ],
          },
        });
        fillTable(["তারিখ", "খরচ", "ক্লিক", "ক্রয়"], data.days.map((x) => [x.date, money(x.spend, data.currency), num(x.clicks), num(x.purchases)]));
      }

      const list = $("analysisList");
      (analysis.items || []).forEach((item) => {
        const li = el("li", "analysis-item");
        li.append(el("strong", "", item.title), el("span", "", item.text));
        list.appendChild(li);
      });
      $("analysisNote").textContent = analysis.note || "";
    } catch (err) {
      setMessage("সার্ভারের সাথে যোগাযোগ হয়নি", "bad");
    }
  }

  // ---------- সেটিংস ----------
  function setResult(node, ok, text) {
    node.className = "result " + (ok ? "good" : "bad");
    node.textContent = text;
  }

  function connectionCard(storeId, kind, title, conn, fields) {
    const card = el("div", "connection");
    const head = el("div", "conn-head");
    head.append(el("strong", "", title));
    const [text, cls] = statusPill(conn.enabled, conn.state);
    head.append(el("span", "status " + cls, text));
    const result = el("div", "result");
    const toggle = el("button", "btn " + (conn.enabled ? "" : "primary"), conn.enabled ? "বিচ্ছিন্ন করুন" : "সংযুক্ত করুন");
    toggle.type = "button";
    toggle.addEventListener("click", async () => {
      await api("/api/settings/store/" + storeId, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ [kind + "_enabled"]: !conn.enabled }) });
      loadSettings();
    });
    const test = el("button", "btn", "টেস্ট");
    test.type = "button";
    test.addEventListener("click", async () => {
      setResult(result, true, "যাচাই হচ্ছে…");
      const r = await api("/api/stores/" + storeId + "/test/" + kind, { method: "POST" });
      setResult(result, !!r.ok, r.message);
    });
    const row = el("div", "btn-row");
    row.append(toggle, test);
    card.append(head, ...fields, row, result);
    return card;
  }

  function textField(label, input) {
    const w = el("label", "field");
    w.append(el("span", "", label), input);
    return w;
  }
  function textInput(placeholder, type) {
    const i = el("input");
    i.type = type || "text";
    i.autocomplete = "off";
    i.spellcheck = false;
    i.placeholder = placeholder;
    return i;
  }

  function storeSettingsBlock(id, s, states) {
    const block = el("section", "setting-block");
    block.append(el("h2", "", s.name));

    const acc = textInput("act_1234567890");
    acc.value = s.meta_account || "";
    const metaRes = el("div", "result");
    const metaSave = el("button", "btn", "অ্যাকাউন্ট ID সেভ");
    metaSave.type = "button";
    metaSave.addEventListener("click", async () => {
      await api("/api/settings/store/" + id, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ meta_account: acc.value }) });
      setResult(metaRes, true, "সেভ হয়েছে। এখন টেস্ট করুন।");
    });
    const metaRow = el("div", "btn-row");
    metaRow.append(metaSave);
    const fb = connectionCard(id, "meta", "Facebook (Meta অ্যাড)", { enabled: s.meta_enabled, state: states.meta },
      [textField("Facebook অ্যাড অ্যাকাউন্ট ID", acc), metaRow]);
    fb.append(metaRes);

    const domain = textInput("example.myshopify.com");
    domain.value = s.shopify_domain || "";
    const token = textInput("বর্তমান: " + (s.shopify_token_masked || "নেই"), "password");
    const shopRes = el("div", "result");
    const shopSave = el("button", "btn", "ডোমেইন ও টোকেন সেভ");
    shopSave.type = "button";
    shopSave.addEventListener("click", async () => {
      const body = { shopify_domain: domain.value };
      if (token.value.trim()) body.shopify_token = token.value;
      await api("/api/settings/store/" + id, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      token.value = "";
      setResult(shopRes, true, "সেভ হয়েছে। এখন টেস্ট করুন।");
    });
    const shopRow = el("div", "btn-row");
    shopRow.append(shopSave);
    const sh = connectionCard(id, "shopify", "Shopify", { enabled: s.shopify_enabled, state: states.shopify },
      [el("div", "form-row"), shopRow]);
    const row = sh.querySelector(".form-row");
    row.append(textField("ডোমেইন", domain), textField("Admin API টোকেন", token));
    sh.append(shopRes);

    block.append(fb, sh);
    return block;
  }

  async function loadSettings() {
    const list = $("settingsList");
    try {
      const [settings, stores] = await Promise.all([api("/api/settings"), api("/api/stores")]);
      $("metaBox").querySelector("[data-meta-masked]").textContent = settings.meta_token_masked || "নেই";
      const byId = {};
      stores.forEach((st) => { byId[st.id] = { shopify: st.shopify.state, meta: st.meta.state }; });
      list.innerHTML = "";
      stores.forEach((st) => {
        const s = settings.stores[st.id];
        if (s) list.appendChild(storeSettingsBlock(st.id, s, byId[st.id]));
      });
    } catch (err) {
      list.innerHTML = "";
      list.appendChild(el("p", "muted", "সেটিংস লোড করা যায়নি।"));
    }
  }

  function wireMeta() {
    const box = $("metaBox");
    const input = box.querySelector("[data-meta-input]");
    const masked = box.querySelector("[data-meta-masked]");
    const res = box.querySelector("[data-meta-result]");
    box.querySelector("[data-meta-save]").addEventListener("click", async () => {
      const token = input.value.trim();
      if (!token) return setResult(res, false, "টোকেন লিখুন।");
      const r = await api("/api/settings/meta-token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
      input.value = "";
      masked.textContent = r.meta_token_masked || "নেই";
      setResult(res, true, "সেভ হয়েছে। প্রতি স্টোরে টেস্ট করুন।");
    });
    box.querySelector("[data-meta-clear]").addEventListener("click", async () => {
      const r = await api("/api/settings/meta-token", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clear: true }) });
      masked.textContent = r.meta_token_masked || "নেই";
      setResult(res, true, "Meta টোকেন মুছে ফেলা হয়েছে।");
    });
  }

  // ---------- শুরু ----------
  async function init() {
    $("today").textContent = new Date().toLocaleDateString("bn-BD", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    try {
      const { mode } = await api("/api/mode");
      state.mode = mode;
      $("modeBadge").textContent = mode === "live" ? "লাইভ ডেটা" : "ডেমো মোড (নকল ডেটা)";
      $("modeBadge").className = "mode-badge " + (mode === "live" ? "live" : "demo");
    } catch (_) { /* মোড না পেলে ব্যাজ খালি থাকবে */ }

    try {
      const notes = await api("/api/notifications");
      const box = $("notices");
      box.innerHTML = "";
      notes.forEach((n) => {
        const b = el("div", "notice");
        b.append(el("span", "", n.text));
        box.appendChild(b);
      });
    } catch (_) { /* নোটিশ না এলেও চলবে */ }

    try {
      state.stores = await api("/api/stores");
    } catch (_) {
      setMessage("সার্ভারের সাথে যোগাযোগ হয়নি", "bad");
      return;
    }
    wireMeta();
    buildMenu();
    buildPeriod();
    window.addEventListener("hashchange", route);
    route();
  }

  init();
})();
