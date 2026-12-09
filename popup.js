const DEFAULT_SETTINGS = {
  showButton: true,
  saveAs: false,
  saveFolder: 'ScrollFrame',
  format: 'png',
  buttonPosition: 'top-right',
};

const showButtonEl = document.getElementById('showButton');
const saveAsEl = document.getElementById('saveAs');
const saveFolderEl = document.getElementById('saveFolder');
const folderPreviewEl = document.getElementById('folderPreview');
const formatEl = document.getElementById('format');
const positionEl = document.getElementById('buttonPosition');
const captureBtn = document.getElementById('captureNowBtn');
const statusMsg = document.getElementById('statusMsg');

function sanitizeFolder(folder) {
  if (!folder || typeof folder !== 'string') return '';
  return folder
    .replace(/\\/g, '/')
    .split('/')
    .map((part) => part.replace(/[<>:"|?*\x00-\x1f]/g, '').trim())
    .filter((part) => part && part !== '.' && part !== '..')
    .join('/');
}

function updateFolderPreview() {
  const clean = sanitizeFolder(saveFolderEl.value);
  folderPreviewEl.textContent = clean ? clean : '(root)';
}

function setStatus(text, type = '') {
  statusMsg.textContent = text;
  statusMsg.className = `status-msg ${type}`.trim();
}

chrome.storage.sync.get(DEFAULT_SETTINGS, (items) => {
  showButtonEl.checked = items.showButton;
  saveAsEl.checked = items.saveAs;
  saveFolderEl.value = items.saveFolder ?? DEFAULT_SETTINGS.saveFolder;
  formatEl.value = items.format;
  positionEl.value = items.buttonPosition;
  updateFolderPreview();
});

function saveSettings() {
  updateFolderPreview();
  chrome.storage.sync.set({
    showButton: showButtonEl.checked,
    saveAs: saveAsEl.checked,
    saveFolder: sanitizeFolder(saveFolderEl.value),
    format: formatEl.value,
    buttonPosition: positionEl.value,
  });
}

showButtonEl.addEventListener('change', saveSettings);
saveAsEl.addEventListener('change', saveSettings);
saveFolderEl.addEventListener('input', saveSettings);
formatEl.addEventListener('change', saveSettings);
positionEl.addEventListener('change', saveSettings);

captureBtn.addEventListener('click', async () => {
  setStatus('Capturing...');
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) {
      setStatus('No active tab found.', 'error');
      return;
    }

    const response = await chrome.tabs.sendMessage(tab.id, { action: 'captureActiveVideo' });
    if (response?.ok) {
      setStatus('Frame captured!', 'ok');
    } else {
      setStatus('No playing or visible video found.', 'error');
    }
  } catch (err) {
    setStatus('Open a webpage with a video first.', 'error');
  }
});
