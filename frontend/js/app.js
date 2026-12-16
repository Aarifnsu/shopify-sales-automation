// হোম পেজ: মোড ব্যাজ, টোকেন-সতর্কবার্তা, প্রতিটি স্টোর বাটনের নিচে সংযোগের অবস্থা।
(function () {
  "use strict";

  const modeEl = document.getElementById("modeBadge");
  const noticesEl = document.getElementById("notices");
  const todayEl = document.getElementById("today");

  // দুটি কানেকশনের অবস্থা মিলিয়ে একটি ছোট লেবেল
  function summarize(store) {
    const states = [store.shopify.state, store.meta.state];
    if (states.every((s) => s === "off")) return "সব বন্ধ";
    if (states.includes("fail")) return "সমস্যা আছে";
    if (states.includes("missing")) return "সেটআপ বাকি";
    if (states.includes("unknown")) return "যাচাই বাকি";
    if (states.includes("demo")) return "ডেমো ডেটা";
    return "সংযুক্ত";
  }

  function renderNotices(items) {
    noticesEl.innerHTML = "";
    items.forEach((item) => {
      const box = document.createElement("div");
      box.className = "notice";
      const text = document.createElement("span");
      text.textContent = item.text;
      const link = document.createElement("a");
      link.className = "btn small";
      link.href = "settings.html";
      link.textContent = "সেটিংসে যান";
      box.append(text, link);
      noticesEl.appendChild(box);
    });
  }

  async function init() {
    todayEl.textContent = new Date().toLocaleDateString("bn-BD", { weekday: "long", year: "numeric", month: "long", day: "numeric" });

    try {
      const { mode } = await (await fetch("/api/mode")).json();
      modeEl.textContent = mode === "live" ? "লাইভ ডাটা" : "ডেমো মোড (নকল ডাটা)";
      modeEl.className = "mode-badge " + (mode === "live" ? "live" : "demo");
    } catch (_) {
      modeEl.textContent = "";
    }

    try {
      renderNotices(await (await fetch("/api/notifications")).json());
    } catch (_) {
      noticesEl.innerHTML = "";
    }

    try {
      const stores = await (await fetch("/api/stores")).json();
      stores.forEach((store) => {
        const el = document.querySelector('[data-status-for="' + store.id + '"]');
        if (el) el.textContent = summarize(store);
      });
    } catch (_) {
      document.querySelectorAll("[data-status-for]").forEach((el) => { el.textContent = "লোড করা যায়নি"; });
    }
  }

  init();
})();
