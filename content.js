(() => {
  if (window.__scrollFrameInitialized) return;
  window.__scrollFrameInitialized = true;

  const DEFAULT_SETTINGS = {
    showButton: true,
    saveAs: false,
    saveFolder: 'ScrollFrame',
    format: 'png',
    buttonPosition: 'top-right',
  };

  let settings = { ...DEFAULT_SETTINGS };
  let activeVideo = null;
  let hoveredVideo = null;
  let lastMouse = { x: -1, y: -1 };
  let lastContextCoords = null;
  let rafPending = false;
  let toastTimer = null;

  // Load initial settings & listen for updates
  chrome.storage.sync.get(DEFAULT_SETTINGS, (items) => {
    settings = { ...DEFAULT_SETTINGS, ...items };
    scheduleUpdate();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'sync') return;
    for (const [key, { newValue }] of Object.entries(changes)) {
      if (key in settings) settings[key] = newValue;
    }
    scheduleUpdate();
  });

  // Create isolated Shadow DOM UI
  const host = document.createElement('div');
  host.id = 'scrollframe-ext-root';
  host.style.cssText =
    'position:fixed;inset:0;pointer-events:none;z-index:2147483647;margin:0;padding:0;border:0;';

  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `
    <style>
      :host {
        all: initial;
      }
      .sf-btn {
        position: fixed;
        display: none;
        align-items: center;
        gap: 6px;
        padding: 7px 12px;
        border: 1px solid rgba(255, 255, 255, 0.22);
        border-radius: 999px;
        background: rgba(18, 18, 24, 0.78);
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        color: #ffffff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 12px;
        font-weight: 600;
        line-height: 1;
        cursor: pointer;
        pointer-events: auto;
        box-shadow: 0 4px 14px rgba(0, 0, 0, 0.35);
        transition: transform 0.14s ease, background 0.14s ease, opacity 0.14s ease;
        user-select: none;
        z-index: 2147483647;
      }
      .sf-btn:hover {
        background: rgba(254, 44, 85, 0.92);
        border-color: rgba(255, 255, 255, 0.4);
        transform: scale(1.04);
      }
      .sf-btn:active {
        transform: scale(0.96);
      }
      .sf-btn svg {
        width: 15px;
        height: 15px;
        flex-shrink: 0;
      }
      .sf-toast {
        position: fixed;
        bottom: 28px;
        left: 50%;
        transform: translateX(-50%) translateY(12px);
        padding: 9px 16px;
        border-radius: 999px;
        background: rgba(18, 18, 24, 0.9);
        border: 1px solid rgba(255, 255, 255, 0.18);
        color: #ffffff;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        font-size: 13px;
        font-weight: 500;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
        opacity: 0;
        pointer-events: none;
        transition: opacity 0.18s ease, transform 0.18s ease;
        z-index: 2147483647;
      }
      .sf-toast.visible {
        opacity: 1;
        transform: translateX(-50%) translateY(0);
      }
      .sf-toast.error {
        background: rgba(185, 28, 28, 0.92);
      }
    </style>
    <button class="sf-btn" type="button" title="Save current video frame">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
        <circle cx="12" cy="13" r="4"/>
      </svg>
      <span>Save Frame</span>
    </button>
    <div class="sf-toast" role="status" aria-live="polite"></div>
  `;

  const saveBtn = shadow.querySelector('.sf-btn');
  const toastEl = shadow.querySelector('.sf-toast');

  function ensureHostAttached() {
    if (!host.isConnected && document.documentElement) {
      document.documentElement.appendChild(host);
    }
  }
  ensureHostAttached();

  function showToast(text, isError = false) {
    ensureHostAttached();
    toastEl.textContent = text;
    toastEl.classList.toggle('error', isError);
    toastEl.classList.add('visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('visible');
    }, 2200);
  }

  function getVisibleRect(rect) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const left = Math.max(0, rect.left);
    const top = Math.max(0, rect.top);
    const right = Math.min(vw, rect.right);
    const bottom = Math.min(vh, rect.bottom);
    const width = Math.max(0, right - left);
    const height = Math.max(0, bottom - top);
    return { left, top, right, bottom, width, height };
  }

  function isVideoEligible(video) {
    if (!video || video.readyState < 2) return false;
    if (video.videoWidth === 0 || video.videoHeight === 0) return false;

    const style = window.getComputedStyle(video);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }

    const rect = video.getBoundingClientRect();
    if (rect.width < 140 || rect.height < 140) return false;

    const vis = getVisibleRect(rect);
    return vis.width >= 100 && vis.height >= 100;
  }

  function getVideoAtPoint(x, y) {
    if (x < 0 || y < 0) return null;
    const videos = Array.from(document.querySelectorAll('video')).filter(isVideoEligible);
    let best = null;
    let smallestArea = Infinity;

    for (const v of videos) {
      const r = v.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) {
        const area = r.width * r.height;
        if (area < smallestArea) {
          smallestArea = area;
          best = v;
        }
      }
    }
    return best;
  }

  function findBestActiveVideo() {
    if (hoveredVideo && isVideoEligible(hoveredVideo)) {
      return hoveredVideo;
    }

    const videos = Array.from(document.querySelectorAll('video')).filter(isVideoEligible);
    if (videos.length === 0) return null;

    let best = null;
    let bestScore = -1;

    for (const v of videos) {
      const rect = v.getBoundingClientRect();
      const vis = getVisibleRect(rect);
      const visibleArea = vis.width * vis.height;
      const totalArea = rect.width * rect.height;
      const visibleRatio = totalArea > 0 ? visibleArea / totalArea : 0;
      const playingBoost = !v.paused && !v.ended ? 2.5 : 1;
      const score = visibleArea * visibleRatio * playingBoost;

      if (score > bestScore) {
        bestScore = score;
        best = v;
      }
    }
    return best;
  }

  function positionButtonForVideo(video) {
    if (!video || !settings.showButton) {
      saveBtn.style.display = 'none';
      return;
    }

    ensureHostAttached();
    const rect = video.getBoundingClientRect();
    const vis = getVisibleRect(rect);
    if (vis.width < 100 || vis.height < 100) {
      saveBtn.style.display = 'none';
      return;
    }

    saveBtn.style.display = 'inline-flex';
    const btnRect = saveBtn.getBoundingClientRect();
    const margin = 12;

    let top = vis.top + margin;
    let left = vis.right - btnRect.width - margin;

    switch (settings.buttonPosition) {
      case 'top-left':
        top = vis.top + margin;
        left = vis.left + margin;
        break;
      case 'bottom-right':
        top = vis.bottom - btnRect.height - margin;
        left = vis.right - btnRect.width - margin;
        break;
      case 'bottom-left':
        top = vis.bottom - btnRect.height - margin;
        left = vis.left + margin;
        break;
      case 'top-right':
      default:
        top = vis.top + margin;
        left = vis.right - btnRect.width - margin;
        break;
    }

    top = Math.max(8, Math.min(window.innerHeight - btnRect.height - 8, top));
    left = Math.max(8, Math.min(window.innerWidth - btnRect.width - 8, left));

    saveBtn.style.top = `${Math.round(top)}px`;
    saveBtn.style.left = `${Math.round(left)}px`;
  }

  function updateOverlay() {
    rafPending = false;
    hoveredVideo = getVideoAtPoint(lastMouse.x, lastMouse.y);
    activeVideo = findBestActiveVideo();
    positionButtonForVideo(activeVideo);
  }

  function scheduleUpdate() {
    if (rafPending) return;
    rafPending = true;
    requestAnimationFrame(updateOverlay);
  }

  function getFormatDetails(format) {
    switch (format) {
      case 'jpeg':
        return { mime: 'image/jpeg', ext: 'jpg', quality: 0.95 };
      case 'webp':
        return { mime: 'image/webp', ext: 'webp', quality: 0.95 };
      case 'png':
      default:
        return { mime: 'image/png', ext: 'png', quality: 1.0 };
    }
  }

  function buildFilename(ext) {
    const hostPart = (location.hostname || 'video')
      .replace(/^www\./, '')
      .replace(/[^a-zA-Z0-9.-]/g, '_')
      .split('.')[0];
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
      now.getHours()
    )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
    return `frame-${hostPart}-${stamp}.${ext}`;
  }

  function downloadDataUrl(dataUrl, filename, saveAs, saveFolder) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(
          { action: 'downloadFrame', dataUrl, filename, saveAs, saveFolder },
          (response) => {
            if (chrome.runtime.lastError) {
              resolve({ ok: false, error: chrome.runtime.lastError.message });
            } else {
              resolve(response || { ok: false, error: 'No response from background' });
            }
          }
        );
      } catch (err) {
        resolve({
          ok: false,
          error: 'Extension was reloaded. Please refresh this page.',
        });
      }
    });
  }

  async function captureViaTabCrop(video, mime, quality) {
    const prevDisplay = saveBtn.style.display;
    const prevToast = toastEl.classList.contains('visible');
    saveBtn.style.display = 'none';
    toastEl.classList.remove('visible');

    // Wait two frames so the button is completely hidden from the rendered tab
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const tabCapture = await new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ action: 'captureVisibleTab' }, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
          } else {
            resolve(resp || { ok: false, error: 'Capture failed' });
          }
        });
      } catch (err) {
        resolve({
          ok: false,
          error: 'Extension was reloaded. Please refresh this page.',
        });
      }
    });

    saveBtn.style.display = prevDisplay;
    if (prevToast) toastEl.classList.add('visible');

    if (!tabCapture.ok || !tabCapture.dataUrl) {
      throw new Error(tabCapture.error || 'Tab capture failed');
    }

    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Failed to load captured tab image'));
      i.src = tabCapture.dataUrl;
    });

    const vis = getVisibleRect(video.getBoundingClientRect());
    const dpr = window.devicePixelRatio || 1;
    const sx = Math.round(vis.left * dpr);
    const sy = Math.round(vis.top * dpr);
    const sw = Math.max(1, Math.round(vis.width * dpr));
    const sh = Math.max(1, Math.round(vis.height * dpr));

    const canvas = document.createElement('canvas');
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);

    return canvas.toDataURL(mime, quality);
  }

  async function captureVideoFrame(video, forceSaveAs = null) {
    if (!video || !isVideoEligible(video)) {
      showToast('No active video found to capture', true);
      return;
    }

    const { mime, ext, quality } = getFormatDetails(settings.format);
    const filename = buildFilename(ext);
    const saveAs = forceSaveAs !== null ? forceSaveAs : settings.saveAs;

    let dataUrl = null;
    let usedFallback = false;

    try {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      dataUrl = canvas.toDataURL(mime, quality);
    } catch (err) {
      // Cross-origin tainted canvas: fall back to visible tab capture + crop
      try {
        usedFallback = true;
        dataUrl = await captureViaTabCrop(video, mime, quality);
      } catch (fallbackErr) {
        showToast(`Failed to capture frame: ${fallbackErr.message}`, true);
        return;
      }
    }

    const result = await downloadDataUrl(dataUrl, filename, saveAs, settings.saveFolder);
    if (result.ok) {
      showToast(usedFallback ? 'Frame saved (screen crop)' : 'Frame saved!');
    } else if (!result.error || !result.error.toLowerCase().includes('cancel')) {
      showToast(`Download failed: ${result.error || 'Unknown error'}`, true);
    }
  }

  // Prevent clicking our button from triggering play/pause on the video underneath
  for (const evt of ['mousedown', 'mouseup', 'pointerdown', 'pointerup']) {
    saveBtn.addEventListener(evt, (e) => {
      e.stopPropagation();
    });
  }

  saveBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    captureVideoFrame(activeVideo || findBestActiveVideo());
  });

  // Track mouse for hover detection over transparent video overlays
  document.addEventListener(
    'mousemove',
    (e) => {
      lastMouse = { x: e.clientX, y: e.clientY };
      scheduleUpdate();
    },
    { passive: true }
  );

  // Track right-click coordinates for context menu "Save video frame as..."
  document.addEventListener(
    'contextmenu',
    (e) => {
      lastContextCoords = { x: e.clientX, y: e.clientY, time: Date.now() };
    },
    true
  );

  // Update button position on scroll, resize, or video playback changes
  window.addEventListener('scroll', scheduleUpdate, { capture: true, passive: true });
  window.addEventListener('resize', scheduleUpdate, { passive: true });
  document.addEventListener('play', scheduleUpdate, true);
  document.addEventListener('loadeddata', scheduleUpdate, true);
  document.addEventListener('ended', scheduleUpdate, true);

  // Observe infinite-scroll DOM changes (TikTok, Reels, Shorts)
  const observer = new MutationObserver(() => {
    scheduleUpdate();
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  // Handle commands from background (context menu) and popup
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message.action === 'captureContextVideo') {
      let target = null;
      if (lastContextCoords && Date.now() - lastContextCoords.time < 10000) {
        target = getVideoAtPoint(lastContextCoords.x, lastContextCoords.y);
      }
      if (!target) {
        target = activeVideo || findBestActiveVideo();
      }
      if (target) {
        captureVideoFrame(target);
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false });
      }
      return true;
    }

    if (message.action === 'captureActiveVideo') {
      const target = activeVideo || findBestActiveVideo();
      if (target) {
        captureVideoFrame(target);
        sendResponse({ ok: true });
      } else {
        sendResponse({ ok: false });
      }
      return true;
    }

    return false;
  });
})();
