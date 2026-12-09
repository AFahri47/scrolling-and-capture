# ScrollFrame - Save Video Frame

A lightweight Manifest V3 browser extension for Chrome, Edge, and Brave that lets you capture and save high-resolution frames from scrolling video feeds such as **TikTok**, **Instagram Reels**, **YouTube Shorts**, **X (Twitter)**, **Facebook**, and any standard HTML5 `<video>`.

![ScrollFrame Preview](store-assets/store-screenshot-1280x800.png)

## Features

- **Floating "Save Frame" Button**: Automatically tracks the active or hovered video as you scroll and places a floating capture button over the video—even when platforms put transparent overlays on top of `<video>`. Clicking it will not pause or toggle the video.
- **Right-Click Context Menu**: Adds **Save video frame as...** to the context menu and detects the underlying `<video>` at your cursor coordinates, bypassing platform click-intercept overlays.
- **Native Resolution + Automatic CORS Fallback**:
  - Captures frames directly at the video's native resolution (`videoWidth × videoHeight`) via `<canvas>`.
  - Automatically falls back to `captureVisibleTab` + bounding-box cropping if a cross-origin video taints the canvas.
- **Direct Save to Custom Subfolder**: Saves frames directly into a configurable subfolder inside your browser's `Downloads` directory (default: `Downloads/ScrollFrame/`) without prompting a "Save As" dialog every time (can be re-enabled in settings).
- **Customizable Popup Settings**:
  - One-click **Save Active Video Frame** button
  - Toggle floating button visibility
  - Toggle **"Save as..."** prompt
  - Custom save subfolder (inside `Downloads`)
  - Image format: **PNG** (lossless), **JPEG**, or **WebP**
  - Floating button position: **Top Right**, **Top Left**, **Bottom Right**, or **Bottom Left**

## Installation (Load Unpacked)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/<your-username>/scrollframe.git
   ```
2. Open `chrome://extensions` (or `edge://extensions` / `brave://extensions`) in your browser.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the project folder.
5. Open any video feed (TikTok, Reels, Shorts, etc.) and click **Save Frame** on the video, use the extension popup, or right-click → **Save video frame as...**.

> **Note**: If you reload the extension during development, refresh any already-open video tabs so the updated content script is injected.

## Project Structure

```text
video-frame-saver/
├── manifest.json      # Extension manifest (Manifest V3)
├── background.js      # Service worker (context menu, downloads, tab capture fallback)
├── content.js         # Shadow DOM overlay button, scroll/hover tracking, frame capture
├── popup.html         # Extension popup markup
├── popup.css          # Extension popup styles
├── popup.js           # Extension popup logic & synced settings
├── icons/
│   ├── icon16.png
│   ├── icon48.png
│   └── icon128.png
├── store-assets/
│   ├── store-screenshot-1280x800.png
│   └── promo-small-440x280.png
└── README.md
```

## Permissions Used

- `activeTab` & `<all_urls>`: Inject the floating capture button on video pages and run the `captureVisibleTab` fallback when a cross-origin video taints the canvas.
- `contextMenus`: Provide the **Save video frame as...** right-click menu item.
- `downloads`: Save captured frames to your `Downloads` folder.
- `storage`: Persist and sync your preferences (`chrome.storage.sync`).

## License

MIT
