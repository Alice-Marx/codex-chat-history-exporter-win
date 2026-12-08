import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from "electron";
import type { IpcMainInvokeEvent } from "electron";
import { readFile, rename, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { Worker } from "node:worker_threads";
import { builtins, resolveLanguage, validProfile } from "./core/profile";
import type { LanguagePreference, Profile, Session } from "./core/types";

interface Settings {
  language: LanguagePreference;
  root: string;
  output: string;
  profiles: Profile[];
  exportProfile?: Profile;
}

const appId = "com.codexchatexporter.windows";
app.setAppUserModelId(appId);
if (!app.requestSingleInstanceLock()) app.quit();
else start();

function start() {
  let main: BrowserWindow;
  let settings: Settings;
  let settingsFile: string;
  let settingsQueue: Promise<void> = Promise.resolve();
  let sessions: Session[] = [];
  let scannedRoot = "";
  let lastOutput = "";
  let busy = false;
  let closing = false;
  let scanNumber = 0;
  const systemLanguage = () => resolveLanguage("system", app.getPreferredSystemLanguages());
  const language = () => resolveLanguage(settings.language, app.getPreferredSystemLanguages());

  function handle(channel: string, fn: (arg: any) => unknown) {
    ipcMain.handle(channel, (event: IpcMainInvokeEvent, arg: unknown) => {
      if (event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error("Invalid sender");
      return fn(arg);
    });
  }

  function save(next: Settings) {
    settings = next;
    const snapshot = JSON.stringify(next, null, 2);
    const write = settingsQueue.catch(() => {}).then(async () => {
      await writeFile(settingsFile + ".tmp", snapshot, "utf8");
      await rename(settingsFile + ".tmp", settingsFile);
    });
    settingsQueue = write;
    return write;
  }

  function run<T>(data: unknown, onProgress?: (progress: { done: number; total: number }) => void): Promise<T> {
    const worker = new Worker(join(__dirname, "worker.js"), { workerData: data });
    return new Promise((resolve, reject) => {
      worker.on("message", (message) => {
        if (message.progress) onProgress?.(message.progress);
        else if ("error" in message) reject(new Error(message.error));
        else resolve(message.result as T);
      });
      worker.on("error", reject);
      worker.on("exit", (code) => reject(new Error("History worker finished before returning a result (" + code + ")")));
    });
  }

  app.on("second-instance", () => {
    if (!main || main.isDestroyed()) return;
    if (main.isMinimized()) main.restore();
    main.focus();
  });
  app.on("window-all-closed", () => app.quit());

  void app.whenReady().then(async () => {
    Menu.setApplicationMenu(null);
    const root = resolve(process.env.CODEX_HOME || join(app.getPath("home"), ".codex"));
    settingsFile = join(app.getPath("userData"), "settings.json");
    let old: Partial<Settings> = {};
    try { old = JSON.parse(await readFile(settingsFile, "utf8")) || {}; } catch { /* Defaults also recover an unreadable settings file. */ }
    settings = {
      language: old.language === "zh" || old.language === "en" ? old.language : "system",
      root: typeof old.root === "string" && isAbsolute(old.root) ? old.root : root,
      output: typeof old.output === "string" && isAbsolute(old.output) ? old.output : join(app.getPath("documents"), "Codex Exports"),
      profiles: Array.isArray(old.profiles) ? old.profiles.filter(validProfile) : [],
      exportProfile: validProfile(old.exportProfile) ? old.exportProfile : undefined
    };

    handle("initialize", () => ({ settings, systemLanguage: systemLanguage(), builtins }));
    handle("select-language", async (preference) => {
      if (!["system", "zh", "en"].includes(preference)) throw new Error("Unknown language");
      await save({ ...settings, language: preference });
      return systemLanguage();
    });
    handle("save-profiles", async (profiles) => {
      if (!Array.isArray(profiles) || !profiles.every(validProfile)) throw new Error("Invalid custom modes");
      await save({ ...settings, profiles });
    });
    handle("save-options", async (profile) => {
      if (!validProfile(profile)) throw new Error("Invalid export options");
      await save({ ...settings, exportProfile: profile });
    });
    handle("choose-directory", async (kind) => {
      if (kind !== "root" && kind !== "output") throw new Error("Unknown directory type");
      const title = language() === "zh"
        ? kind === "root" ? "选择 Codex 数据目录" : "选择导出目录"
        : kind === "root" ? "Choose Codex data folder" : "Choose export folder";
      const result = await dialog.showOpenDialog(main, {
        title, defaultPath: settings[kind as "root" | "output"], properties: ["openDirectory", "createDirectory", "dontAddToRecent"]
      });
      if (result.canceled) return null;
      const path = result.filePaths[0];
      await save({ ...settings, [kind]: path });
      return path;
    });
    handle("scan", async () => {
      const current = ++scanNumber;
      const root = settings.root;
      const result = await run<{ sessions: Session[]; skipped: number }>({ action: "scan", root });
      if (current === scanNumber && root === settings.root) {
        sessions = result.sessions;
        scannedRoot = root;
      }
      return result;
    });
    handle("export", async ({ ids, profile, label }) => {
      if (busy) throw new Error("An export is in progress");
      if (scannedRoot !== settings.root) throw new Error("Scan the selected data folder before exporting");
      if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string") || !validProfile(profile) ||
          !profile.sections.length || typeof label !== "string") throw new Error("Invalid export request");
      busy = true;
      try {
        const result = await run<{ directory: string; path: string; count: number; issues: number }>({
          action: "export", sessions, selected: ids,
          options: { root: settings.root, output: settings.output, language: language(), profile, label }
        }, (progress) => {
          if (!main.isDestroyed()) main.webContents.send("export-progress", progress);
        });
        lastOutput = result.directory;
        return result;
      } finally {
        busy = false;
      }
    });
    handle("open-export", async () => {
      if (!lastOutput) return;
      const error = await shell.openPath(lastOutput);
      if (error) throw new Error(error);
    });

    main = new BrowserWindow({
      width: 1360, height: 910, minWidth: 770, minHeight: 590, show: false, backgroundColor: "#f1f4f8",
      title: "Codex Chat Exporter",
      icon: join(app.getAppPath(), "media", "desktop-app.ico"),
      webPreferences: {
        preload: join(__dirname, "preload.js"), contextIsolation: true, sandbox: true, nodeIntegration: false,
        spellcheck: false
      }
    });
    main.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    main.webContents.session.webRequest.onBeforeRequest(
      { urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] }, (_request, callback) => callback({ cancel: true })
    );
    main.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    main.webContents.on("will-navigate", (event) => event.preventDefault());
    main.once("ready-to-show", () => main.show());
    main.on("close", (event) => {
      event.preventDefault();
      if (busy || closing) return;
      closing = true;
      const destroy = () => { if (!main.isDestroyed()) main.destroy(); };
      void settingsQueue.then(destroy, destroy);
    });
    await main.loadFile(join(app.getAppPath(), "src", "renderer", "index.html"));
  }).catch((error: Error) => {
    dialog.showErrorBox("Codex Chat Exporter", error.message);
    app.quit();
  });
}
