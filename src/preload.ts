import { contextBridge, ipcRenderer } from "electron";
import type { LanguagePreference, Profile } from "./core/types";

contextBridge.exposeInMainWorld("archive", {
  initialize: () => ipcRenderer.invoke("initialize"),
  language: (preference: LanguagePreference) => ipcRenderer.invoke("select-language", preference),
  choose: (kind: "root" | "output") => ipcRenderer.invoke("choose-directory", kind),
  scan: () => ipcRenderer.invoke("scan"),
  saveProfiles: (profiles: Profile[]) => ipcRenderer.invoke("save-profiles", profiles),
  saveOptions: (profile: Profile) => ipcRenderer.invoke("save-options", profile),
  export: (ids: string[], profile: Profile, label: string) => ipcRenderer.invoke("export", { ids, profile, label }),
  open: () => ipcRenderer.invoke("open-export"),
  onProgress: (fn: (p: { done: number; total: number }) => void) => {
    ipcRenderer.on("export-progress", (_event, progress) => fn(progress));
  }
});
