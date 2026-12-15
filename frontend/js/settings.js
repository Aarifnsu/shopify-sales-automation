// সেটিংস পেজ: প্রতি স্টোরের Shopify ও Meta কানেকশন চালু/বন্ধ।
(function () {
  "use strict";

  const listEl = document.getElementById("settingsList");

  const LABELS = { shopify: "Shopify সেলস", meta: "Meta অ্যাড" };

  function row(store, flags) {
    const wrap = document.createElement("div");
    wrap.className = "setting-row";
    const title = document.createElement("strong");
    title.textContent = store.name;

    const toggles = document.createElement("div");
    toggles.className = "toggles";

    ["shopify", "meta"].forEach((key) => {
      const label = document.createElement("label");
      label.className = "toggle";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.checked = !!flags[key];
      input.addEventListener("change", () => save(store.id, key, input));
      label.appendChild(input);
      label.appendChild(document.createTextNode(LABELS[key]));
      toggles.appendChild(label);
    });

    wrap.appendChild(title);
    wrap.appendChild(toggles);
    return wrap;
  }

  async function save(storeId, key, input) {
    const body = {};
    body[storeId] = { [key]: input.checked };
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error("save failed");
    } catch (err) {
      input.checked = !input.checked;
      alert("সেভ করা যায়নি। সার্ভার চলছে কিনা দেখুন।");
    }
  }

  async function init() {
    try {
      const [storesRes, settingsRes] = await Promise.all([
        fetch("/api/stores"),
        fetch("/api/settings"),
      ]);
      const stores = await storesRes.json();
      const settings = await settingsRes.json();
      listEl.innerHTML = "";
      stores.forEach((store) => listEl.appendChild(row(store, settings[store.id] || {})));
    } catch (err) {
      listEl.innerHTML = '<p class="muted">সেটিংস লোড করা যায়নি।</p>';
    }
  }

  init();
})();
