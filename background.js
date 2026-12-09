const DEFAULT_SETTINGS = {
  showButton: true,
  saveAs: false,
  saveFolder: 'ScrollFrame',
  format: 'png',
  buttonPosition: 'top-right',
};

function sanitizeFolder(folder) {
  if (!folder || typeof folder !== 'string') return '';
  return folder
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => part.replace(/[<>:"|?*\x00-\x1f]/g, '').trim())
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
}

function ensureContextMenu() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: 'save-video-frame',
      title: 'Save video frame as...',
      contexts: ['all'],
    });
  });
}

chrome.runtime.onInstalled.addListener((details) => {
  chrome.storage.sync.get(null, (existing) => {
    const next = { ...DEFAULT_SETTINGS, ...existing };
    if (details.reason === 'update' && !('saveFolder' in existing)) {
      next.saveAs = false;
      next.saveFolder = DEFAULT_SETTINGS.saveFolder;
    }
    chrome.storage.sync.set(next);
  });
  ensureContextMenu();
});

chrome.runtime.onStartup.addListener(() => {
  ensureContextMenu();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== 'save-video-frame' || !tab?.id) return;

  const options = typeof info.frameId === 'number' ? { frameId: info.frameId } : undefined;
  chrome.tabs.sendMessage(tab.id, { action: 'captureContextVideo' }, options).catch(() => {
    // Frame may not have a content script or no video under cursor
  });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'downloadFrame') {
    chrome.storage.sync.get(DEFAULT_SETTINGS, (settings) => {
      const folder = sanitizeFolder(
        message.saveFolder !== undefined ? message.saveFolder : settings.saveFolder
      );
      const filename = folder ? `${folder}/${message.filename}` : message.filename;
      const saveAs =
        typeof message.saveAs === 'boolean' ? message.saveAs : Boolean(settings.saveAs);

      chrome.downloads.download(
        {
          url: message.dataUrl,
          filename,
          saveAs,
          conflictAction: 'uniquify',
        },
        (downloadId) => {
          if (chrome.runtime.lastError) {
            sendResponse({ ok: false, error: chrome.runtime.lastError.message });
          } else {
            sendResponse({ ok: true, downloadId });
          }
        }
      );
    });
    return true;
  }

  if (message.action === 'captureVisibleTab') {
    const windowId = sender.tab?.windowId ?? chrome.windows.WINDOW_ID_CURRENT;
    chrome.tabs.captureVisibleTab(windowId, { format: 'png' }, (dataUrl) => {
      if (chrome.runtime.lastError || !dataUrl) {
        sendResponse({
          ok: false,
          error: chrome.runtime.lastError?.message || 'Failed to capture tab',
        });
      } else {
        sendResponse({ ok: true, dataUrl });
      }
    });
    return true;
  }

  return false;
});
