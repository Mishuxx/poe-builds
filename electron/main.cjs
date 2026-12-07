const {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  globalShortcut,
  ipcMain,
  screen,
  shell,
} = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const OVERLAY_URL = process.env.OVERLAY_URL || "http://localhost:3000/overlay";

let win = null;
let clickThrough = false;
let logPath = null;
let logOffset = 0;
let logTimer = null;

const CANDIDATE_LOGS = [
  "C:\\Program Files (x86)\\Steam\\steamapps\\common\\Path of Exile\\logs\\Client.txt",
  "D:\\SteamLibrary\\steamapps\\common\\Path of Exile\\logs\\Client.txt",
  "E:\\SteamLibrary\\steamapps\\common\\Path of Exile\\logs\\Client.txt",
  "C:\\Program Files (x86)\\Grinding Gear Games\\Path of Exile\\logs\\Client.txt",
  "D:\\Grinding Gear Games\\Path of Exile\\logs\\Client.txt",
];

function detectClientLog() {
  for (const p of CANDIDATE_LOGS) {
    try {
      if (fs.existsSync(p)) return p;
    } catch {}
  }
  return null;
}

function startWatchingLog(filePath) {
  if (logTimer) clearInterval(logTimer);
  logPath = filePath;
  if (!filePath || !fs.existsSync(filePath)) {
    logPath = null;
    return { path: null, watching: false };
  }
  try {
    logOffset = fs.statSync(filePath).size;
  } catch {
    logOffset = 0;
  }

  logTimer = setInterval(() => {
    if (!logPath || !win || win.isDestroyed()) return;
    try {
      const size = fs.statSync(logPath).size;
      if (size < logOffset) logOffset = size; // file truncated/rotated
      if (size <= logOffset) return;
      const len = Math.min(size - logOffset, 65536);
      const fd = fs.openSync(logPath, "r");
      const buf = Buffer.alloc(len);
      fs.readSync(fd, buf, 0, len, logOffset);
      fs.closeSync(fd);
      logOffset += len;

      const lines = buf.toString("utf8").split(/\r?\n/);
      for (const line of lines) {
        const lvl = line.match(/:\s+([^\s]+)\s+\([^)]+\)\s+is now level\s+(\d+)/i);
        if (lvl) {
          win.webContents.send("level-up", { character: lvl[1], level: Number(lvl[2]) });
          continue;
        }
        const zone = line.match(/:\s+You have entered\s+(.+?)\.?\s*$/i);
        if (zone) {
          win.webContents.send("zone-change", { zone: zone[1] });
        }
      }
    } catch {}
  }, 1500);

  return { path: logPath, watching: true };
}

function createWindow() {
  const { width } = screen.getPrimaryDisplay().workAreaSize;
  const winW = 430;
  const winH = 620;

  win = new BrowserWindow({
    width: winW,
    height: winH,
    x: Math.max(20, width - winW - 24),
    y: 40,
    frame: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Stay above Borderless Windowed Fullscreen games on Windows
  win.setAlwaysOnTop(true, "screen-saver");
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.loadURL(OVERLAY_URL);

  win.on("closed", () => {
    win = null;
  });
}

function setClickThrough(enabled) {
  clickThrough = enabled;
  if (!win || win.isDestroyed()) return;
  win.setIgnoreMouseEvents(enabled, { forward: true });
  win.webContents.send("click-through", enabled);
}

app.whenReady().then(() => {
  createWindow();

  const found = detectClientLog();
  if (found) startWatchingLog(found);

  // Shift+Space: Show / Hide overlay
  globalShortcut.register("Shift+Space", () => {
    if (!win) return;
    if (win.isVisible()) win.hide();
    else {
      win.showInactive();
      win.setAlwaysOnTop(true, "screen-saver");
    }
  });

  // Shift+F8: Toggle click-through mode
  globalShortcut.register("Shift+F8", () => {
    setClickThrough(!clickThrough);
  });

  // Ctrl+D: Read clipboard item and show overlay
  globalShortcut.register("CommandOrControl+D", () => {
    if (!win) return;
    const text = clipboard.readText();
    if (!win.isVisible()) {
      win.showInactive();
      win.setAlwaysOnTop(true, "screen-saver");
    }
    if (clickThrough) setClickThrough(false);
    win.webContents.send("clipboard-item", text);
  });
});

ipcMain.handle("read-clipboard", () => clipboard.readText());
ipcMain.handle("get-log-status", () => ({ path: logPath, watching: !!logPath }));
ipcMain.handle("pick-log-file", async () => {
  if (!win) return { path: logPath, watching: !!logPath };
  const res = await dialog.showOpenDialog(win, {
    title: "Select Path of Exile Client.txt",
    filters: [{ name: "PoE Log", extensions: ["txt"] }],
    properties: ["openFile"],
  });
  if (res.canceled || !res.filePaths[0]) return { path: logPath, watching: !!logPath };
  return startWatchingLog(res.filePaths[0]);
});
ipcMain.on("toggle-click-through", () => setClickThrough(!clickThrough));
ipcMain.on("hide-overlay", () => win && win.hide());
ipcMain.on("open-external", (_ev, url) => {
  if (typeof url === "string" && /^https?:\/\//i.test(url)) shell.openExternal(url);
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  if (logTimer) clearInterval(logTimer);
});

app.on("window-all-closed", () => {
  app.quit();
});
