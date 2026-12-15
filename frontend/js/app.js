// হোম পেজ: স্টোর কার্ড, সেলস/অ্যাড ট্যাব, সিঙ্ক বাটন।
(function () {
  "use strict";

  const storesEl = document.getElementById("stores");
  const template = document.getElementById("storeCardTemplate");
  const syncAllBtn = document.getElementById("syncAll");
  const todayEl = document.getElementById("today");

  const moneyFmt = (amount, currency) => {
    try {
      return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "BDT", maximumFractionDigits: 0 }).format(amount);
    } catch (_) {
      return String(amount);
    }
  };
  const numFmt = (n) => (n == null ? "—" : Number(n).toLocaleString("en-US"));

  function setUpdated(card) {
    card.querySelector("[data-updated]").textContent = "সর্বশেষ সিঙ্ক: " + new Date().toLocaleString("bn-BD");
  }

  function emptyState(panel, message) {
    panel.innerHTML = '<div class="empty"><span>' + message + "</span></div>";
  }

  function metric(label, value) {
    return '<div class="metric"><div class="label">' + label + '</div><div class="value">' + value + "</div></div>";
  }

  async function loadSales(store, panel) {
    panel.innerHTML = '<p class="muted">লোড হচ্ছে…</p>';
    try {
      const res = await fetch("/api/stores/" + store.id + "/sales");
      const data = await res.json();
      if (!data.connected) {
        return emptyState(panel, data.reason || "সেলস ডাটা নেই");
      }
      panel.innerHTML = '<div class="metrics">' +
        metric("অর্ডার", numFmt(data.orders)) +
        metric("আয়", moneyFmt(data.revenue, data.currency)) +
        "</div>" +
        '<p class="muted">' + data.period + "</p>";
    } catch (err) {
      emptyState(panel, "সার্ভারের সাথে যোগাযোগ হয়নি");
    }
  }

  async function loadAds(store, panel) {
    panel.innerHTML = '<p class="muted">লোড হচ্ছে…</p>';
    try {
      const res = await fetch("/api/stores/" + store.id + "/ads");
      const data = await res.json();
      if (!data.connected) {
        return emptyState(panel, data.reason || "অ্যাড ডাটা নেই");
      }
      const i = data.insights || {};
      const actions = i.actions || [];
      const purchases = actions.find((a) => a.action_type === "purchase");
      const roas = (i.purchase_roas && i.purchase_roas[0] && i.purchase_roas[0].value) || null;
      panel.innerHTML = '<div class="metrics">' +
        metric("খরচ", i.spend ? moneyFmt(Number(i.spend), "BDT") : "—") +
        metric("ইমপ্রেশন", numFmt(i.impressions)) +
        metric("ক্লিক", numFmt(i.clicks)) +
        metric("CTR", i.ctr ? Number(i.ctr).toFixed(2) + "%" : "—") +
        metric("ক্রয়", purchases ? numFmt(purchases.value) : "—") +
        metric("ROAS", roas ? Number(roas).toFixed(2) : "—") +
        "</div>" +
        '<p class="muted">' + data.period + "</p>";
    } catch (err) {
      emptyState(panel, "সার্ভারের সাথে যোগাযোগ হয়নি");
    }
  }

  function setStatus(card, store) {
    const el = card.querySelector("[data-status]");
    const bothOn = store.shopify.enabled && store.meta.enabled;
    const anyConfigured = store.shopify.configured || store.meta.configured;
    if (!store.shopify.enabled && !store.meta.enabled) {
      el.textContent = "বন্ধ";
      el.className = "status off";
    } else if (bothOn && store.shopify.configured && store.meta.configured) {
      el.textContent = "কানেক্টেড";
      el.className = "status on";
    } else if (!anyConfigured) {
      el.textContent = "টোকেন নেই";
      el.className = "status warn";
    } else {
      el.textContent = "আংশিক";
      el.className = "status warn";
    }
  }

  async function refreshCard(card, store) {
    setStatus(card, store);
    const salesPanel = card.querySelector('[data-panel="sales"]');
    const adsPanel = card.querySelector('[data-panel="ads"]');
    await Promise.all([loadSales(store, salesPanel), loadAds(store, adsPanel)]);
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

  let currentStores = [];

  function render(stores) {
    currentStores = stores;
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
