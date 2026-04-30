/* WebNote — content script (UI/UX revize)
 * - Floating toolbar with icon buttons (H, N, copy, palette)
 * - Note panel: auto-save, char counter, Esc/Ctrl+Enter, dark mode
 * - Toasts for feedback
 * - Persists per-page highlights in chrome.storage.local
 * - Restores via prefix/suffix context matching
 */

(() => {
  if (window.__WEBNOTE_LOADED__) return;
  window.__WEBNOTE_LOADED__ = true;

  const COLORS = [
    { name: "yellow", value: "#fff59d" },
    { name: "green",  value: "#c5e1a5" },
    { name: "blue",   value: "#90caf9" },
    { name: "pink",   value: "#f48fb1" },
    { name: "orange", value: "#ffcc80" }
  ];
  const CONTEXT_LEN = 32;
  const MAX_HL_LEN = 5000;
  const STORAGE_PREFIX = "webnote::";

  function pageKey() {
    try {
      const u = new URL(location.href);
      return STORAGE_PREFIX + u.origin + u.pathname;
    } catch {
      return STORAGE_PREFIX + location.href;
    }
  }
  const INDEX_KEY = "webnote::__index__";

  async function loadHighlights() {
    const key = pageKey();
    return new Promise((r) => chrome.storage.local.get([key], (res) => r((res && res[key]) || [])));
  }
  async function updatePageIndex(key, list) {
    return new Promise((r) => {
      chrome.storage.local.get([INDEX_KEY], (res) => {
        const index = (res && res[INDEX_KEY]) || {};
        if (!list || list.length === 0) {
          delete index[key];
        } else {
          const noteCount = list.reduce((n, h) => n + (h && h.note && h.note.trim() ? 1 : 0), 0);
          index[key] = {
            url: location.href,
            title: document.title || location.href,
            count: list.length,
            noteCount,
            updatedAt: Date.now()
          };
        }
        chrome.storage.local.set({ [INDEX_KEY]: index }, r);
      });
    });
  }
  async function saveHighlights(list) {
    const key = pageKey();
    return new Promise((r) => {
      chrome.storage.local.set({ [key]: list }, () => {
        updatePageIndex(key, list).then(r);
      });
    });
  }

  let highlights = [];

  function isSkippableNode(node) {
    if (!node) return true;
    const p = node.parentElement;
    if (!p) return true;
    const tag = p.tagName;
    if (!tag) return true;
    if (["SCRIPT","STYLE","NOSCRIPT","TEXTAREA","IFRAME","SVG","CANVAS"].includes(tag)) return true;
    if (p.closest && p.closest(".webnote-ui")) return true;
    return false;
  }
  function buildTextIndex(root = document.body) {
    const nodes = []; let total = "";
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (isSkippableNode(n)) return NodeFilter.FILTER_REJECT;
        if (!n.nodeValue) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let n;
    while ((n = walker.nextNode())) {
      const start = total.length; total += n.nodeValue;
      nodes.push({ node: n, start, end: total.length });
    }
    return { nodes, total };
  }
  function locate(index, offset) {
    const arr = index.nodes;
    let lo = 0, hi = arr.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const e = arr[mid];
      if (offset < e.start) hi = mid - 1;
      else if (offset > e.end) lo = mid + 1;
      else return { node: e.node, offset: offset - e.start };
    }
    return null;
  }
  function wrapRange(range, hl) {
    const root = range.commonAncestorContainer;
    const ancestor = root.nodeType === 1 ? root : root.parentNode;
    const walker = document.createTreeWalker(ancestor, NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (isSkippableNode(n)) return NodeFilter.FILTER_REJECT;
        if (!range.intersectsNode(n)) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    const targets = []; let n;
    while ((n = walker.nextNode())) targets.push(n);

    const wrapped = [];
    for (const node of targets) {
      let start = 0, end = node.nodeValue.length;
      if (node === range.startContainer) start = range.startOffset;
      if (node === range.endContainer) end = range.endOffset;
      if (end <= start) continue;
      let target = node;
      if (start > 0) { target = node.splitText(start); end -= start; }
      if (end < target.nodeValue.length) target.splitText(end);
      const mark = document.createElement("mark");
      mark.className = "webnote-hl";
      mark.dataset.webnoteId = hl.id;
      mark.style.backgroundColor = hl.color;
      if (hl.note && hl.note.trim()) mark.classList.add("webnote-has-note");
      target.parentNode.replaceChild(mark, target);
      mark.appendChild(target);
      wrapped.push(mark);
    }
    return wrapped;
  }
  function unwrapHighlight(id) {
    document.querySelectorAll(`mark.webnote-hl[data-webnote-id="${CSS.escape(id)}"]`).forEach((m) => {
      const parent = m.parentNode;
      while (m.firstChild) parent.insertBefore(m.firstChild, m);
      parent.removeChild(m);
      parent.normalize && parent.normalize();
    });
  }
  function recolorHighlight(id, color) {
    document.querySelectorAll(`mark.webnote-hl[data-webnote-id="${CSS.escape(id)}"]`)
      .forEach((m) => (m.style.backgroundColor = color));
  }
  function makeId() {
    return "h_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
  }
  function getSelectionContext(range, index) {
    let gStart = -1, gEnd = -1;
    for (const e of index.nodes) {
      if (e.node === range.startContainer) gStart = e.start + range.startOffset;
      if (e.node === range.endContainer) gEnd = e.start + range.endOffset;
      if (gStart >= 0 && gEnd >= 0) break;
    }
    if (gStart < 0 || gEnd < 0 || gEnd <= gStart) return null;
    const before = index.total.slice(Math.max(0, gStart - CONTEXT_LEN), gStart);
    const after = index.total.slice(gEnd, Math.min(index.total.length, gEnd + CONTEXT_LEN));
    const text = index.total.slice(gStart, gEnd);
    return { text, before, after };
  }
  async function createHighlightFromSelection(color) {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
    const range = sel.getRangeAt(0);
    const text = sel.toString();
    if (!text || !text.trim() || text.length > MAX_HL_LEN) return null;
    const index = buildTextIndex();
    const ctx = getSelectionContext(range, index);
    if (!ctx) return null;
    const hl = {
      id: makeId(),
      text: ctx.text,
      contextBefore: ctx.before,
      contextAfter: ctx.after,
      color: color || COLORS[0].value,
      note: "",
      createdAt: Date.now(),
      updatedAt: Date.now(),
      url: location.href,
      title: document.title
    };
    try { wrapRange(range, hl); }
    catch (e) { console.warn("[WebNote] wrap failed", e); return null; }
    sel.removeAllRanges();
    highlights.push(hl);
    await saveHighlights(highlights);
    return hl;
  }
  function findRangeForHighlight(hl, index) {
    const needle = (hl.contextBefore || "") + hl.text + (hl.contextAfter || "");
    let pos = index.total.indexOf(needle);
    let startOffset, endOffset;
    if (pos >= 0) {
      startOffset = pos + (hl.contextBefore || "").length;
      endOffset = startOffset + hl.text.length;
    } else {
      const np = (hl.contextBefore || "") + hl.text;
      pos = np.length ? index.total.indexOf(np) : -1;
      if (pos >= 0) {
        startOffset = pos + (hl.contextBefore || "").length;
        endOffset = startOffset + hl.text.length;
      } else {
        const ns = hl.text + (hl.contextAfter || "");
        pos = ns.length ? index.total.indexOf(ns) : -1;
        if (pos >= 0) {
          startOffset = pos;
          endOffset = startOffset + hl.text.length;
        } else {
          pos = index.total.indexOf(hl.text);
          if (pos < 0) return null;
          startOffset = pos;
          endOffset = startOffset + hl.text.length;
        }
      }
    }
    const s = locate(index, startOffset);
    const e = locate(index, endOffset);
    if (!s || !e) return null;
    const r = document.createRange();
    try { r.setStart(s.node, s.offset); r.setEnd(e.node, e.offset); }
    catch { return null; }
    return r;
  }
  async function restoreAll() {
    highlights = await loadHighlights();
    if (!highlights.length) return;
    for (const hl of highlights) {
      const index = buildTextIndex();
      const range = findRangeForHighlight(hl, index);
      if (!range) continue;
      try { wrapRange(range, hl); } catch { /* skip */ }
    }
  }

  // ---------- UI in Shadow DOM ----------
  const uiHost = document.createElement("div");
  uiHost.className = "webnote-ui";
  Object.assign(uiHost.style, {
    all: "initial", position: "absolute", top: "0", left: "0",
    zIndex: "2147483647", pointerEvents: "none"
  });
  const shadow = uiHost.attachShadow({ mode: "open" });

  const styleEl = document.createElement("style");
  styleEl.textContent = `
    :host, * { box-sizing: border-box; }
    @keyframes wn-pop {
      from { opacity: 0; transform: translateY(4px) scale(0.96); }
      to   { opacity: 1; transform: translateY(0) scale(1); }
    }
    @keyframes wn-toast-in {
      from { opacity: 0; transform: translateY(8px); }
      to   { opacity: 1; transform: translateY(0); }
    }
    .toolbar, .note {
      position: absolute;
      pointer-events: auto;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 13px;
      color: #1f2937;
      background: #ffffff;
      border: 1px solid rgba(15,23,42,0.08);
      border-radius: 10px;
      box-shadow: 0 10px 30px rgba(15,23,42,0.18), 0 2px 6px rgba(15,23,42,0.08);
      display: none;
      animation: wn-pop 120ms ease-out;
    }
    .toolbar { padding: 4px; gap: 2px; align-items: center; }
    .toolbar.visible, .note.visible { display: flex; }
    .note { display: none; flex-direction: column; gap: 8px; padding: 10px; min-width: 280px; max-width: 340px; }

    .swatch {
      width: 20px; height: 20px; border-radius: 50%;
      border: 2px solid #fff; outline: 1px solid rgba(0,0,0,0.12);
      cursor: pointer; padding: 0; margin: 2px;
      transition: transform 80ms ease;
    }
    .swatch:hover { transform: scale(1.15); }
    .swatch.active { outline-color: #1f2937; outline-width: 2px; }

    .iconbtn {
      display: inline-flex; align-items: center; justify-content: center;
      width: 28px; height: 28px;
      background: transparent; border: 0; border-radius: 6px;
      color: #475569; cursor: pointer;
      transition: background 80ms ease, color 80ms ease;
    }
    .iconbtn:hover { background: #f1f5f9; color: #0f172a; }
    .iconbtn.danger:hover { background: #fee2e2; color: #b91c1c; }
    .iconbtn svg { width: 16px; height: 16px; }
    .sep { width: 1px; height: 20px; background: rgba(0,0,0,0.08); margin: 0 4px; }

    .quote {
      font-size: 11px; color: #475569;
      max-height: 60px; overflow: auto;
      border-left: 3px solid #e2e8f0;
      padding: 2px 8px; line-height: 1.4; font-style: italic;
    }
    textarea {
      width: 100%; min-height: 80px; resize: vertical;
      border: 1px solid rgba(15,23,42,0.15); border-radius: 6px;
      padding: 8px; font: inherit; color: inherit; background: #fff;
      outline: none; transition: border-color 80ms ease, box-shadow 80ms ease;
    }
    textarea:focus { border-color: #2563eb; box-shadow: 0 0 0 3px rgba(37,99,235,0.15); }
    .row { display: flex; gap: 6px; align-items: center; justify-content: space-between; }
    .swatches { display: flex; gap: 2px; }
    .actions { display: flex; gap: 2px; align-items: center; }
    .meta { font-size: 11px; color: #94a3b8; }
    .saved-indicator { font-size: 11px; color: #16a34a; opacity: 0; transition: opacity 200ms ease; }
    .saved-indicator.visible { opacity: 1; }
    .hint-kbd {
      font-size: 10px; color: #64748b; background: #f1f5f9;
      border: 1px solid rgba(0,0,0,0.06); border-radius: 3px;
      padding: 1px 4px; margin-left: 2px; font-family: ui-monospace, Menlo, monospace;
    }

    .toast-wrap {
      position: fixed; pointer-events: none;
      bottom: 24px; left: 50%; transform: translateX(-50%);
      display: flex; flex-direction: column; gap: 6px; align-items: center;
    }
    .toast {
      pointer-events: auto;
      background: rgba(15,23,42,0.92); color: #fff;
      padding: 8px 14px; border-radius: 999px;
      font: 500 12px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      box-shadow: 0 8px 24px rgba(15,23,42,0.25);
      animation: wn-toast-in 160ms ease-out;
    }

    @media (prefers-color-scheme: dark) {
      .toolbar, .note {
        background: #1e293b; color: #e2e8f0;
        border-color: rgba(255,255,255,0.08);
        box-shadow: 0 10px 30px rgba(0,0,0,0.5);
      }
      .iconbtn { color: #cbd5e1; }
      .iconbtn:hover { background: #334155; color: #f8fafc; }
      .quote { color: #94a3b8; border-left-color: #334155; }
      textarea { background: #0f172a; color: #e2e8f0; border-color: rgba(255,255,255,0.12); }
      .sep { background: rgba(255,255,255,0.08); }
      .hint-kbd { background: #334155; color: #cbd5e1; border-color: rgba(255,255,255,0.08); }
    }
  `;
  shadow.appendChild(styleEl);

  const ICON = {
    note:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="13" y2="17"/></svg>',
    copy:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>'
  };
  function makeIconBtn(svg, title, onClick, extraClass) {
    const b = document.createElement("button");
    b.className = "iconbtn" + (extraClass ? " " + extraClass : "");
    b.title = title; b.innerHTML = svg;
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", onClick);
    return b;
  }

  const toolbar = document.createElement("div");
  toolbar.className = "toolbar";
  shadow.appendChild(toolbar);

  const swatchRow = document.createElement("div");
  swatchRow.className = "swatches";
  toolbar.appendChild(swatchRow);
  COLORS.forEach((c, i) => {
    const b = document.createElement("button");
    b.className = "swatch";
    b.style.background = c.value;
    b.title = `Vurgula (${i + 1})`;
    b.addEventListener("mousedown", (e) => e.preventDefault());
    b.addEventListener("click", async () => {
      const hl = await createHighlightFromSelection(c.value);
      hideToolbar();
      if (hl) toast("Vurgulandı");
    });
    swatchRow.appendChild(b);
  });
  const sep = document.createElement("div"); sep.className = "sep"; toolbar.appendChild(sep);
  toolbar.appendChild(makeIconBtn(ICON.note, "Vurgula + not (N)", async () => {
    const hl = await createHighlightFromSelection(COLORS[0].value);
    hideToolbar(); if (hl) openNoteEditor(hl);
  }));
  toolbar.appendChild(makeIconBtn(ICON.copy, "Kopyala (C)", async () => {
    const sel = window.getSelection();
    const t = sel ? sel.toString() : "";
    if (t) { try { await navigator.clipboard.writeText(t); toast("Kopyalandı"); } catch {} }
    hideToolbar();
  }));

  const notePanel = document.createElement("div");
  notePanel.className = "note";
  shadow.appendChild(notePanel);

  const toastWrap = document.createElement("div");
  toastWrap.className = "toast-wrap";
  shadow.appendChild(toastWrap);
  function toast(msg, ms = 1600) {
    const t = document.createElement("div"); t.className = "toast"; t.textContent = msg;
    toastWrap.appendChild(t);
    setTimeout(() => {
      t.style.transition = "opacity 200ms ease, transform 200ms ease";
      t.style.opacity = "0"; t.style.transform = "translateY(6px)";
      setTimeout(() => t.remove(), 220);
    }, ms);
  }

  document.documentElement.appendChild(uiHost);

  function positionAt(el, x, y) {
    const margin = 8;
    el.style.visibility = "hidden";
    el.classList.add("visible");
    const rect = el.getBoundingClientRect();
    const sx = window.scrollX, sy = window.scrollY;
    let left = x - rect.width / 2;
    let top = y - rect.height - margin;
    if (top < sy + 4) top = y + margin + 18;
    left = Math.max(sx + 6, Math.min(left, sx + window.innerWidth - rect.width - 6));
    el.style.left = left + "px";
    el.style.top = top + "px";
    el.style.visibility = "";
  }
  function showToolbarForSelection() {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) return hideToolbar();
    const text = sel.toString();
    if (!text || !text.trim()) return hideToolbar();
    const range = sel.getRangeAt(0);
    if (range.startContainer && range.startContainer.parentElement &&
        range.startContainer.parentElement.closest &&
        range.startContainer.parentElement.closest(".webnote-ui")) return;
    const rects = range.getClientRects();
    const r = rects[rects.length - 1] || range.getBoundingClientRect();
    if (!r || (r.width === 0 && r.height === 0)) return;
    positionAt(toolbar, window.scrollX + r.left + r.width / 2, window.scrollY + r.top);
  }
  function hideToolbar() { toolbar.classList.remove("visible"); }
  function hideNote() {
    notePanel.classList.remove("visible");
    notePanel.dataset.hlId = "";
    notePanel.innerHTML = "";
  }

  function openNoteEditor(hl, anchorEl) {
    notePanel.innerHTML = "";
    notePanel.dataset.hlId = hl.id;

    const header = document.createElement("div");
    header.className = "row";
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = new Date(hl.createdAt).toLocaleString();
    header.appendChild(meta);
    header.appendChild(makeIconBtn(ICON.close, "Kapat (Esc)", () => hideNote()));
    notePanel.appendChild(header);

    const quote = document.createElement("div");
    quote.className = "quote";
    quote.textContent = hl.text;
    notePanel.appendChild(quote);

    const ta = document.createElement("textarea");
    ta.placeholder = "Notunu buraya yaz… (otomatik kaydedilir)";
    ta.value = hl.note || "";
    notePanel.appendChild(ta);

    const colorRow = document.createElement("div");
    colorRow.className = "row";
    const swatches = document.createElement("div");
    swatches.className = "swatches";
    const swatchEls = [];
    COLORS.forEach((c) => {
      const b = document.createElement("button");
      b.className = "swatch" + (c.value === hl.color ? " active" : "");
      b.style.background = c.value;
      b.title = c.name;
      b.addEventListener("click", async () => {
        hl.color = c.value; hl.updatedAt = Date.now();
        recolorHighlight(hl.id, c.value);
        swatchEls.forEach((s, i) => s.classList.toggle("active", COLORS[i].value === c.value));
        await saveHighlights(highlights);
        flashSaved();
      });
      swatches.appendChild(b);
      swatchEls.push(b);
    });
    colorRow.appendChild(swatches);

    const actions = document.createElement("div");
    actions.className = "actions";
    const savedInd = document.createElement("span");
    savedInd.className = "saved-indicator";
    savedInd.textContent = "Kaydedildi";
    actions.appendChild(savedInd);
    actions.appendChild(makeIconBtn(ICON.copy, "Kopyala", async () => {
      try {
        const txt = hl.text + (hl.note ? `\n\n— ${hl.note}` : "");
        await navigator.clipboard.writeText(txt);
        toast("Kopyalandı");
      } catch {}
    }));
    actions.appendChild(makeIconBtn(ICON.trash, "Sil", async () => {
      highlights = highlights.filter((x) => x.id !== hl.id);
      unwrapHighlight(hl.id);
      await saveHighlights(highlights);
      hideNote();
      toast("Silindi");
    }, "danger"));
    colorRow.appendChild(actions);
    notePanel.appendChild(colorRow);

    const footer = document.createElement("div");
    footer.className = "row";
    const counter = document.createElement("span");
    counter.className = "meta";
    const updateCounter = () => { counter.textContent = `${ta.value.length} karakter`; };
    updateCounter();
    footer.appendChild(counter);
    const hint = document.createElement("span");
    hint.className = "meta";
    hint.innerHTML = '<span class="hint-kbd">Esc</span> kapat <span class="hint-kbd">Ctrl</span><span class="hint-kbd">Enter</span> kaydet';
    footer.appendChild(hint);
    notePanel.appendChild(footer);

    function flashSaved() {
      savedInd.classList.add("visible");
      clearTimeout(flashSaved._t);
      flashSaved._t = setTimeout(() => savedInd.classList.remove("visible"), 1200);
    }

    let saveTimer = null;
    const doSave = async () => {
      hl.note = ta.value; hl.updatedAt = Date.now();
      document.querySelectorAll(`mark.webnote-hl[data-webnote-id="${CSS.escape(hl.id)}"]`)
        .forEach((m) => m.classList.toggle("webnote-has-note", !!hl.note.trim()));
      await saveHighlights(highlights);
      flashSaved();
    };
    ta.addEventListener("input", () => {
      updateCounter();
      clearTimeout(saveTimer);
      saveTimer = setTimeout(doSave, 400);
    });
    ta.addEventListener("blur", () => { clearTimeout(saveTimer); doSave(); });
    ta.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); doSave().then(() => hideNote()); }
      else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); doSave().then(() => hideNote()); }
    });

    let x, y;
    if (anchorEl) {
      const r = anchorEl.getBoundingClientRect();
      x = window.scrollX + r.left + r.width / 2;
      y = window.scrollY + r.top;
    } else {
      x = window.scrollX + window.innerWidth / 2;
      y = window.scrollY + window.innerHeight / 2;
    }
    positionAt(notePanel, x, y);
    setTimeout(() => ta.focus(), 0);
  }

  let selectionTimer = null;
  document.addEventListener("mouseup", () => {
    clearTimeout(selectionTimer);
    selectionTimer = setTimeout(showToolbarForSelection, 10);
  });
  document.addEventListener("keyup", (e) => {
    if (e.shiftKey || e.key === "Shift") {
      clearTimeout(selectionTimer);
      selectionTimer = setTimeout(showToolbarForSelection, 10);
    }
  });
  document.addEventListener("mousedown", (e) => {
    const path = e.composedPath ? e.composedPath() : [];
    if (path.some((n) => n && n.classList && n.classList.contains && n.classList.contains("webnote-ui"))) return;
    hideToolbar();
    const onMark = e.target && e.target.closest && e.target.closest("mark.webnote-hl");
    if (!onMark) hideNote();
  });
  document.addEventListener("scroll", () => { hideToolbar(); }, true);

  document.addEventListener("keydown", async (e) => {
    if (!toolbar.classList.contains("visible")) return;
    const t = e.target;
    if (t && (t.isContentEditable || /INPUT|TEXTAREA|SELECT/.test(t.tagName))) return;
    if (e.key >= "1" && e.key <= String(COLORS.length)) {
      e.preventDefault();
      const i = parseInt(e.key, 10) - 1;
      const hl = await createHighlightFromSelection(COLORS[i].value);
      hideToolbar();
      if (hl) toast("Vurgulandı");
    } else if (e.key === "n" || e.key === "N") {
      e.preventDefault();
      const hl = await createHighlightFromSelection(COLORS[0].value);
      hideToolbar();
      if (hl) openNoteEditor(hl);
    } else if (e.key === "c" || e.key === "C") {
      const sel = window.getSelection();
      const txt = sel ? sel.toString() : "";
      if (txt) { try { await navigator.clipboard.writeText(txt); toast("Kopyalandı"); } catch {} }
      hideToolbar();
    } else if (e.key === "Escape") {
      hideToolbar();
    }
  });

  document.addEventListener("click", (e) => {
    const m = e.target && e.target.closest && e.target.closest("mark.webnote-hl");
    if (!m) return;
    const id = m.dataset.webnoteId;
    const hl = highlights.find((x) => x.id === id);
    if (!hl) return;
    e.stopPropagation();
    openNoteEditor(hl, m);
  });

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === "WEBNOTE_HIGHLIGHT_SELECTION") {
      createHighlightFromSelection(COLORS[0].value).then((hl) => {
        if (hl) openNoteEditor(hl);
        sendResponse({ ok: !!hl });
      });
      return true;
    }
    if (msg.type === "WEBNOTE_GET_PAGE_HIGHLIGHTS") {
      sendResponse({ highlights, pageKey: pageKey(), url: location.href, title: document.title });
      return true;
    }
    if (msg.type === "WEBNOTE_UPDATE_HIGHLIGHT") {
      const i = highlights.findIndex((x) => x.id === msg.id);
      if (i >= 0) {
        if (typeof msg.note === "string") highlights[i].note = msg.note;
        if (typeof msg.color === "string") {
          highlights[i].color = msg.color;
          recolorHighlight(msg.id, msg.color);
        }
        highlights[i].updatedAt = Date.now();
        document.querySelectorAll(`mark.webnote-hl[data-webnote-id="${CSS.escape(msg.id)}"]`)
          .forEach((m) => m.classList.toggle("webnote-has-note", !!(highlights[i].note || "").trim()));
        saveHighlights(highlights).then(() => sendResponse({ ok: true }));
        return true;
      }
      sendResponse({ ok: false });
      return true;
    }
    if (msg.type === "WEBNOTE_DELETE_HIGHLIGHT") {
      const id = msg.id;
      highlights = highlights.filter((x) => x.id !== id);
      unwrapHighlight(id);
      saveHighlights(highlights).then(() => sendResponse({ ok: true }));
      return true;
    }
    if (msg.type === "WEBNOTE_CLEAR_PAGE") {
      highlights.forEach((h) => unwrapHighlight(h.id));
      highlights = [];
      saveHighlights(highlights).then(() => sendResponse({ ok: true }));
      return true;
    }
    if (msg.type === "WEBNOTE_SCROLL_TO") {
      const id = msg.id;
      const m = document.querySelector(`mark.webnote-hl[data-webnote-id="${CSS.escape(id)}"]`);
      if (m) {
        m.scrollIntoView({ behavior: "smooth", block: "center" });
        m.animate(
          [{ filter: "brightness(1)" }, { filter: "brightness(1.45)" }, { filter: "brightness(1)" }],
          { duration: 900 }
        );
      }
      sendResponse({ ok: !!m });
      return true;
    }
  });

  restoreAll();
})();
