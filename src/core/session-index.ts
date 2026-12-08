import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { DatabaseSync } from "node:sqlite";
import { list, record, string, timestamp, type RecordData, type Session } from "./types";

export async function* jsonl(file: string): AsyncGenerator<RecordData | null> {
  const input = createReadStream(file, { encoding: "utf8" });
  const lines = createInterface({ input, crlfDelay: Infinity });
  try {
    for await (const line of lines) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line.trim());
        yield parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
      } catch {
        yield null;
      }
    }
  } finally {
    lines.close();
    input.destroy();
  }
}

export const rootFor = (path: string): string => /^(?:archived_)?sessions$/i.test(basename(path)) ? dirname(path) : path;

async function rolloutFiles(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) found.push(...await rolloutFiles(path));
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".jsonl")) found.push(path);
  }
  return found;
}

function sourceRecord(source: unknown): RecordData {
  if (typeof source !== "string") return record(source);
  try { return record(JSON.parse(source)); } catch { return {}; }
}

function inspectRelation(meta: RecordData): Pick<Session, "parent" | "relation"> {
  const source = sourceRecord(meta.source);
  const spawn = record(record(source.subagent).thread_spawn);
  const attached = record(meta.attached_thread);
  const parent = string(spawn.parent_thread_id || attached.parent_thread_id || meta.attached_thread_parent_id ||
    (meta.attached_thread === true ? meta.forked_from_id : ""));
  const threadSource = string(meta.thread_source);
  const origin = JSON.stringify(meta.source ?? "");
  if (parent || threadSource === "subagent") return { parent: parent || undefined, relation: "child" };
  if (/memory_consolidation|guardian|onboarding_checklist|internal/i.test(threadSource + " " + origin)) return { relation: "internal" };
  return { relation: "main" };
}

function summary(meta: RecordData): Session {
  return {
    id: string(meta.id || meta.session_id),
    title: string(meta.name) || string(meta.title),
    cwd: string(meta.cwd),
    originator: string(meta.originator),
    source: string(meta.source) || JSON.stringify(meta.source ?? ""),
    created: timestamp(meta.timestamp || meta.created_at_ms || meta.created_at),
    updated: timestamp(meta.recency_at_ms || meta.updated_at_ms || meta.updated_at),
    archived: Boolean(meta.archived),
    children: 0,
    ...inspectRelation(meta)
  };
}

function firstText(value: string): string {
  const line = value.trim().split(/\r?\n/, 1)[0];
  if (/^(?:# AGENTS\.md|<(?:permissions instructions|environment_context|instructions|collaboration_mode)>)/i.test(line)) return "";
  return line.slice(0, 160);
}

async function indexTitles(dir: string): Promise<Map<string, RecordData>> {
  const titles = new Map<string, RecordData>();
  for (const file of ["history.jsonl", "session_index.jsonl"]) {
    try {
      for await (const row of jsonl(join(dir, file))) {
        if (!row) continue;
        const id = string(row.id || row.session_id);
        const title = string(row.thread_name) || firstText(string(row.text));
        if (!id || !title || (file === "history.jsonl" && titles.has(id))) continue;
        titles.set(id, { name: title, updated: timestamp(row.updated_at) });
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  return titles;
}

async function rolloutSummary(file: string, known: Map<string, Session>, titles: Map<string, RecordData>): Promise<Session | undefined> {
  let session: Session | undefined;
  for await (const row of jsonl(file)) {
    if (!row) continue;
    const p = record(row.payload);
    if (row.type === "session_meta") {
      session = summary({ ...p, timestamp: p.timestamp || row.timestamp });
      if (known.get(session.id)?.title || titles.get(session.id)?.name) break;
      continue;
    }
    if (!session) return;
    const event = row.type === "event_msg" ? record(p.item) : {};
    if (p.type === "user_message" || event.type === "UserMessage") {
      session.title = firstText(string(p.message) || list(event.content).map((x) => string(record(x).text)).join("\n"));
    } else if (row.type === "response_item" && p.type === "message" && p.role === "user") {
      session.title = list(p.content).map((x) => firstText(string(record(x).text))).find(Boolean) ?? "";
    }
    if (session.title) break;
  }
  if (!session?.id) return;
  session.rollout = file;
  session.updated = (await stat(file)).mtime.toISOString();
  return session;
}

function tables(db: DatabaseSync): Set<string> {
  return new Set(db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => String(r.name)));
}

export function withDatabase<T>(file: string, read: (db: DatabaseSync) => T): T {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("PRAGMA query_only = ON; PRAGMA busy_timeout = 3000");
    return read(db);
  } finally {
    db.close();
  }
}

export async function scanSessions(selectedRoot: string): Promise<{ sessions: Session[]; skipped: number }> {
  const root = rootFor(selectedRoot);
  const names = await readdir(root);
  const sessions = new Map<string, Session>();
  const parents = new Map<string, string>();
  let skipped = 0;
  const versions = (pattern: RegExp) => names.filter((n) => pattern.test(n)).sort((a, b) => b.localeCompare(a, "en", { numeric: true }));

  for (const name of versions(/^state_\d+\.sqlite$/i)) {
    try {
      withDatabase(join(root, name), (db) => {
        const available = tables(db);
        if (!available.has("threads")) return;
        const supportedColumns = new Set(db.prepare("PRAGMA table_info(threads)").all().map((r) => String(r.name)));
        const metadataColumns = ["id", "title", "name", "first_user_message", "cwd", "created_at", "created_at_ms",
          "updated_at", "updated_at_ms", "recency_at_ms", "archived", "thread_source", "source", "originator", "attached_thread_parent_id"];
        const columns = metadataColumns.filter((column) => supportedColumns.has(column)).join(", ");
        for (const row of db.prepare("SELECT " + columns + " FROM threads").iterate()) {
          const session = summary(row);
          session.title ||= firstText(string(row.first_user_message));
          if (session.id && !sessions.has(session.id)) sessions.set(session.id, session);
        }
        if (!available.has("thread_spawn_edges")) return;
        for (const row of db.prepare("SELECT parent_thread_id, child_thread_id FROM thread_spawn_edges").iterate()) {
          const child = string(row.child_thread_id);
          const parent = string(row.parent_thread_id);
          if (child && parent && !parents.has(child)) parents.set(child, parent);
        }
      });
    } catch { skipped++; }
  }

  const titles = await indexTitles(root);
  const files = names.filter((name) => /^rollout-.*\.jsonl$/i.test(name)).map((name) => join(root, name));
  for (const dir of ["sessions", "archived_sessions"]) {
    if (names.includes(dir)) files.push(...await rolloutFiles(join(root, dir)));
  }
  for (const file of files) {
    try {
      const raw = await rolloutSummary(file, sessions, titles);
      if (!raw) { skipped++; continue; }
      const known = sessions.get(raw.id);
      const indexed = titles.get(raw.id);
      const archived = /[\\/]archived_sessions[\\/]/i.test(file) || Boolean(known?.archived);
      sessions.set(raw.id, {
        ...raw,
        title: known?.title || string(indexed?.name) || raw.title,
        updated: [known?.updated, string(indexed?.updated)].filter(Boolean).sort().at(-1) ?? raw.updated,
        cwd: known?.cwd || raw.cwd,
        originator: raw.originator || known?.originator || "",
        parent: raw.parent || known?.parent,
        relation: raw.relation === "main" ? known?.relation ?? "main" : raw.relation,
        archived
      });
    } catch { skipped++; }
  }

  for (const name of versions(/^thread_history_\d+\.sqlite$/i)) {
    const file = join(root, name);
    try {
      withDatabase(file, (db) => {
        if (!tables(db).has("thread_items")) return;
        const query = db.prepare("SELECT thread_id, min(created_at_ms) AS first, max(created_at_ms) AS last FROM thread_items GROUP BY thread_id");
        for (const row of query.iterate()) {
          const id = string(row.thread_id);
          if (!id) continue;
          const existing = sessions.get(id);
          const session = existing ?? summary({ id, name: titles.get(id)?.name });
          if (session.database) continue;
          session.database = file;
          session.created ||= timestamp(row.first);
          session.updated ||= timestamp(titles.get(id)?.updated) || timestamp(row.last);
          sessions.set(id, session);
        }
      });
    } catch { skipped++; }
  }

  const available = [...sessions.values()].filter((s) => s.rollout || s.database);
  for (const session of available) {
    session.title ||= string(titles.get(session.id)?.name);
    const parent = session.parent || parents.get(session.id);
    if (parent && parent !== session.id) {
      session.parent = parent;
      session.relation = "child";
    }
  }
  const availableIds = new Set(available.map((s) => s.id));
  for (const session of available) {
    if (session.parent && availableIds.has(session.parent)) sessions.get(session.parent)!.children++;
  }
  return { sessions: available.sort((a, b) => b.updated.localeCompare(a.updated) || a.id.localeCompare(b.id)), skipped };
}
