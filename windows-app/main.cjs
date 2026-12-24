const { app, BrowserWindow, shell, session } = require("electron");

const HOME_URL = "https://himapps000122.vercel.app/";
const HOME_HOST = new URL(HOME_URL).hostname;
const AUTH_HOSTS = new Set([
  HOME_HOST,
  "accounts.google.com",
  "apis.google.com",
  "identitytoolkit.googleapis.com",
  "securetoken.googleapis.com",
  "www.googleapis.com"
]);
const SOCIAL_HOSTS = new Set([
  "wa.me", "whatsapp.com", "t.me", "telegram.me",
  "telegram.org", "youtube.com", "youtu.be", "youtube-nocookie.com"
]);

let mainWindow;

function getHttpUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

function isTrustedAuthUrl(value) {
  try {
    const url = new URL(value);
    return AUTH_HOSTS.has(url.hostname) ||
      url.hostname.endsWith(".firebaseapp.com") ||
      url.hostname.endsWith(".web.app");
  } catch {
    return false;
  }
}

function isSocialUrl(value) {
  const url = getHttpUrl(value);
  if (!url) return false;
  const host = url.hostname.toLowerCase();
  return [...SOCIAL_HOSTS].some(domain => host === domain || host.endsWith("." + domain));
}

function openExternal(value) {
  if (getHttpUrl(value)) shell.openExternal(value);
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1366,
    height: 900,
    minWidth: 900,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#101114",
    title: "HIM APP",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      autoplayPolicy: "no-user-gesture-required"
    }
  });

  mainWindow.once("ready-to-show", () => mainWindow.show());

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isTrustedAuthUrl(url)) {
      return {
        action: "allow",
        overrideBrowserWindowOptions: {
          width: 980,
          height: 760,
          autoHideMenuBar: true,
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true
          }
        }
      };
    }

    if (isSocialUrl(url)) openExternal(url);
    else if (getHttpUrl(url) && mainWindow && !mainWindow.isDestroyed()) mainWindow.loadURL(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isSocialUrl(url)) {
      event.preventDefault();
      openExternal(url);
    }
  });

  mainWindow.webContents.on("will-attach-webview", event => event.preventDefault());
  mainWindow.webContents.on("will-prevent-unload", event => event.preventDefault());

  mainWindow.loadURL(HOME_URL);
  mainWindow.on("closed", () => { mainWindow = null; });
}

app.whenReady().then(() => {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_webContents, permission, callback, details) => {
    const origin = details && details.requestingUrl;
    const allowed = isTrustedAuthUrl(origin) &&
      ["media", "notifications", "fullscreen", "clipboard-read"].includes(permission);
    callback(Boolean(allowed));
  });
  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return isTrustedAuthUrl(requestingOrigin) &&
      ["media", "notifications", "fullscreen", "clipboard-read"].includes(permission);
  });

  createWindow();
  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
