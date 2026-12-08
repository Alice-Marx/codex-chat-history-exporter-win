import { jsonl, withDatabase } from "./session-index";
import { classifyContextText } from "./section-groups";
import { list, record, string, timestamp, type Block, type Entry, type RecordData, type Session } from "./types";

type Message = Extract<Entry, { kind: "user" | "assistant" }>;
type Log = { messages: Message[]; tools: Entry[]; context: Entry[]; skipped: number };
const emptyLog = (): Log => ({ messages: [], tools: [], context: [], skipped: 0 });
const imageTypes = new Set(["image", "input_image", "output_image", "local_image", "localimage"]);
const tools = new Set(["commandexecution", "filechange", "mcptoolcall", "collabagenttoolcall", "websearch", "imageview",
  "imagegeneration", "dynamictoolcall", "subagentactivity", "sleep", "extension", "browseruse", "computertoolcall"]);
const normalizedType = (value: unknown) => string(value).replace(/_/g, "").toLowerCase();
const textOf = (blocks: Block[]) => blocks.flatMap((b) => "text" in b ? [b.text] : []).join("\n").trim();
const imagesOf = (blocks: Block[]) => blocks.filter((b): b is Extract<Block, { image: string }> => "image" in b);
const normalizedText = (blocks: Block[]) => textOf(blocks).replace(/\[(?:Image|图片) *#?\d+\]/gi, "").replace(/\r\n/g, "\n").trim();

function block(value: unknown): Block | undefined {
  const part = record(value);
  const type = string(part.type).toLowerCase();
  if (imageTypes.has(type)) {
    const image = string(part.url || record(part.image_url).url || part.image_url || part.image_file || part.file_path || part.path);
    return image ? { image } : undefined;
  }
  return typeof part.text === "string" && part.text.length ? { text: part.text } : undefined;
}

function blocks(value: unknown): Block[] {
  return list(value).flatMap((entry) => block(entry) ?? []);
}

function userBlocks(text: string, images: Block[]): Block[] {
  const result: Block[] = [];
  const queue = [...images];
  let offset = 0;
  for (const match of text.matchAll(/\[(?:Image|图片) *#?\d+\]/gi)) {
    if (!queue.length) break;
    if (match.index > offset) result.push({ text: text.slice(offset, match.index) });
    result.push(queue.shift()!);
    offset = match.index + match[0].length;
  }
  if (text.length > offset) result.push({ text: text.slice(offset) });
  return [...result, ...queue];
}

function withImages(primary: Message, mirror: Message): Message {
  const embedded = imagesOf(mirror.blocks);
  if (embedded.length === 0) return primary;
  const originals = imagesOf(primary.blocks);
  if (!originals.length) {
    if (normalizedText(primary.blocks) === normalizedText(mirror.blocks) && !textOf(primary.blocks).includes("[Image")) {
      return { ...primary, blocks: mirror.blocks };
    }
    return { ...primary, blocks: userBlocks(textOf(primary.blocks), embedded) };
  }
  let index = 0;
  const mapped = primary.blocks.map((b) => {
    if ("text" in b) return b;
    const other = embedded[index++];
    return other ? { ...b, fallback: other.image !== b.image ? other.image : other.fallback } : b;
  });
  return { ...primary, blocks: [...mapped, ...embedded.slice(index)] };
}

function itemMessage(item: RecordData, time: string, turn?: string): Message | undefined {
  const type = normalizedType(item.type);
  const id = string(item.id);
  if (type === "usermessage" || type === "agentmessage") {
    const content = typeof item.text === "string" ? [{ text: item.text }] : blocks(item.content);
    if (!content.length) return;
    return { kind: type === "usermessage" ? "user" : "assistant", time, turn, id, blocks: content };
  }
  if (type === "imagegeneration") {
    const local = string(item.savedPath || item.saved_path);
    const result = string(item.result);
    const image = local || (result.startsWith("data:image/") ? result : /^iVBOR|^\/9j\//.test(result) ? "data:image/png;base64," + result : "");
    if (image) return { kind: "assistant", time, turn, id, blocks: [{ image }] };
  }
}

function putContext(log: Log, label: string, detail: unknown, time: string, section?: Extract<Entry, {kind: "context"}>["section"]): void {
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  if (text?.trim()) log.context.push({ kind: "context", label, time, section: section ?? classifyContextText(text), detail });
}

function readProjection(session: Session, includeTools: boolean): Log {
  if (!session.database) return emptyLog();
  return withDatabase(session.database, (db) => {
    const log = emptyLog();
    const rows = db.prepare("SELECT item_json, turn_id, created_at_ms FROM thread_items WHERE thread_id = ? ORDER BY rollout_ordinal, created_at_ms");
    for (const row of rows.iterate(session.id)) {
      let item: RecordData;
      try { item = record(JSON.parse(string(row.item_json))); } catch { log.skipped++; continue; }
      const time = timestamp(row.created_at_ms);
      const message = itemMessage(item, time, string(row.turn_id));
      if (message) log.messages.push(message);
      if (includeTools && tools.has(normalizedType(item.type))) log.tools.push({ kind: "tool", time, label: toolLabel(item), detail: item });
    }
    return log;
  });
}

function toolLabel(item: RecordData): string {
  const type = string(item.type);
  const name = [item.namespace || item.server, item.name || item.tool].map(string).filter(Boolean).join(".");
  const id = string(item.call_id || item.id);
  return [type, name, id].filter(Boolean).join(" · ");
}

const toolResponse = /(?:^|_)(?:tool_call|function_call|function_call_output|search_call|image_generation_call|local_shell_call|mcp_call|tool_call_output)(?:$|_)/;

async function readRollout(file: string, includeTools: boolean, includeContext: boolean): Promise<Log> {
  const log = emptyLog();
  const responses = new Map<string, number>();
  const seen = new Set<string>();
  let turn = "0";
  let turnCounter = 0;
  let previousUser = -1;
  let previousUserSource = "";
  function addMessage(message: Message, source: "event" | "response", id: string) {
    if (!message.blocks.length) return;
    if (id && seen.has(id)) {
      const found = responses.get(id);
      if (found !== undefined) log.messages[found] = withImages(log.messages[found], message);
      return;
    }
    if (id) seen.add(id);
    if (message.kind === "user" && previousUser >= 0 && previousUserSource !== source) {
      const former = log.messages[previousUser];
      if (former.turn === message.turn && normalizedText(former.blocks) === normalizedText(message.blocks)) {
        log.messages[previousUser] = source === "event" ? withImages({ ...message, id }, former) : withImages(former, message);
        if (id) responses.set(id, previousUser);
        return;
      }
    }
    if (id) responses.set(id, log.messages.length);
    if (message.kind === "user") {
      previousUser = log.messages.length;
      previousUserSource = source;
    }
    log.messages.push({ ...message, id });
  }

  for await (const row of jsonl(file)) {
    if (!row) { log.skipped++; continue; }
    const p = record(row.payload);
    const time = timestamp(row.timestamp);
    const type = string(p.type);
    if (row.type === "turn_context" || (row.type === "event_msg" && ["task_started", "turn_started"].includes(type))) {
      turn = string(p.turn_id) || String(++turnCounter);
    }
    if (row.type === "event_msg") {
      const eventTurn = string(p.turn_id) || turn;
      const item = type === "item_completed" ? record(p.item) : null;
      const msg = item ? itemMessage(item, time, eventTurn) : undefined;
      if (msg) addMessage(msg, "event", string(item?.id));
      if (type === "user_message") {
        const images = [...list(p.images), ...list(p.local_images)].map(string).filter(Boolean);
        addMessage({ kind: "user", time, turn: eventTurn, blocks: userBlocks(string(p.message), images.map((image) => ({ image }))) }, "event", "");
      }
      if (includeTools && item && tools.has(normalizedType(item.type))) {
        log.tools.push({ kind: "tool", time, label: toolLabel(item), detail: item });
      }
      if (includeContext && ["thread_settings_applied", "context_compacted"].includes(type)) putContext(log, type, p, time);
      continue;
    }

    if (row.type === "response_item" && type === "message") {
      const meta = record(p.internal_chat_message_metadata_passthrough);
      const tags = list(meta.content_item_kinds);
      const visible: Block[] = [];
      list(p.content).forEach((raw, i) => {
        const content = block(raw);
        if (!content) return;
        const tag = string(tags[i]);
        const injected = p.role === "user" && (
          /^(?:environments|agents_md|additional_content)\./i.test(tag) ||
          ("text" in content && /^(?:# AGENTS\.md instructions|<(?:environment_context|permissions instructions|collaboration_mode|app-context|user_instructions)>)/i.test(content.text.trimStart()))
        );
        if ((p.role === "user" || p.role === "assistant") && !injected) visible.push(content);
        else if (includeContext && "text" in content) putContext(log, tag || string(p.role), content.text, time);
      });
      if (p.role === "user" || p.role === "assistant") {
        addMessage({ kind: p.role, time, turn: string(meta.turn_id) || turn, blocks: visible }, "response", string(p.id));
      }
      continue;
    }

    if (row.type === "response_item" && toolResponse.test(type)) {
      if (includeTools) log.tools.push({ kind: "tool", time, label: toolLabel(p), detail: p });
      if (type === "image_generation_call") {
        const msg = itemMessage({ ...p, type: "imageGeneration" }, time, turn);
        if (msg) addMessage(msg, "response", string(p.id));
      }
      continue;
    }

    if (includeContext && row.type === "session_meta") {
      const base = record(p.base_instructions);
      putContext(log, "base_instructions", string(base.text || p.base_instructions), time);
      if (p.history_base) putContext(log, "history_base", p.history_base, time);
    }
    if (includeContext && ["turn_context", "world_state", "inter_agent_communication_metadata"].includes(string(row.type))) {
      putContext(log, string(row.type), p, time, row.type === "inter_agent_communication_metadata" ? "collaboration_context" : undefined);
    }
    if (includeContext && row.type === "compacted") {
      putContext(log, "compacted", p.message || p.retained_context || p.resume_metadata, time);
    }
    if (includeContext && row.type === "response_item" && ["configuration_update", "additional_tools", "agent_message"].includes(type)) {
      putContext(log, type, type === "agent_message" ? textOf(blocks(p.content)) : p, time,
        type === "agent_message" ? "collaboration_context" : undefined);
    }
  }
  return log;
}

function messageKey(message: Message): string {
  const text = normalizedText(message.blocks);
  return message.kind + "\0" + (text || imagesOf(message.blocks).map((b) => b.image).join("\0"));
}

function combineMessages(projected: Message[], raw: Message[]): Message[] {
  if (!projected.length) return raw;
  const byKey = new Map<string, number[]>();
  const byId = new Map<string, number>();
  projected.forEach((m, i) => {
    if (m.id) byId.set(m.id, i);
    const key = messageKey(m);
    const group = byKey.get(key) ?? [];
    group.push(i);
    byKey.set(key, group);
  });
  const result = [...projected];
  const matched = new Set<number>();
  for (const message of raw) {
    const group = byKey.get(messageKey(message)) ?? [];
    const sameId = message.id ? byId.get(message.id) : undefined;
    const index = sameId ?? group.find((i) => !matched.has(i) && !!message.turn && message.turn === projected[i].turn)
      ?? group.find((i) => !matched.has(i) && Math.abs(Date.parse(message.time) - Date.parse(projected[i].time)) < 30000);
    if (index !== undefined) {
      matched.add(index);
      result[index] = withImages(result[index], message);
    } else {
      result.push(message);
    }
  }
  return result.sort((a, b) => a.time.localeCompare(b.time));
}

export async function loadTimeline(session: Session, includeTools: boolean, includeContext: boolean) {
  let raw = emptyLog();
  let projected = emptyLog();
  let rollout = false;
  let database = false;
  let unavailable = 0;
  if (session.rollout) {
    try { raw = await readRollout(session.rollout, includeTools, includeContext); rollout = true; } catch { unavailable++; }
  }
  if (session.database) {
    try { projected = readProjection(session, includeTools && !raw.tools.length); database = true; } catch { unavailable++; }
  }
  if (!rollout && !database) throw new Error(session.id + ": no readable history source");
  return {
    messages: combineMessages(projected.messages, raw.messages),
    tools: (raw.tools.length ? raw : projected).tools,
    context: raw.context,
    skipped: raw.skipped + projected.skipped,
    unavailable,
    rollout,
    database
  };
}
