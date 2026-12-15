// সেটিংস পেজ: Meta টোকেন, প্রতি স্টোরের Shopify/Meta ডোমেইন-টোকেন-অ্যাকাউন্ট, চালু/বন্ধ, টেস্ট।
// টোকেন ইনপুট কখনো প্রিফিল হয় না; সেভের পর খালি হয়ে যায়। সার্ভার শুধু মাস্ক করা মান ফেরত দেয়।
(function () {
  "use strict";

  const listEl = document.getElementById("settingsList");
  const metaBox = document.getElementById("metaBox");
  const metaMasked = metaBox.querySelector("[data-meta-masked]");
  const metaInput = metaBox.querySelector("[data-meta-input]");
  const metaResult = metaBox.querySelector("[data-meta-result]");

  const LABELS = { shopify: "Shopify সেলস", meta: "Meta অ্যাড" };

  async function api(path, method, body) {
    const res = await fetch(path, {
      method: method || "GET",
      headers: { "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    return res.json();
  }

  function setResult(el, ok, text) {
    el.className = "result " + (ok ? "good" : "bad");
    el.textContent = text;
  }

  function button(text, cls, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn " + (cls || "");
    b.textContent = text;
    b.addEventListener("click", onClick);
    return b;
  }

  function field(labelText, input) {
    const wrap = document.createElement("label");
    wrap.className = "field";
    const span = document.createElement("span");
    span.textContent = labelText;
    wrap.append(span, input);
    return wrap;
  }

  function textInput(placeholder, type) {
    const i = document.createElement("input");
    i.type = type || "text";
    i.autocomplete = "off";
    i.spellcheck = false;
    i.placeholder = placeholder;
    return i;
  }

  function storeBlock(id, s) {
    const block = document.createElement("section");
    block.className = "setting-block";
    block.dataset.store = id;

    const head = document.createElement("h2");
    head.textContent = s.name;

    // Shopify অংশ
    const shopDomain = textInput("example.myshopify.com");
    shopDomain.value = s.shopify_domain || "";
    const shopToken = textInput("বর্তমান: " + (s.shopify_token_masked || "নেই"), "password");
    const shopResult = document.createElement("div");
    shopResult.className = "result";
    const shopSave = button("সেভ", "primary", async () => {
      const body = { shopify_domain: shopDomain.value };
      if (shopToken.value.trim()) body.shopify_token = shopToken.value;
      await api("/api/settings/store/" + id, "POST", body);
      shopToken.value = "";
      setResult(shopResult, true, "সেভ হয়েছে। এখন টেস্ট করুন।");
    });
    const shopClear = button("মুছুন", "", async () => {
      await api("/api/settings/store/" + id, "POST", { clear: ["shopify_domain", "shopify_token"] });
      setResult(shopResult, true, "Shopify তথ্য মুছে ফেলা হয়েছে।");
    });
    const shopTest = button("টেস্ট", "", async () => {
      setResult(shopResult, true, "যাচাই হচ্ছে…");
      const r = await api("/api/stores/" + id + "/test/shopify", "POST");
      setResult(shopResult, r.ok, r.message);
    });
    const shopTog = toggle("shopify", s.shopify_enabled);

    const shopBox = document.createElement("div");
    shopBox.className = "connection";
    const shopTitle = document.createElement("strong");
    shopTitle.textContent = LABELS.shopify;
    const shopRow = document.createElement("div");
    shopRow.className = "form-row";
    shopRow.append(field("ডোমেইন", shopDomain), field("Admin API টোকেন", shopToken));
    const shopBtns = document.createElement("div");
    shopBtns.className = "btn-row";
    shopBtns.append(shopSave, shopTest, shopClear, shopTog);
    shopBox.append(shopTitle, shopRow, shopBtns, shopResult);

    // Meta অংশ
    const metaAcc = textInput("act_1234567890");
    metaAcc.value = s.meta_account || "";
    const metaResultEl = document.createElement("div");
    metaResultEl.className = "result";
    const metaSave = button("সেভ", "primary", async () => {
      await api("/api/settings/store/" + id, "POST", { meta_account: metaAcc.value });
      setResult(metaResultEl, true, "অ্যাকাউন্ট ID সেভ হয়েছে। এখন টেস্ট করুন।");
    });
    const metaClear = button("মুছুন", "", async () => {
      await api("/api/settings/store/" + id, "POST", { clear: ["meta_account"] });
      setResult(metaResultEl, true, "অ্যাকাউন্ট ID মুছে ফেলা হয়েছে।");
    });
    const metaTest = button("টেস্ট", "", async () => {
      setResult(metaResultEl, true, "যাচাই হচ্ছে…");
      const r = await api("/api/stores/" + id + "/test/meta", "POST");
      setResult(metaResultEl, r.ok, r.message);
    });
    const metaTog = toggle("meta", s.meta_enabled);

    const metaBoxEl = document.createElement("div");
    metaBoxEl.className = "connection";
    const metaTitle = document.createElement("strong");
    metaTitle.textContent = LABELS.meta;
    const metaRow = document.createElement("div");
    metaRow.className = "form-row";
    metaRow.append(field("Meta অ্যাড অ্যাকাউন্ট ID", metaAcc));
    const metaBtns = document.createElement("div");
    metaBtns.className = "btn-row";
    metaBtns.append(metaSave, metaTest, metaClear, metaTog);
    metaBoxEl.append(metaTitle, metaRow, metaBtns, metaResultEl);

    block.append(head, shopBox, metaBoxEl);
    return block;
  }

  // চালু/বন্ধ সুইচ। ক্লিকে সাথে সাথে সেভ হয়।
  function toggle(key, checked) {
    const label = document.createElement("label");
    label.className = "toggle";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = !!checked;
    input.addEventListener("change", async () => {
      await api("/api/settings/store/" + label.closest("[data-store]").dataset.store, "POST", {
        [key + "_enabled"]: input.checked,
      });
    });
    label.append(input, document.createTextNode(LABELS[key]));
    return label;
  }

  async function render() {
    try {
      const data = await api("/api/settings");
      metaMasked.textContent = data.meta_token_masked || "নেই";
      listEl.innerHTML = "";
      Object.keys(data.stores).forEach((id) => {
        listEl.appendChild(storeBlock(id, data.stores[id]));
      });
    } catch (err) {
      listEl.innerHTML = '<p class="muted">সেটিংস লোড করা যায়নি।</p>';
    }
  }

  metaBox.querySelector("[data-meta-save]").addEventListener("click", async () => {
    const token = metaInput.value.trim();
    if (!token) return setResult(metaResult, false, "টোকেন লিখুন।");
    const r = await api("/api/settings/meta-token", "POST", { token });
    metaInput.value = "";
    metaMasked.textContent = r.meta_token_masked || "নেই";
    setResult(metaResult, true, "সেভ হয়েছে। প্রতি স্টোরে টেস্ট করুন।");
  });

  metaBox.querySelector("[data-meta-clear]").addEventListener("click", async () => {
    const r = await api("/api/settings/meta-token", "POST", { clear: true });
    metaMasked.textContent = r.meta_token_masked || "নেই";
    setResult(metaResult, true, "Meta টোকেন মুছে ফেলা হয়েছে।");
  });

  render();
})();
