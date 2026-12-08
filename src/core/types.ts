export type Language = "zh" | "en";
export type LanguagePreference = "system" | Language;
export type Section = "transcript" | "session_meta" | "system_context" | "memory_context" |
  "workspace_context" | "collaboration_context" | "tool_trace";
export type ExportSectionId = Section;

export interface Profile {
  id: string;
  name: string;
  sections: Section[];
  timestamps: boolean;
  appendix: boolean;
  toolDetail: "summary" | "full";
  split: boolean;
}

export interface Session {
  id: string;
  title: string;
  cwd: string;
  created: string;
  updated: string;
  originator: string;
  source: string;
  relation: "main" | "child" | "internal";
  parent?: string;
  children: number;
  archived: boolean;
  rollout?: string;
  database?: string;
}

export type RecordData = Record<string, unknown>;
export type Block = { text: string } | { image: string; fallback?: string };
export type Entry =
  | { kind: "user" | "assistant"; time: string; blocks: Block[]; turn?: string; id?: string }
  | { kind: "tool"; time: string; label: string; detail: unknown }
  | { kind: "context"; time: string; label: string; section: Section; detail: unknown };

export function record(value: unknown): RecordData {
  return value && typeof value === "object" && !Array.isArray(value) ? value as RecordData : {};
}

export function string(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

export function timestamp(value: unknown): string {
  const millis = typeof value === "number" ? (value < 1e11 ? value * 1000 : value) : Date.parse(string(value));
  return Number.isFinite(millis) && Math.abs(millis) <= 8.64e15 ? new Date(millis).toISOString() : "";
}
