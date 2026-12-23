import { app, BrowserWindow, dialog, shell } from "electron";
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

let serverProcess = null;
let mainWindow = null;

function appRoot() {
  if (app.isPackaged) return path.join(process.resourcesPath, "app");
  return path.join(here, "..", ".next", "standalone");
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
    server.on("error", reject);
  });
}

function waitForServer(port, timeoutMs) {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const request = http.get({ host: "127.0.0.1", port, path: "/" }, (response) => {
        response.resume();
        if (response.statusCode && response.statusCode < 500) resolve();
        else retry();
      });
      request.on("error", retry);
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) reject(new Error("模板台启动超时"));
      else setTimeout(tick, 250);
    };
    tick();
  });
}

async function startServer() {
  const root = appRoot();
  const serverJs = path.join(root, "server.js");
  if (!fs.existsSync(serverJs)) {
    throw new Error("没有找到模板台程序文件。请先完成桌面版构建。");
  }
  const port = await freePort();
  const dataDir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dataDir, { recursive: true });
  serverProcess = spawn(process.execPath, [serverJs], {
    cwd: root,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      NODE_ENV: "production",
      HOSTNAME: "127.0.0.1",
      PORT: String(port),
      MOBAN_DESKTOP: "1",
      MOBAN_APP_ROOT: root,
      MOBAN_DATA_DIR: dataDir,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  serverProcess.stdout.on("data", (chunk) => {
    log += chunk.toString();
  });
  serverProcess.stderr.on("data", (chunk) => {
    log += chunk.toString();
  });
  serverProcess.on("exit", (code) => {
    if (code && mainWindow) {
      dialog.showErrorBox("招采合同模板台", `程序已退出（${code}）。\n${log.slice(-800)}`);
    }
  });
  await waitForServer(port, 30000);
  return port;
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: "招采合同模板台",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("http://127.0.0.1:") || url.startsWith("blob:") || url.startsWith("data:")) {
      return { action: "allow" };
    }
    void shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-download", (_event, item) => {
    item.setSaveDialogOptions({
      title: "保存导出文件",
      defaultPath: path.join(app.getPath("downloads"), item.getFilename()),
    });
  });
  void mainWindow.loadURL(`http://127.0.0.1:${port}/`);
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function stopServer() {
  if (!serverProcess || serverProcess.killed) return;
  serverProcess.kill();
  serverProcess = null;
}

const locked = app.requestSingleInstanceLock();
if (!locked) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
  app.whenReady().then(async () => {
    try {
      const port = await startServer();
      createWindow(port);
    } catch (error) {
      const message = error instanceof Error ? error.message : "启动失败";
      dialog.showErrorBox("招采合同模板台", message);
      app.quit();
    }
  });
  app.on("window-all-closed", () => {
    stopServer();
    app.quit();
  });
  app.on("before-quit", stopServer);
}
