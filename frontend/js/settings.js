// সেটিংস পেজ: Meta টোকেন (একটাই), প্রতি স্টোরের Facebook ও Shopify কানেকশন।
// প্রতিটি কানেকশনে অবস্থা (সক্রিয় / বিচ্ছিন্ন / ইত্যাদি), সংযুক্ত করা বা বিচ্ছিন্ন করার বাটন, টেস্ট।
// টোকেন ইনপুট কখনো প্রিফিল হয় না। সার্ভার শুধু মাস্ক করা মান ফেরত দেয়।
(function () {
  "use strict";

  const listEl = document.getElementById("settingsList");
  const metaBox = document.getElementById("metaBox");
  const metaMasked = metaBox.querySelector("[data-meta-masked]");
  const metaInput = metaBox.querySelector("[data-meta-input]");
  const metaResult = metaBox.querySelector("[data-meta-result]");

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

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function button(text, cls, onClick) {
    const b = el("button", "btn " + (cls || ""), text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  function field(labelText, input) {
    const wrap = el("label", "field");
    wrap.append(el("span", "", labelText), input);
    return wrap;
  }

  function textInput(placeholder, type) {
    const i = el("input");
    i.type = type || "text";
    i.autocomplete = "off";
    i.spellcheck = false;
    i.placeholder = placeholder;
    return i;
  }

  // অবস্থার লেবেল। enabled=false হলে সবসময় বিচ্ছিন্ন।
  function statusPill(enabled, state) {
    if (!enabled) return ["বিচ্ছিন্ন (Disconnected)", "off"];
    switch (state) {
      case "ok": return ["সক্রিয় (Connected)", "on"];
      case "demo": return ["ডেমো", "demo"];
      case "fail": return ["কাজ করছে না", "bad"];
      case "missing": return ["সেটআপ বাকি", "warn"];
      default: return ["যাচাই বাকি", "warn"];
    }
  }

  // একটি কানেকশনের কার্ড: শিরোনাম, অবস্থা, ইনপুট, বাটন, ফলাফল
  function connectionCard(storeId, kind, title, conn, fields) {
    const card = el("div", "connection");
    const head = el("div", "conn-head");
    head.append(el("strong", "", title));
    const [text, cls] = statusPill(conn.enabled, conn.state);
    head.append(el("span", "status " + cls, text));

    const result = el("div", "result");
    const toggleBtn = button(conn.enabled ? "বিচ্ছিন্ন করুন" : "সংযুক্ত করুন", conn.enabled ? "" : "primary", async () => {
      await api("/api/settings/store/" + storeId, "POST", { [kind + "_enabled"]: !conn.enabled });
      load();
    });
    const testBtn = button("টেস্ট", "", async () => {
      setResult(result, true, "যাচাই হচ্ছে…");
      const r = await api("/api/stores/" + storeId + "/test/" + kind, "POST");
      setResult(result, r.ok, r.message);
    });

    const btnRow = el("div", "btn-row");
    btnRow.append(toggleBtn, testBtn);
    card.append(head, ...fields, btnRow, result);
    return card;
  }

  function storeBlock(id, s, states) {
    const block = el("section", "setting-block");
    block.dataset.store = id;
    block.append(el("h2", "", s.name));

    // Facebook (Meta অ্যাড অ্যাকাউন্ট)
    const metaAcc = textInput("act_1234567890");
    metaAcc.value = s.meta_account || "";
    const metaSave = button("অ্যাকাউন্ট ID সেভ", "", async () => {
      const r = await api("/api/settings/store/" + id, "POST", { meta_account: metaAcc.value });
      setResult(metaRes, true, "সেভ হয়েছে। এখন টেস্ট করুন।");
    });
    const metaRes = el("div", "result");
    const metaRow = el("div", "form-row");
    metaRow.append(field("Facebook অ্যাড অ্যাকাউন্ট ID", metaAcc));
    const metaFields = [metaRow, el("div", "btn-row")];
    metaFields[1].append(metaSave);

    const fbCard = connectionCard(id, "meta", "Facebook (Meta অ্যাড)", {
      enabled: s.meta_enabled, state: states.meta,
    }, metaFields);
    fbCard.append(metaRes);

    // Shopify
    const shopDomain = textInput("example.myshopify.com");
    shopDomain.value = s.shopify_domain || "";
    const shopToken = textInput("বর্তমান: " + (s.shopify_token_masked || "নেই"), "password");
    const shopRes = el("div", "result");
    const shopSave = button("ডোমেইন ও টোকেন সেভ", "", async () => {
      const body = { shopify_domain: shopDomain.value };
      if (shopToken.value.trim()) body.shopify_token = shopToken.value;
      await api("/api/settings/store/" + id, "POST", body);
      shopToken.value = "";
      setResult(shopRes, true, "সেভ হয়েছে। এখন টেস্ট করুন।");
    });
    const shopRow = el("div", "form-row");
    shopRow.append(field("ডোমেইন", shopDomain), field("Admin API টোকেন", shopToken));
    const shopSaveRow = el("div", "btn-row");
    shopSaveRow.append(shopSave);

    const shopCard = connectionCard(id, "shopify", "Shopify", {
      enabled: s.shopify_enabled, state: states.shopify,
    }, [shopRow, shopSaveRow]);
    shopCard.append(shopRes);

    block.append(fbCard, shopCard);
    return block;
  }

  async function load() {
    try {
      const [settings, stores] = await Promise.all([api("/api/settings"), api("/api/stores")]);
      metaMasked.textContent = settings.meta_token_masked || "নেই";
      const stateById = {};
      stores.forEach((st) => { stateById[st.id] = { shopify: st.shopify.state, meta: st.meta.state }; });

      listEl.innerHTML = "";
      // স্টোরের ক্রম সার্ভার থেকে আসে (Style Maniacs, Beauty with Thai, Maniacs Man)
      stores.forEach((st) => {
        const s = settings.stores[st.id];
        if (s) listEl.appendChild(storeBlock(st.id, s, stateById[st.id]));
      });
    } catch (err) {
      listEl.innerHTML = "";
      listEl.appendChild(el("p", "muted", "সেটিংস লোড করা যায়নি।"));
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

  load();
})();
