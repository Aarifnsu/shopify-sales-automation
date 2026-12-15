// হোম পেজ: মোড ব্যাজ, টোকেন-সতর্কবার্তা, স্টোর কার্ড, সেলস/অ্যাড ট্যাব।
(function () {
  "use strict";

  const storesEl = document.getElementById("stores");
  const template = document.getElementById("storeCardTemplate");
  const syncAllBtn = document.getElementById("syncAll");
  const todayEl = document.getElementById("today");
  const modeEl = document.getElementById("modeBadge");
  const noticesEl = document.getElementById("notices");

  const moneyFmt = (amount, currency) => {
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "BDT", maximumFractionDigits: 0 }).format(amount);
    } catch (_) {
      return String(amount);
    }
  };
  const numFmt = (n) => (n == null || n === "" ? "—" : Number(n).toLocaleString("en-US"));

  function setUpdated(card) {
    card.querySelector("[data-updated]").textContent = "সর্বশেষ সিঙ্ক: " + new Date().toLocaleString("bn-BD");
  }

  function message(panel, text, cls) {
    panel.innerHTML = '<div class="empty ' + (cls || "") + '"><span></span></div>';
    panel.querySelector("span").textContent = text;
  }

  // ডাটা বসানোর জন্য textContent ব্যবহার করা হয়; সার্ভারের টেক্সট সরাসরি HTML হিসেবে বসে না।
  function fillMetrics(panel, items, period, demo) {
    panel.innerHTML = '<div class="metrics"></div><p class="muted foot-line"></p>';
    const box = panel.querySelector(".metrics");
    items.forEach(([label, value]) => {
      const wrap = document.createElement("div");
      wrap.className = "metric";
      const l = document.createElement("div");
      l.className = "label";
      l.textContent = label;
      const v = document.createElement("div");
      v.className = "value";
      v.textContent = value;
      wrap.append(l, v);
      box.appendChild(wrap);
    });
    panel.querySelector(".foot-line").textContent = period + (demo ? " · ডেমো ডাটা" : "");
  }

  async function loadSales(store, panel) {
    message(panel, "লোড হচ্ছে…", "");
    try {
      const res = await fetch("/api/stores/" + store.id + "/sales");
      const data = await res.json();
      if (!data.connected) return message(panel, data.reason || "সেলস ডাটা নেই", data.state === "fail" ? "bad" : "");
      fillMetrics(panel, [
        ["অর্ডার", numFmt(data.orders)],
        ["আয়", moneyFmt(data.revenue, data.currency)],
      ], data.period, data.demo);
    } catch (err) {
      message(panel, "সার্ভারের সাথে যোগাযোগ হয়নি", "bad");
    }
  }

  async function loadAds(store, panel) {
    message(panel, "লোড হচ্ছে…", "");
    try {
      const res = await fetch("/api/stores/" + store.id + "/ads");
      const data = await res.json();
      if (!data.connected) return message(panel, data.reason || "অ্যাড ডাটা নেই", data.state === "fail" ? "bad" : "");
      const i = data.insights || {};
      const purchases = (i.actions || []).find((a) => a.action_type === "purchase");
      const roas = (i.purchase_roas && i.purchase_roas[0] && i.purchase_roas[0].value) || null;
      fillMetrics(panel, [
        ["খরচ", i.spend ? moneyFmt(Number(i.spend), "BDT") : "—"],
        ["ইমপ্রেশন", numFmt(i.impressions)],
        ["ক্লিক", numFmt(i.clicks)],
        ["CTR", i.ctr ? Number(i.ctr).toFixed(2) + "%" : "—"],
        ["ক্রয়", purchases ? numFmt(purchases.value) : "—"],
        ["ROAS", roas ? Number(roas).toFixed(2) : "—"],
      ], data.period, data.demo);
    } catch (err) {
      message(panel, "সার্ভারের সাথে যোগাযোগ হয়নি", "bad");
    }
  }

  // state মান: off | demo | missing | unknown | ok | fail
  const STATUS_TEXT = {
    off: ["বন্ধ", "off"],
    demo: ["ডেমো", "demo"],
    missing: ["টোকেন নেই", "warn"],
    unknown: ["যাচাই হয়নি", "warn"],
    ok: ["কানেক্টেড", "on"],
    fail: ["কাজ করছে না", "bad"],
  };

  function setStatus(card, store) {
    const el = card.querySelector("[data-status]");
    const states = [store.shopify.state, store.meta.state];
    let key;
    if (states.every((s) => s === "off")) key = "off";
    else if (states.includes("fail")) key = "fail";
    else if (states.includes("missing")) key = "missing";
    else if (states.includes("unknown")) key = "unknown";
    else if (states.includes("demo")) key = "demo";
    else key = "ok";
    const [text, cls] = STATUS_TEXT[key];
    el.textContent = text;
    el.className = "status " + cls;
  }

  async function refreshCard(card, store) {
    setStatus(card, store);
    await Promise.all([
      loadSales(store, card.querySelector('[data-panel="sales"]')),
      loadAds(store, card.querySelector('[data-panel="ads"]')),
    ]);
    setUpdated(card);
  }

  function bindTabs(card) {
    card.querySelectorAll(".tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        card.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
        const name = tab.dataset.tab;
        card.querySelectorAll(".panel").forEach((p) => p.classList.toggle("hidden", p.dataset.panel !== name));
      });
    });
  }

  function renderNotices(items) {
    noticesEl.innerHTML = "";
    if (!items.length) return;
    items.forEach((item) => {
      const box = document.createElement("div");
      box.className = "notice";
      const text = document.createElement("span");
      text.textContent = item.text;
      const link = document.createElement("a");
      link.className = "btn small";
      link.href = "/settings";
      link.textContent = "সেটিংসে যান";
      box.append(text, link);
      noticesEl.appendChild(box);
    });
  }

  async function loadNotices() {
    try {
      const res = await fetch("/api/notifications");
      renderNotices(await res.json());
    } catch (_) {
      noticesEl.innerHTML = "";
    }
  }

  async function loadMode() {
    try {
      const res = await fetch("/api/mode");
      const { mode } = await res.json();
      modeEl.textContent = mode === "live" ? "লাইভ ডাটা" : "ডেমো মোড (নকল ডাটা)";
      modeEl.className = "mode-badge " + (mode === "live" ? "live" : "demo");
    } catch (_) {
      modeEl.textContent = "";
    }
  }

  function render(stores) {
    storesEl.innerHTML = "";
    stores.forEach((store) => {
      const node = template.content.firstElementChild.cloneNode(true);
      node.dataset.store = store.id;
      node.querySelector(".store-name").textContent = store.name;
      bindTabs(node);
      storesEl.appendChild(node);
      refreshCard(node, store);
    });
  }

  async function init() {
    todayEl.textContent = new Date().toLocaleDateString("bn-BD", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    loadMode();
    loadNotices();
    try {
      const res = await fetch("/api/stores");
      render(await res.json());
    } catch (err) {
      storesEl.innerHTML = '<p class="muted">স্টোরের তালিকা লোড করা যায়নি।</p>';
    }
  }

  syncAllBtn.addEventListener("click", async () => {
    syncAllBtn.disabled = true;
    syncAllBtn.textContent = "সিঙ্ক হচ্ছে…";
    await init();
    syncAllBtn.disabled = false;
    syncAllBtn.textContent = "সব স্টোর সিঙ্ক";
  });

  init();
})();
