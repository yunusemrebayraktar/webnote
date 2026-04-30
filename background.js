// WebNote background service worker (MV3)
// Lightweight: sets up context menu and forwards open-popup requests.

const MENU_ID = "webnote-highlight-selection";

chrome.runtime.onInstalled.addListener(() => {
  try {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "WebNote: Seçimi vurgula",
      contexts: ["selection"]
    });
  } catch (e) {
    // ignore duplicate id
  }
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === MENU_ID && tab && tab.id != null) {
    chrome.tabs.sendMessage(tab.id, { type: "WEBNOTE_HIGHLIGHT_SELECTION" });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "WEBNOTE_OPEN_POPUP") {
    // Popups can only be opened from a user gesture; no-op here.
    sendResponse({ ok: true });
  }
  return true;
});
