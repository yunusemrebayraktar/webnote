/* WebNote popup */

const COLORS = [
  { name: "yellow", value: "#fff59d" },
  { name: "green",  value: "#c5e1a5" },
  { name: "blue",   value: "#90caf9" },
  { name: "pink",   value: "#f48fb1" },
  { name: "orange", value: "#ffcc80" }
];

const listEl = document.getElementById("list");
const metaSub = document.getElementById("metaSub");
const countLabel = document.getElementById("countLabel");
const searchEl = document.getElementById("search");
const filtersEl = document.getElementById("filters");
const exportBtn = document.getElementById("exportBtn");
const exportMenu = document.getElementById("exportMenu");
const clearBtn = document.getElementById("clearBtn");
const toastEl = document.getElementById("toast");

const ICON = {
  copy:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  edit:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
  jump:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><polyline points="12 5 19 12 12 19"/></svg>'
};

let state = {
  tab: null,
  url: "",
  title: "",
  highlights: [],
  query: "",
  colorFilter: null // hex color or null
};

// ---------- helpers ----------
function fmtTime(ts) {
  if (!ts) return "";
  const d = new Date(ts);
  return d.toLocaleString();
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;" }[c]));
}
function highlightTerm(text, term) {
  if (!term) return escapeHtml(text);
  const safe = escapeHtml(text);
  const re = new RegExp(term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "ig");
  return safe.replace(re, (m) => `<mark>${m}</mark>`);
}
function slugify(s) {
  return String(s || "page")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "page";
}
function todayStamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}
function showToast(msg, ms = 1500) {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => (toastEl.hidden = true), ms);
}

async function getActiveTab() {
  return new Promise((resolve) =>
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => resolve(tabs[0]))
  );
}
function send(tabId, msg) {
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, (res) => {
      if (chrome.runtime.lastError) resolve(null);
      else resolve(res);
    });
  });
}

// ---------- filters / render ----------
function renderFilters() {
  filtersEl.innerHTML = "";
  // count by color
  const counts = {};
  state.highlights.forEach((h) => (counts[h.color] = (counts[h.color] || 0) + 1));
  COLORS.forEach((c) => {
    if (!counts[c.value]) return;
    const b = document.createElement("button");
    b.className = "filter-dot" + (state.colorFilter === c.value ? " active" : "") + (state.colorFilter && state.colorFilter !== c.value ? " muted" : "");
    b.style.background = c.value;
    b.title = `${c.name} — ${counts[c.value]}`;
    b.addEventListener("click", () => {
      state.colorFilter = state.colorFilter === c.value ? null : c.value;
      render();
    });
    filtersEl.appendChild(b);
  });
}

function render() {
  listEl.innerHTML = "";
  metaSub.textContent = state.title || state.url || "—";

  let items = state.highlights.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (state.colorFilter) items = items.filter((h) => h.color === state.colorFilter);
  const q = state.query.trim().toLowerCase();
  if (q) items = items.filter((h) =>
    (h.text || "").toLowerCase().includes(q) || (h.note || "").toLowerCase().includes(q)
  );

  countLabel.textContent = `${items.length} / ${state.highlights.length} vurgu`;
  renderFilters();

  if (!state.highlights.length) {
    listEl.innerHTML = `
      <div class="empty">
        <div class="ill">W</div>
        <h3>Bu sayfada henüz vurgu yok</h3>
        <p>Bir metin seç → araç çubuğundan rengi seç ya da <span class="kbd">N</span> tuşuyla notla.</p>
      </div>`;
    return;
  }
  if (!items.length) {
    listEl.innerHTML = `<div class="empty"><h3>Eşleşen vurgu yok</h3><p>Aramayı veya renk filtresini değiştir.</p></div>`;
    return;
  }

  for (const h of items) listEl.appendChild(renderItem(h));
}

function renderItem(h) {
  const item = document.createElement("div");
  item.className = "item";
  item.dataset.id = h.id;

  const sw = document.createElement("div");
  sw.className = "swatch";
  sw.style.background = h.color || "#fff59d";
  item.appendChild(sw);

  const body = document.createElement("div");
  body.className = "body";

  const text = document.createElement("div");
  text.className = "text";
  text.title = "Sayfada konuma git";
  text.innerHTML = highlightTerm(h.text || "", state.query);
  text.addEventListener("click", async () => {
    await send(state.tab.id, { type: "WEBNOTE_SCROLL_TO", id: h.id });
  });
  body.appendChild(text);

  const note = document.createElement("div");
  note.className = "note";
  note.textContent = h.note || "";
  note.title = "Notu düzenle";
  note.addEventListener("click", () => beginEditNote(item, h, note));
  body.appendChild(note);

  const row = document.createElement("div");
  row.className = "row";

  const time = document.createElement("span");
  time.className = "time";
  time.textContent = fmtTime(h.createdAt);
  row.appendChild(time);

  const actions = document.createElement("div");
  actions.className = "actions";

  // color picker (mini)
  COLORS.forEach((c) => {
    const dot = document.createElement("button");
    dot.className = "iconbtn";
    dot.title = `Rengi değiştir: ${c.name}`;
    dot.innerHTML = `<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${c.value};border:1px solid rgba(0,0,0,0.15)"></span>`;
    dot.addEventListener("click", async () => {
      h.color = c.value;
      sw.style.background = c.value;
      await send(state.tab.id, { type: "WEBNOTE_UPDATE_HIGHLIGHT", id: h.id, color: c.value });
    });
    // Only show first 5 dots inline; we’ll add edit/copy/del afterwards
    actions.appendChild(dot);
  });

  const editBtn = document.createElement("button");
  editBtn.className = "iconbtn";
  editBtn.title = "Notu düzenle";
  editBtn.innerHTML = ICON.edit;
  editBtn.addEventListener("click", () => beginEditNote(item, h, note));
  actions.appendChild(editBtn);

  const copyBtn = document.createElement("button");
  copyBtn.className = "iconbtn";
  copyBtn.title = "Vurguyu kopyala";
  copyBtn.innerHTML = ICON.copy;
  copyBtn.addEventListener("click", async () => {
    const txt = (h.text || "") + (h.note ? `\n\n— ${h.note}` : "");
    try { await navigator.clipboard.writeText(txt); showToast("Kopyalandı"); } catch {}
  });
  actions.appendChild(copyBtn);

  const delBtn = document.createElement("button");
  delBtn.className = "iconbtn danger";
  delBtn.title = "Sil";
  delBtn.innerHTML = ICON.trash;
  delBtn.addEventListener("click", async () => {
    await send(state.tab.id, { type: "WEBNOTE_DELETE_HIGHLIGHT", id: h.id });
    state.highlights = state.highlights.filter((x) => x.id !== h.id);
    render();
    showToast("Silindi");
  });
  actions.appendChild(delBtn);

  row.appendChild(actions);
  body.appendChild(row);
  item.appendChild(body);
  return item;
}

function beginEditNote(item, h, noteEl) {
  if (item.querySelector(".note-edit")) return;
  const ta = document.createElement("textarea");
  ta.className = "note-edit";
  ta.value = h.note || "";
  ta.placeholder = "Not… (kaydetmek için boşluğa tıkla / Ctrl+Enter)";
  noteEl.replaceWith(ta);
  ta.focus();
  ta.setSelectionRange(ta.value.length, ta.value.length);

  const finish = async (save) => {
    if (save) {
      const newVal = ta.value;
      h.note = newVal;
      await send(state.tab.id, { type: "WEBNOTE_UPDATE_HIGHLIGHT", id: h.id, note: newVal });
      showToast("Not kaydedildi");
    }
    const newNote = document.createElement("div");
    newNote.className = "note";
    newNote.textContent = h.note || "";
    newNote.title = "Notu düzenle";
    newNote.addEventListener("click", () => beginEditNote(item, h, newNote));
    ta.replaceWith(newNote);
  };
  ta.addEventListener("blur", () => finish(true));
  ta.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); finish(false); }
    else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); finish(true); }
  });
}

// ---------- export ----------
function downloadFile(name, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 0);
}

function buildBaseName() {
  const slug = slugify(state.title || state.url);
  return `webnote-${slug}-${todayStamp()}`;
}

function getExportItems() {
  // Use current filtered+sorted items if user has applied filters; otherwise all
  let items = state.highlights.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  if (state.colorFilter) items = items.filter((h) => h.color === state.colorFilter);
  const q = state.query.trim().toLowerCase();
  if (q) items = items.filter((h) =>
    (h.text || "").toLowerCase().includes(q) || (h.note || "").toLowerCase().includes(q)
  );
  return items;
}

function buildJSON() {
  return JSON.stringify({
    source: { url: state.url, title: state.title },
    exportedAt: new Date().toISOString(),
    count: getExportItems().length,
    highlights: getExportItems()
  }, null, 2);
}
function buildMarkdown() {
  const items = getExportItems();
  let md = `# ${state.title || "WebNote"}\n\n`;
  md += `**Kaynak:** <${state.url}>  \n`;
  md += `**Dışa aktarıldı:** ${new Date().toLocaleString()}  \n`;
  md += `**Vurgu sayısı:** ${items.length}\n\n---\n\n`;
  items.forEach((h, i) => {
    md += `### ${i + 1}. \n`;
    md += `> ${(h.text || "").replace(/\n/g, "\n> ")}\n\n`;
    if (h.note && h.note.trim()) md += `**Not:** ${h.note}\n\n`;
    md += `<sub>${fmtTime(h.createdAt)} • ${h.color}</sub>\n\n---\n\n`;
  });
  return md;
}
function buildPlainText() {
  const items = getExportItems();
  let s = `${state.title || "WebNote"}\n${state.url}\n${"=".repeat(40)}\n\n`;
  items.forEach((h, i) => {
    s += `[${i + 1}] ${h.text}\n`;
    if (h.note && h.note.trim()) s += `    Not: ${h.note}\n`;
    s += `    ${fmtTime(h.createdAt)}\n\n`;
  });
  return s;
}
function buildHTML(forPrint = false) {
  const items = getExportItems();
  const css = `
    body { font: 14px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; color: #1f2937; max-width: 760px; margin: 32px auto; padding: 0 20px; }
    h1 { margin: 0 0 6px; font-size: 22px; }
    .source { color: #64748b; font-size: 12px; margin-bottom: 24px; word-break: break-all; }
    .item { border: 1px solid #e5e7eb; border-radius: 10px; padding: 14px 16px; margin: 12px 0; page-break-inside: avoid; break-inside: avoid; }
    .quote { background: var(--c, #fff59d); padding: 6px 10px; border-radius: 4px; display: inline; box-decoration-break: clone; -webkit-box-decoration-break: clone; }
    .note { margin-top: 10px; padding: 8px 10px; background: #fffbe6; border-left: 3px solid #fde68a; border-radius: 4px; white-space: pre-wrap; }
    .meta { margin-top: 8px; color: #94a3b8; font-size: 11px; }
    .toolbar { position: fixed; top: 14px; right: 14px; display: flex; gap: 8px; }
    .toolbar button { background: #2563eb; color: #fff; border: 0; border-radius: 6px; padding: 8px 14px; font: inherit; cursor: pointer; box-shadow: 0 4px 12px rgba(37,99,235,0.25); }
    .toolbar button.secondary { background: #f1f5f9; color: #1f2937; border: 1px solid #e5e7eb; box-shadow: none; }
    @media print {
      .toolbar { display: none; }
      body { margin: 0; max-width: none; padding: 0; }
      .item { border-color: #ccc; }
    }
  `;
  const itemsHtml = items.map((h, i) => `
    <div class="item">
      <div><span class="quote" style="--c:${escapeHtml(h.color)}">${escapeHtml(h.text)}</span></div>
      ${h.note && h.note.trim() ? `<div class="note">${escapeHtml(h.note)}</div>` : ""}
      <div class="meta">#${i + 1} • ${escapeHtml(fmtTime(h.createdAt))}</div>
    </div>`).join("");
  const printScript = forPrint
    ? `<script>window.addEventListener('load',()=>setTimeout(()=>window.print(),250));<\/script>`
    : "";
  const toolbar = forPrint
    ? `<div class="toolbar">
         <button onclick="window.print()">PDF / Yazdır</button>
         <button class="secondary" onclick="window.close()">Kapat</button>
       </div>`
    : "";
  return `<!doctype html><html lang="tr"><head><meta charset="utf-8"><title>${escapeHtml(state.title || "WebNote")}</title><style>${css}</style></head>
<body>${toolbar}
<h1>${escapeHtml(state.title || "WebNote")}</h1>
<div class="source"><a href="${escapeHtml(state.url)}">${escapeHtml(state.url)}</a> • ${items.length} vurgu • ${escapeHtml(new Date().toLocaleString())}</div>
${itemsHtml}
${printScript}
</body></html>`;
}

function buildPrintBody() {
  // Returns inner HTML (with inline <style>) injected into print.html
  const items = getExportItems();
  const total = items.length;

  // Stats: color distribution + note count
  const colorCounts = {};
  let noteCount = 0;
  items.forEach((h) => {
    colorCounts[h.color] = (colorCounts[h.color] || 0) + 1;
    if (h.note && h.note.trim()) noteCount++;
  });
  const colorName = (v) => (COLORS.find((c) => c.value === v) || {}).name || "renk";

  // Favicon helper (Google s2)
  let faviconUrl = "";
  try {
    const u = new URL(state.url);
    faviconUrl = `https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(u.hostname)}`;
  } catch { /* ignore */ }

  const css = `
    .doc {
      font: 14px/1.6 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      color: #0f172a;
    }
    .doc a { color: #b45309; text-decoration: none; word-break: break-all; }
    .doc a:hover { text-decoration: underline; }

    .doc-header {
      position: relative;
      padding: 22px 24px 20px;
      border-radius: 16px;
      background:
        radial-gradient(120% 140% at 0% 0%, rgba(255,255,255,0.45), transparent 55%),
        linear-gradient(135deg, #fef9e7 0%, #fde68a 100%);
      color: #422006;
      border: 1px solid rgba(120, 90, 40, 0.18);
      box-shadow: 0 12px 32px rgba(202,138,4,0.18);
      overflow: hidden;
    }
    .doc-header::after {
      content: ""; position: absolute; right: -40px; bottom: -40px;
      width: 180px; height: 180px; border-radius: 50%;
      background: rgba(250,204,21,0.35);
      filter: blur(2px);
    }
    .doc-header-inner { position: relative; z-index: 1; }
    .doc-eyebrow {
      display: inline-flex; align-items: center; gap: 8px;
      font-size: 11px; letter-spacing: 0.12em; text-transform: uppercase;
      color: #92400e; font-weight: 700; margin-bottom: 10px;
    }
    .doc-eyebrow .dot { width: 6px; height: 6px; border-radius: 50%; background: #d97706; }
    .doc-title {
      margin: 0 0 10px; font-size: 24px; line-height: 1.25; font-weight: 700;
      letter-spacing: -0.01em;
      color: #422006;
    }
    .doc-source {
      display: flex; align-items: center; gap: 10px;
      font-size: 12px; color: #78350f;
      max-width: 100%;
    }
    .doc-source img {
      width: 18px; height: 18px; border-radius: 4px; background: rgba(255,255,255,0.9);
      flex: 0 0 auto;
    }
    .doc-source a { color: #78350f; }

    .doc-stats {
      display: flex; flex-wrap: wrap; gap: 8px;
      margin: 14px 0 0;
    }
    .stat {
      display: inline-flex; align-items: center; gap: 6px;
      background: rgba(255,255,255,0.65);
      border: 1px solid rgba(120, 90, 40, 0.20);
      color: #78350f;
      padding: 5px 10px; border-radius: 999px;
      font-size: 11px; font-weight: 600;
      backdrop-filter: blur(4px);
    }
    .stat b { font-weight: 700; }
    .stat .swatch {
      width: 10px; height: 10px; border-radius: 50%;
      border: 1px solid rgba(0,0,0,0.15);
    }

    .toc {
      margin: 22px 0 12px;
      padding: 14px 16px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 10px;
    }
    .toc h2 {
      margin: 0 0 8px; font-size: 12px; text-transform: uppercase;
      letter-spacing: 0.1em; color: #64748b; font-weight: 700;
    }
    .toc ol {
      margin: 0; padding-left: 20px; columns: 2; column-gap: 24px;
      font-size: 12px; color: #334155;
    }
    .toc li { padding: 2px 0; break-inside: avoid; }

    .items { margin-top: 18px; }
    .item {
      position: relative;
      background: #fff;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      padding: 16px 18px 14px 22px;
      margin: 12px 0;
      page-break-inside: avoid; break-inside: avoid;
      box-shadow: 0 1px 2px rgba(15,23,42,0.04);
    }
    .item::before {
      content: ""; position: absolute;
      left: 0; top: 12px; bottom: 12px; width: 4px;
      background: var(--c, #fde047);
      border-radius: 0 4px 4px 0;
    }
    .item-num {
      position: absolute; top: -10px; left: 12px;
      width: 24px; height: 24px; border-radius: 50%;
      background: linear-gradient(135deg, #f59e0b, #d97706);
      color: #fff; font-size: 11px; font-weight: 700;
      display: inline-flex; align-items: center; justify-content: center;
      box-shadow: 0 2px 6px rgba(202,138,4,0.35);
    }

    .quote-wrap { font-size: 14px; line-height: 1.85; color: #1f2937; }
    .quote {
      background: var(--c, #fde047);
      padding: 2px 6px;
      border-radius: 3px;
      box-decoration-break: clone;
      -webkit-box-decoration-break: clone;
    }

    .note {
      margin-top: 12px;
      padding: 10px 12px 10px 14px;
      background: #fffbeb;
      border-left: 3px solid #facc15;
      border-radius: 6px;
      white-space: pre-wrap;
      font-size: 13px; line-height: 1.55; color: #422006;
    }
    .note-label {
      display: inline-block; font-size: 10px; font-weight: 700; letter-spacing: 0.08em;
      text-transform: uppercase; color: #b45309; margin-bottom: 4px;
    }

    .meta {
      display: flex; gap: 10px; align-items: center;
      margin-top: 12px; padding-top: 10px;
      border-top: 1px dashed #e2e8f0;
      color: #94a3b8; font-size: 11px;
    }
    .meta .swatch {
      width: 10px; height: 10px; border-radius: 50%;
      background: var(--c, #fde047);
      border: 1px solid rgba(0,0,0,0.1);
    }
    .meta .dot-sep { opacity: 0.5; }

    .empty-state {
      padding: 60px 20px;
      text-align: center;
      color: #64748b;
      background: #f8fafc;
      border: 1px dashed #cbd5e1;
      border-radius: 12px;
      margin-top: 18px;
    }

    @media print {
      .doc-header {
        box-shadow: none;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .item, .note, .quote, .item::before, .item-num, .doc-header,
      .stat, .toc, .toc ol, .meta .swatch {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .item { box-shadow: none; }
    }
  `;

  // TOC (only if many items)
  let tocHtml = "";
  if (items.length >= 4) {
    tocHtml = `<nav class="toc"><h2>İçindekiler</h2><ol>` +
      items.map((h) => {
        const snip = (h.text || "").trim().slice(0, 70).replace(/\s+/g, " ");
        return `<li>${escapeHtml(snip)}${h.text.length > 70 ? "…" : ""}</li>`;
      }).join("") +
      `</ol></nav>`;
  }

  // Stats badges
  const statsHtml = `
    <div class="doc-stats">
      <span class="stat"><b>${total}</b> vurgu</span>
      ${noteCount ? `<span class="stat"><b>${noteCount}</b> notlu</span>` : ""}
      ${Object.entries(colorCounts).map(([color, n]) => `
        <span class="stat"><span class="swatch" style="background:${escapeHtml(color)}"></span><b>${n}</b> ${escapeHtml(colorName(color))}</span>
      `).join("")}
      <span class="stat">${escapeHtml(new Date().toLocaleDateString())}</span>
    </div>`;

  const headerHtml = `
    <header class="doc-header">
      <div class="doc-header-inner">
        <div class="doc-eyebrow"><span class="dot"></span>WebNote · Vurgu &amp; Notlar</div>
        <h1 class="doc-title" data-doc-title>${escapeHtml(state.title || "İsimsiz sayfa")}</h1>
        <div class="doc-source">
          ${faviconUrl ? `<img class="doc-favicon" src="${escapeHtml(faviconUrl)}" alt="" />` : ""}
          <a href="${escapeHtml(state.url)}" target="_blank" rel="noopener">${escapeHtml(state.url)}</a>
        </div>
        ${statsHtml}
      </div>
    </header>`;

  if (!items.length) {
    return `<style>${css}</style>
<div class="doc">
  ${headerHtml}
  <div class="empty-state">Bu görünümde dışa aktarılacak vurgu yok.</div>
</div>`;
  }

  const itemsHtml = items.map((h, i) => {
    const noteHtml = (h.note && h.note.trim())
      ? `<div class="note"><span class="note-label">Not</span><br>${escapeHtml(h.note)}</div>`
      : "";
    return `
      <article class="item" style="--c:${escapeHtml(h.color)}">
        <span class="item-num">${i + 1}</span>
        <div class="quote-wrap"><span class="quote">${escapeHtml(h.text)}</span></div>
        ${noteHtml}
        <div class="meta">
          <span class="swatch"></span>
          <span>${escapeHtml(colorName(h.color))}</span>
          <span class="dot-sep">·</span>
          <span>${escapeHtml(fmtTime(h.createdAt))}</span>
        </div>
      </article>`;
  }).join("");

  return `<style>${css}</style>
<div class="doc">
  ${headerHtml}
  ${tocHtml}
  <section class="items">${itemsHtml}</section>
</div>`;
}

async function exportAllPagesJSON() {
  return new Promise((resolve) => {
    chrome.storage.local.get(null, (all) => {
      const pages = {};
      Object.keys(all || {}).forEach((k) => {
        if (k.startsWith("webnote::")) pages[k.slice("webnote::".length)] = all[k];
      });
      const json = JSON.stringify({
        exportedAt: new Date().toISOString(),
        pageCount: Object.keys(pages).length,
        totalHighlights: Object.values(pages).reduce((a, b) => a + (b ? b.length : 0), 0),
        pages
      }, null, 2);
      resolve(json);
    });
  });
}

async function handleExport(fmt) {
  exportMenu.hidden = true;
  const base = buildBaseName();
  if (fmt === "json") {
    downloadFile(`${base}.json`, buildJSON(), "application/json");
    showToast("JSON indirildi");
  } else if (fmt === "md") {
    downloadFile(`${base}.md`, buildMarkdown(), "text/markdown;charset=utf-8");
    showToast("Markdown indirildi");
  } else if (fmt === "txt") {
    downloadFile(`${base}.txt`, buildPlainText(), "text/plain;charset=utf-8");
    showToast("TXT indirildi");
  } else if (fmt === "html") {
    downloadFile(`${base}.html`, buildHTML(false), "text/html;charset=utf-8");
    showToast("HTML indirildi");
  } else if (fmt === "pdf") {
    // Stash the printable body in storage; open print.html which renders + prints.
    const inner = buildPrintBody();
    const key = "webnote_print_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
    chrome.storage.local.set({ [key]: inner }, () => {
      const url = chrome.runtime.getURL(`print.html?key=${encodeURIComponent(key)}&auto=1`);
      chrome.tabs.create({ url });
      showToast("Yazdırma penceresi açıldı");
    });
  } else if (fmt === "copy") {
    try {
      await navigator.clipboard.writeText(buildPlainText());
      showToast("Panoya kopyalandı");
    } catch { showToast("Kopyalanamadı"); }
  } else if (fmt === "all-json") {
    const json = await exportAllPagesJSON();
    downloadFile(`webnote-backup-${todayStamp()}.json`, json, "application/json");
    showToast("Yedek indirildi");
  }
}

// ---------- events ----------
exportBtn.addEventListener("click", (e) => {
  e.stopPropagation();
  exportMenu.hidden = !exportMenu.hidden;
});
exportMenu.querySelectorAll(".menu-item").forEach((b) => {
  b.addEventListener("click", () => handleExport(b.dataset.fmt));
});
document.addEventListener("click", (e) => {
  if (!exportMenu.hidden && !exportMenu.contains(e.target) && e.target !== exportBtn) {
    exportMenu.hidden = true;
  }
});
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") exportMenu.hidden = true;
  if ((e.ctrlKey || e.metaKey) && e.key === "f") {
    e.preventDefault(); searchEl.focus();
  }
});

searchEl.addEventListener("input", () => {
  state.query = searchEl.value;
  render();
});

clearBtn.addEventListener("click", async () => {
  if (!state.highlights.length) return;
  if (!confirm(`Bu sayfadaki ${state.highlights.length} vurguyu silmek istediğine emin misin?`)) return;
  await send(state.tab.id, { type: "WEBNOTE_CLEAR_PAGE" });
  state.highlights = [];
  render();
  showToast("Tümü silindi");
});

// ---------- pages registry view ----------
const INDEX_KEY = "webnote::__index__";
const pagesBtn = document.getElementById("pagesBtn");
const pagesView = document.getElementById("pagesView");
const pagesBack = document.getElementById("pagesBack");
const pagesListEl = document.getElementById("pagesList");
const pagesSearch = document.getElementById("pagesSearch");
const pagesClearAll = document.getElementById("pagesClearAll");
const mainListEl = listEl;
const mainHeaderSearch = document.querySelector(".searchbar");
const mainFooter = document.querySelector("footer");

let pagesIndex = {}; // pageKey -> {url,title,count,noteCount,updatedAt}
let pagesQuery = "";

function loadPagesIndex() {
  return new Promise((resolve) => {
    chrome.storage.local.get([INDEX_KEY], (res) => {
      pagesIndex = (res && res[INDEX_KEY]) || {};
      resolve(pagesIndex);
    });
  });
}

async function backfillIndexIfEmpty() {
  // Older versions didn't keep an index; build one from existing webnote::* entries on first open.
  if (Object.keys(pagesIndex).length > 0) return;
  return new Promise((resolve) => {
    chrome.storage.local.get(null, (all) => {
      const idx = {};
      Object.keys(all || {}).forEach((k) => {
        if (!k.startsWith("webnote::") || k === INDEX_KEY || k.startsWith("webnote_print_")) return;
        const list = all[k];
        if (!Array.isArray(list) || list.length === 0) return;
        // best-effort: derive url from key suffix (origin+pathname); title unknown until visited
        const suffix = k.slice("webnote::".length);
        const noteCount = list.reduce((n, h) => n + (h && h.note && h.note.trim() ? 1 : 0), 0);
        idx[k] = {
          url: suffix,
          title: suffix,
          count: list.length,
          noteCount,
          updatedAt: list.reduce((m, h) => Math.max(m, (h && h.createdAt) || 0), 0)
        };
      });
      if (Object.keys(idx).length) {
        chrome.storage.local.set({ [INDEX_KEY]: idx }, () => {
          pagesIndex = idx;
          resolve();
        });
      } else {
        resolve();
      }
    });
  });
}

function fmtAgo(ts) {
  if (!ts) return "";
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60000);
  if (m < 1) return "az önce";
  if (m < 60) return `${m} dk önce`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} sa önce`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d} gün önce`;
  return new Date(ts).toLocaleDateString();
}

function renderPagesList() {
  const q = pagesQuery.trim().toLowerCase();
  const entries = Object.entries(pagesIndex)
    .filter(([key, info]) => {
      if (!info) return false;
      if (!q) return true;
      return (info.title || "").toLowerCase().includes(q)
          || (info.url || "").toLowerCase().includes(q);
    })
    .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0));

  if (!entries.length) {
    pagesListEl.innerHTML = `
      <div class="empty">
        <div class="ill">N</div>
        <h3>Henüz kayıtlı sayfa yok</h3>
        <p>Bir sayfada vurgu yaptığında burada görünür.</p>
      </div>`;
    return;
  }

  pagesListEl.innerHTML = entries.map(([key, info]) => {
    let host = "";
    try { host = new URL(info.url).hostname.replace(/^www\./, ""); } catch { host = info.url || ""; }
    const fav = host ? `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(host)}` : "";
    const title = info.title || info.url || "(başlıksız)";
    return `
      <div class="page-item" data-key="${escapeHtml(key)}">
        <div class="page-fav">${fav ? `<img src="${escapeHtml(fav)}" alt="" />` : ""}</div>
        <div class="page-body">
          <div class="page-title" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
          <div class="page-host" title="${escapeHtml(info.url || "")}">${escapeHtml(host || info.url || "")}</div>
          <div class="page-meta">
            <span class="page-pill"><b>${info.count || 0}</b> vurgu</span>
            ${info.noteCount ? `<span class="page-pill"><b>${info.noteCount}</b> not</span>` : ""}
            <span class="page-time">${escapeHtml(fmtAgo(info.updatedAt))}</span>
          </div>
        </div>
        <div class="page-actions">
          <button class="iconbtn" data-act="open" title="Sayfayı aç">${ICON.jump}</button>
          <button class="iconbtn danger" data-act="delete" title="Bu sayfanın kayıtlarını sil">${ICON.trash}</button>
        </div>
      </div>`;
  }).join("");

  pagesListEl.querySelectorAll(".page-item").forEach((row) => {
    const key = row.dataset.key;
    const info = pagesIndex[key];
    row.querySelector('[data-act="open"]').addEventListener("click", () => {
      if (info && info.url) chrome.tabs.create({ url: info.url });
    });
    row.querySelector('[data-act="delete"]').addEventListener("click", async () => {
      if (!confirm(`"${(info && info.title) || key}" sayfasındaki kayıtları silmek istiyor musun?`)) return;
      await deletePageEntry(key);
      renderPagesList();
      showToast("Sayfa silindi");
      // If we deleted the currently open page, refresh the main list too.
      if (state.tab && info && info.url === state.url) {
        state.highlights = [];
        render();
      }
    });
  });
}

function deletePageEntry(key) {
  return new Promise((resolve) => {
    chrome.storage.local.remove([key], () => {
      delete pagesIndex[key];
      chrome.storage.local.set({ [INDEX_KEY]: pagesIndex }, resolve);
    });
  });
}

async function openPagesView() {
  await loadPagesIndex();
  await backfillIndexIfEmpty();
  pagesView.hidden = false;
  mainListEl.hidden = true;
  mainHeaderSearch.hidden = true;
  mainFooter.hidden = true;
  pagesSearch.value = "";
  pagesQuery = "";
  renderPagesList();
}
function closePagesView() {
  pagesView.hidden = true;
  mainListEl.hidden = false;
  mainHeaderSearch.hidden = false;
  mainFooter.hidden = false;
}

pagesBtn.addEventListener("click", () => {
  if (pagesView.hidden) openPagesView(); else closePagesView();
});
pagesBack.addEventListener("click", closePagesView);
pagesSearch.addEventListener("input", () => {
  pagesQuery = pagesSearch.value;
  renderPagesList();
});
pagesClearAll.addEventListener("click", async () => {
  const n = Object.keys(pagesIndex).length;
  if (!n) return;
  if (!confirm(`${n} sayfanın TÜM vurguları silinecek. Emin misin?`)) return;
  const keys = Object.keys(pagesIndex);
  await new Promise((r) => chrome.storage.local.remove(keys, r));
  pagesIndex = {};
  await new Promise((r) => chrome.storage.local.set({ [INDEX_KEY]: {} }, r));
  renderPagesList();
  state.highlights = [];
  render();
  showToast("Tüm sayfalar silindi");
});

// ---------- boot ----------
async function load() {
  state.tab = await getActiveTab();
  if (!state.tab || !state.tab.id) return;
  const data = await send(state.tab.id, { type: "WEBNOTE_GET_PAGE_HIGHLIGHTS" });
  if (data) {
    state.highlights = data.highlights || [];
    state.url = data.url || state.tab.url || "";
    state.title = data.title || state.tab.title || "";
  } else {
    state.url = state.tab.url || "";
    state.title = state.tab.title || "";
    listEl.innerHTML = `<div class="empty"><h3>Bu sayfada çalışmıyor</h3><p>Tarayıcı sistem sayfaları (chrome://, eklenti sayfaları, web mağazası vb.) desteklenmez.</p></div>`;
    metaSub.textContent = state.title || state.url;
    return;
  }
  render();
}
load();
