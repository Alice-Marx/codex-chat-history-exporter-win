import type { Section } from "./types";

export function classifyContextText(text: string): Section {
  const normalized = text.toLowerCase();
  if (/<permissions instructions>|<app-context>|# codex desktop context/.test(normalized)) return "system_context";
  if (/## memory|<oai-mem-citation>|memory_summary/.test(normalized)) return "memory_context";
  if (/# agents\.md instructions|<instructions>|<environment_context>/.test(normalized)) return "workspace_context";
  if (/<collaboration_mode>|request_user_input availability/.test(normalized)) return "collaboration_context";
  return "system_context";
}
