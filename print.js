/* WebNote — print page bootstrap */
(function () {
  const params = new URLSearchParams(location.search);
  const key = params.get("key");
  const auto = params.get("auto") === "1";
  const content = document.getElementById("content");

  document.getElementById("printBtn").addEventListener("click", () => window.print());
  document.getElementById("closeBtn").addEventListener("click", () => window.close());
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && (e.key === "p" || e.key === "P")) {
      // let browser handle, but ensure focus
    } else if (e.key === "Escape") {
      window.close();
    }
  });

  if (!key) {
    content.innerHTML = '<div style="padding:40px;text-align:center;color:#64748b">İçerik bulunamadı.</div>';
    return;
  }
  chrome.storage.local.get([key], (res) => {
    const html = res && res[key];
    if (!html) {
      content.innerHTML = '<div style="padding:40px;text-align:center;color:#64748b">İçerik bulunamadı veya süresi doldu.</div>';
      return;
    }
    content.innerHTML = html;
    // Hide broken favicon images (CSP forbids inline onerror)
    content.querySelectorAll("img.doc-favicon").forEach((img) => {
      img.addEventListener("error", () => { img.style.display = "none"; });
    });
    const titleEl = content.querySelector("[data-doc-title]");
    if (titleEl && titleEl.textContent) {
      document.title = "WebNote — " + titleEl.textContent.trim().slice(0, 80);
    }
    chrome.storage.local.remove(key, () => {});
    if (auto) {
      window.requestAnimationFrame(() => setTimeout(() => window.print(), 350));
    }
  });
})();
