// content.js — 注入到所有网站。在任意输入框选中文字后弹出优化按钮。
(() => {
  "use strict";

  // ---------- 默认设置 ----------
  const DEFAULTS = {
    enabled: true,
    provider: "openai",
    apiKey: "",
    model: "",
    systemPrompt: "",
  };

  let settings = { ...DEFAULTS };

  chrome.storage.local.get(DEFAULTS, (stored) => {
    settings = { ...DEFAULTS, ...stored };
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    for (const [k, v] of Object.entries(changes)) settings[k] = v.newValue;
  });

  function isVisible(el) {
    if (!el) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  function isTextarea(el) {
    return el && (el.tagName === "TEXTAREA" || el.tagName === "INPUT");
  }
  function getText(el) {
    if (!el) return "";
    if (isTextarea(el)) return el.value;
    return el.innerText.replace(/\u00a0/g, " ");
  }

  function siteEnabled() {
    return !!settings.enabled;
  }

  // ---------- 写回文本 ----------
  function setWholeText(el, text) {
    if (isTextarea(el)) {
      el.focus();
      const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, text);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }
    // contentEditable: select all + insertText (works in ProseMirror, Lexical, etc.)
    el.focus();
    try {
      const range = document.createRange();
      range.selectNodeContents(el);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      if (document.execCommand("insertText", false, text)) return;
    } catch (e) {}
    // fallback: direct DOM write
    el.textContent = text;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  // 只替换被选中的那部分(selection 模式用)
  function replaceSelection(savedSel, text) {
    const el = savedSel.composer;
    if (savedSel.isTextarea) {
      el.focus();
      const v = el.value;
      const before = v.slice(0, savedSel.start);
      const after = v.slice(savedSel.end);
      const proto = el.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, before + text + after);
      el.dispatchEvent(new Event("input", { bubbles: true }));
      const caret = before.length + text.length;
      try { el.setSelectionRange(caret, caret); } catch (e) {}
      return;
    }
    // contentEditable: restore selection + insertText
    el.focus();
    try {
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(savedSel.range);
      if (document.execCommand("insertText", false, text)) return;
    } catch (e) {}
    // fallback: replace whole text
    setWholeText(el, getText(el).replace(savedSel.text, text));
  }

  // ---------- 读取当前选区 ----------
  // 从选区的 anchorNode 向上爬 DOM,找到包含它的可编辑元素
  // 这是 Grammarly 等扩展的标准做法,完全不依赖 CSS 选择器
  function findComposerFromSelection(anchorNode) {
    let el = anchorNode.nodeType === 3 ? anchorNode.parentElement : anchorNode;
    while (el && el !== document.documentElement) {
      if (el.tagName === "TEXTAREA" || el.tagName === "INPUT") return el;
      if (el.contentEditable === "true") return el;
      el = el.parentElement;
    }
    return null;
  }

  function readSelection() {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return null;
    const text = sel.toString().trim();
    if (!text) return null;

    // 从选区节点向上找 composer — 无论 Claude / ChatGPT / Gemini 用什么结构都能找到
    const anchorNode = sel.anchorNode;
    if (!anchorNode) return null;
    const composer = findComposerFromSelection(anchorNode);
    if (!composer || !isVisible(composer)) return null;

    if (isTextarea(composer)) {
      const start = composer.selectionStart;
      const end = composer.selectionEnd;
      if (start == null || start === end) return null;
      const t = composer.value.slice(start, end).trim();
      if (!t) return null;
      const r = composer.getBoundingClientRect();
      return { composer, isTextarea: true, start, end, text: t, rect: { left: r.left, top: r.top, bottom: r.top + 24, right: r.right } };
    }

    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    return { composer, isTextarea: false, range: range.cloneRange(), text, rect };
  }

  // ---------- 小按钮 ----------
  let miniBtn = null;
  let pendingSel = null;

  function ensureMini() {
    if (miniBtn) return miniBtn;
    const b = document.createElement("button");
    b.className = "ppolish-mini";
    b.innerHTML = `<span class="ppolish-mini-spark"></span><span>Optimize</span>`;
    // 用 mousedown.preventDefault 防止点击时清空选区/夺取焦点
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!pendingSel) return;
      const sel = pendingSel;
      hideMini();
      optimizeSelection(sel);
    });
    document.body.appendChild(b);
    miniBtn = b;
    return b;
  }

  function showMini(sel) {
    const b = ensureMini();
    pendingSel = sel;
    b.style.display = "flex";
    const r = sel.rect;
    // 放在选区右上角附近
    let top = r.top - 36;
    let left = r.right + 6;
    if (top < 6) top = r.bottom + 6;
    const bw = b.offsetWidth || 64;
    if (left + bw > window.innerWidth - 6) left = window.innerWidth - bw - 6;
    if (left < 6) left = 6;
    b.style.top = top + "px";
    b.style.left = left + "px";
  }

  function hideMini() {
    if (miniBtn) miniBtn.style.display = "none";
    pendingSel = null;
  }

  // 选区变化时决定是否显示小按钮
  let selTimer = null;
  document.addEventListener("selectionchange", () => {
    if (!siteEnabled()) return;
    clearTimeout(selTimer);
    selTimer = setTimeout(() => {
      const sel = readSelection();
      if (sel) showMini(sel);
      else hideMini();
    }, 120);
  });
  // textarea 的选区 selectionchange 不一定触发,补一个 mouseup/keyup
  ["mouseup", "keyup"].forEach((ev) =>
    document.addEventListener(ev, () => {
      if (!siteEnabled()) return;
      setTimeout(() => {
        const sel = readSelection();
        if (sel) showMini(sel);
      }, 0);
    }, true)
  );
  window.addEventListener("scroll", () => { if (pendingSel) { const s = readSelection(); if (s) showMini(s); else hideMini(); } }, true);

  // ---------- 点小按钮后优化选中文字 ----------
  let inflight = false;
  async function optimizeSelection(sel) {
    if (inflight) return;
    inflight = true;
    showCard(sel.composer, { loading: true, anchorRect: sel.rect });
    try {
      const resp = await requestOptimize(sel.text);
      if (!resp.ok) { showCard(sel.composer, { error: resp.error, anchorRect: sel.rect }); return; }
      if (!resp.optimized || resp.optimized.trim() === sel.text) {
        showCard(sel.composer, { info: "This already looks good — no changes needed.", anchorRect: sel.rect });
        return;
      }
      showCard(sel.composer, {
        optimized: resp.optimized.trim(),
        reason: resp.reason,
        anchorRect: sel.rect,
        onAccept: () => replaceSelection(sel, resp.optimized.trim()),
      });
    } finally {
      inflight = false;
    }
  }

  async function requestOptimize(text) {
    try {
      // 扩展重新加载后 runtime 会失效,需要检查
      if (!chrome?.runtime?.sendMessage) {
        return { ok: false, error: "Extension updated — please refresh this page and try again." };
      }
      const resp = await chrome.runtime.sendMessage({ type: "OPTIMIZE", text, settings });
      return resp || { ok: false, error: "No response" };
    } catch (e) {
      const msg = String(e.message || e);
      // Chrome 扩展上下文失效时抛出此错误
      if (msg.includes("Extension context invalidated") || msg.includes("sendMessage")) {
        return { ok: false, error: "Extension updated — please refresh this page and try again." };
      }
      return { ok: false, error: msg };
    }
  }

  // ---------- 结果卡片 ----------
  let currentCard = null;
  let cardAnchor = null;

  function dismissCard() {
    if (currentCard) {
      currentCard.remove();
      currentCard = null;
      cardAnchor = null;
      window.removeEventListener("scroll", repositionCard, true);
      window.removeEventListener("resize", repositionCard, true);
    }
  }

  function repositionCard() {
    if (!currentCard || !cardAnchor) return;
    const r = typeof cardAnchor.getBoundingClientRect === "function" ? cardAnchor.getBoundingClientRect() : cardAnchor;
    const card = currentCard;
    const margin = 10;
    const cardW = Math.min(card.offsetWidth || 420, window.innerWidth - 2 * margin);
    card.style.width = cardW + "px";
    let left = r.left;
    if (left + cardW > window.innerWidth - margin) left = window.innerWidth - cardW - margin;
    if (left < margin) left = margin;
    card.style.left = left + "px";
    const cardH = card.offsetHeight || 160;
    let top = r.top - cardH - margin;
    if (top < margin) top = (r.bottom || r.top) + margin;
    card.style.top = top + "px";
  }

  function showCard(anchorEl, state) {
    dismissCard();
    cardAnchor = state.anchorRect || anchorEl;

    const card = document.createElement("div");
    card.className = "ppolish-card";

    const head = document.createElement("div");
    head.className = "ppolish-head";
    head.innerHTML = `<span class="ppolish-eyebrow">Suggestion</span>`;
    const close = document.createElement("button");
    close.className = "ppolish-x";
    close.textContent = "×";
    close.onclick = dismissCard;
    head.appendChild(close);
    card.appendChild(head);

    if (state.loading) {
      const body = document.createElement("div");
      body.className = "ppolish-body ppolish-loading";
      body.innerHTML = `<span class="ppolish-dot"></span><span class="ppolish-dot"></span><span class="ppolish-dot"></span><span class="ppolish-loading-text">Analyzing…</span>`;
      card.appendChild(body);
    } else if (state.error) {
      const body = document.createElement("div");
      body.className = "ppolish-body";
      body.innerHTML = `<div class="ppolish-error">⚠ ${escapeHtml(state.error)}</div><div class="ppolish-hint">Click the extension icon in the toolbar to check your key / settings.</div>`;
      card.appendChild(body);
    } else if (state.info) {
      const body = document.createElement("div");
      body.className = "ppolish-body";
      body.innerHTML = `<div class="ppolish-hint">${escapeHtml(state.info)}</div>`;
      card.appendChild(body);
    } else {
      if (state.reason) {
        const reason = document.createElement("div");
        reason.className = "ppolish-reason";
        reason.textContent = state.reason;
        card.appendChild(reason);
      }
      const body = document.createElement("div");
      body.className = "ppolish-body";
      const pre = document.createElement("div");
      pre.className = "ppolish-text";
      pre.textContent = state.optimized;
      body.appendChild(pre);
      card.appendChild(body);

      const foot = document.createElement("div");
      foot.className = "ppolish-foot";
      const ignore = document.createElement("button");
      ignore.className = "ppolish-btn ppolish-ghost";
      ignore.textContent = "Dismiss";
      ignore.onclick = () => { state.onIgnore && state.onIgnore(); dismissCard(); };
      const accept = document.createElement("button");
      accept.className = "ppolish-btn ppolish-primary";
      accept.textContent = "Apply";
      accept.onclick = () => { state.onAccept && state.onAccept(); dismissCard(); };
      foot.appendChild(ignore);
      foot.appendChild(accept);
      card.appendChild(foot);
    }

    document.body.appendChild(card);
    currentCard = card;
    repositionCard();
    window.addEventListener("scroll", repositionCard, true);
    window.addEventListener("resize", repositionCard, true);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
})();
