import type { Profile, Section } from "./types";

export const sections: Section[] = ["transcript", "session_meta", "tool_trace", "system_context", "memory_context", "workspace_context", "collaboration_context"];

export const builtins: Profile[] = [
  { id: "reading", name: "", sections: ["transcript"], timestamps: false, appendix: true, toolDetail: "summary", split: false },
  { id: "audit", name: "", sections: ["transcript", "session_meta", "tool_trace"], timestamps: true, appendix: true, toolDetail: "summary", split: false },
  { id: "forensics", name: "", sections: [...sections], timestamps: true, appendix: true, toolDetail: "full", split: true }
];

export function resolveLanguage(preference: string, preferredLanguages: string[]): "zh" | "en" {
  if (preference === "zh" || preference === "en") return preference;
  return /^zh(?:[-_]|$)/i.test(preferredLanguages[0]?.trim() ?? "") ? "zh" : "en";
}

export function validProfile(value: unknown): value is Profile {
  if (!value || typeof value !== "object") return false;
  const p = value as Profile;
  return typeof p.id === "string" && typeof p.name === "string" &&
    Array.isArray(p.sections) && p.sections.every((s) => sections.includes(s)) &&
    typeof p.timestamps === "boolean" && typeof p.appendix === "boolean" &&
    typeof p.split === "boolean" && ["summary", "full"].includes(p.toolDetail);
}
