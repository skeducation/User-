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

let mainWindow;

function isWebUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function isTrustedAppUrl(value) {
  try {
    const url = new URL(value);
    return url.hostname === HOME_HOST || url.hostname.endsWith(".firebaseapp.com") ||
      url.hostname.endsWith(".web.app") || AUTH_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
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
    if (isTrustedAppUrl(url)) {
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
    if (isWebUrl(url)) shell.openExternal(url);
    return { action: "deny" };
  });

  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isTrustedAppUrl(url)) {
      event.preventDefault();
      if (isWebUrl(url)) shell.openExternal(url);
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
    const allowed = isTrustedAppUrl(origin) &&
      ["media", "notifications", "fullscreen", "clipboard-read"].includes(permission);
    callback(Boolean(allowed));
  });
  ses.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return isTrustedAppUrl(requestingOrigin) &&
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
