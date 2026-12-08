import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadTimeline } from "./timeline";
import { type Entry, type Language, type Profile, type Session } from "./types";

export const documentLabels = {
  en: {
    index: "Export index", transcript: "Conversation", metadata: "Session information", trace: "Tool trace",
    hidden: "Hidden context", children: "Child sessions", user: "User", assistant: "Assistant", id: "Session ID",
    cwd: "Working directory", started: "Created", updated: "Updated", source: "Origin", parent: "Parent session",
    noLog: "The JSONL rollout is unavailable. This export uses the Desktop history database.",
    noContext: "The local source contains no selected hidden context.", noTools: "The local source contains no tool trace.",
    skipped: "Unreadable history records", sources: "Local sources", unavailable: "Unavailable sources",
    image: "Image", missing: "Image unavailable", countImages: "Unavailable images", mode: "Export mode"
  },
  zh: {
    index: "导出索引", transcript: "聊天正文", metadata: "会话信息", trace: "工具轨迹",
    hidden: "隐藏上下文", children: "子会话附录", user: "用户", assistant: "助手", id: "会话 ID",
    cwd: "工作目录", started: "创建时间", updated: "更新时间", source: "来源", parent: "父会话",
    noLog: "JSONL 原始日志不可用。本次导出使用 Desktop 历史数据库。",
    noContext: "本机数据中没有所选的隐藏上下文。", noTools: "本机数据中没有工具轨迹。",
    skipped: "无法读取的记录数", sources: "本机数据来源", unavailable: "无法读取的数据源",
    image: "图片", missing: "图片不可用", countImages: "无法读取的图片数", mode: "导出模式"
  }
};

type Labels = typeof documentLabels.en;
interface Options {
  root: string;
  output: string;
  language: Language;
  profile: Profile;
  label: string;
}

const titleOf = (s: Session) => s.title || s.id;
const escaped = (s: string) => s.replace(/\r?\n/g, " ").replace(/[\\`*_[\]<>#|&]/g, "\\$&");
const heading = (n: number, s: string) => "#".repeat(n) + " " + escaped(s);
const wikiLink = (title: string, target: string) => "[" + escaped(title) + "](" + target + ")";
const fence = (s: string, format = "") => {
  let ticks = 2;
  for (const match of s.matchAll(/`+/g)) ticks = Math.max(ticks, match[0].length);
  const delimiter = "`".repeat(ticks + 1);
  return delimiter + format + "\n" + s + "\n" + delimiter;
};

function filename(s: Session, i: number): string {
  const title = [...titleOf(s).replace(/[<>:"/\\|?*\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim()].slice(0, 46).join("");
  return String(i + 1).padStart(3, "0") + " " + title.replace(/[. ]+$/, "");
}

function imageExtension(data: Buffer): string {
  if (data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) return "png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "jpg";
  if (data.toString("ascii", 0, 6).match(/^GIF8[79]a$/)) return "gif";
  if (data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (data.toString("ascii", 0, 2) === "BM") return "bmp";
  if (/^ftyp(?:avif|avis)/.test(data.toString("ascii", 4, 12))) return "avif";
  return "";
}

class Images {
  private written = new Set<string>();
  private cache = new Map<string, string>();
  missing = 0;

  constructor(private readonly dir: string, private readonly root: string) {}

  private async localImage(source: string, cwd: string): Promise<Buffer | undefined> {
    let path = source;
    if (path.startsWith("file:")) path = fileURLToPath(path);
    if (path.startsWith("\\\\?\\")) path = path.slice(4);
    if (/^(?:[\\/]{2}|[a-z][a-z0-9+.-]*:(?![\\/]))/i.test(path) || /^https?:/i.test(path)) return;
    const candidates = isAbsolute(path) ? [path] : [cwd, this.root].filter(Boolean).map((base) => resolve(base, path));
    for (const file of candidates) {
      if (/^[\\/]{2}/.test(file) || !/\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(file)) continue;
      try {
        const info = await stat(file);
        if (info.isFile() && info.size <= 100 * 1024 * 1024) return await readFile(file);
      } catch { continue; }
    }
  }

  async resolveImage(source: string, cwd: string): Promise<string> {
    const key = source.length > 1024 ? createHash("sha256").update(source).digest("hex") : cwd + "\0" + source;
    if (this.cache.has(key)) return this.cache.get(key)!;
    let result = "";
    try {
      const inline = /^data:image\/[\w.+-]+;base64,/i.exec(source);
      const data = inline ? Buffer.from(source.slice(inline[0].length), "base64") : await this.localImage(source, cwd);
      const extension = data && imageExtension(data);
      if (data && extension) {
        result = "assets/" + createHash("sha256").update(data).digest("hex").slice(0, 24) + "." + extension;
        if (!this.written.has(result)) {
          await mkdir(join(this.dir, "assets"), { recursive: true });
          await writeFile(join(this.dir, result), data);
          this.written.add(result);
        }
      }
    } catch (error) {
      if (result) throw error;
    }
    this.cache.set(key, result);
    return result;
  }

  async render(source: string, cwd: string, labels: Labels, fallback = "", alt = labels.image): Promise<string> {
    const path = await this.resolveImage(source, cwd) || (fallback && await this.resolveImage(fallback, cwd));
    if (path) return "!" + wikiLink(alt, path);
    this.missing++;
    const readable = /^data:/i.test(source) ? "" : " · " + escaped(source.slice(0, 400));
    return "[" + labels.missing + readable + "]";
  }

  async rewriteText(text: string, cwd: string, labels: Labels): Promise<string> {
    let offset = 0;
    let result = "";
    for (const match of text.matchAll(/^ {0,3}((?:`{3,}|~{3,}))[^\n]*\n[\s\S]*?^ {0,3}\1[`~]*[ \t]*$|`+[^`\n]+`+|!\[([^\]\n]*)\]\((<[^>\n]+>|[^)\n]+)\)/gm)) {
      if (match[3] === undefined) continue;
      const target = match[3].replace(/^<|>$/g, "");
      if (/^https?:/i.test(target)) continue;
      result += text.slice(offset, match.index) + await this.render(target, cwd, labels, "", match[2] || labels.image);
      offset = match.index + match[0].length;
    }
    return result + text.slice(offset);
  }
}

function listMeta(session: Session, log: Awaited<ReturnType<typeof loadTimeline>>, options: Options, labels: Labels, level: number): string {
  const values: Array<[string, string]> = [
    [labels.id, session.id], [labels.mode, options.label], [labels.cwd, session.cwd], [labels.started, session.created],
    [labels.updated, session.updated], [labels.source, [session.originator, session.source].filter(Boolean).join(" · ")],
    [labels.parent, session.parent ?? ""], [labels.sources, [log.rollout && session.rollout, log.database && session.database].filter(Boolean).join(" · ")]
  ];
  return heading(level, labels.metadata) + "\n\n" + values.filter(([, value]) => value)
    .map(([label, value]) => "- **" + label + "** · " + escaped(value)).join("\n");
}

async function transcript(messages: Awaited<ReturnType<typeof loadTimeline>>["messages"], session: Session,
  options: Options, labels: Labels, images: Images, level: number): Promise<string> {
  const parts = [heading(level, labels.transcript)];
  for (const message of messages) {
    parts.push(heading(level + 1, message.kind === "user" ? labels.user : labels.assistant));
    if (options.profile.timestamps && message.time) parts.push("_" + message.time + "_");
    for (const block of message.blocks) {
      parts.push("text" in block ? await images.rewriteText(block.text, session.cwd, labels) :
        await images.render(block.image, session.cwd, labels, block.fallback));
    }
  }
  return parts.join("\n\n");
}

function records(entries: Entry[], full: boolean, showTime: boolean, level: number, label: string, empty: string): string {
  const parts = [heading(level, label)];
  if (!entries.length) parts.push(empty);
  for (const entry of entries) {
    if (!("detail" in entry)) continue;
    const json = typeof entry.detail !== "string";
    const all = json ? JSON.stringify(entry.detail, null, 2) : String(entry.detail);
    const value = !full && all.length > 650 ? all.slice(0, 650) + "\n…" : all;
    parts.push(heading(level + 1, entry.label));
    if (showTime && entry.time) parts.push("_" + entry.time + "_");
    parts.push(fence(value, json && value === all ? "json" : "text"));
  }
  return parts.join("\n\n");
}

function groupSelections(sessions: Session[], selected: string[], appendix: boolean) {
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const children = new Map<string, Session[]>();
  const ids = new Set(selected);
  for (const session of [...sessions].reverse()) {
    if (!session.parent) continue;
    const siblings = children.get(session.parent) ?? [];
    siblings.push(session);
    children.set(session.parent, siblings);
  }
  const groups: Array<{ main: Session; descendants: Session[] }> = [];
  const assigned = new Set<string>();
  function add(main: Session) {
    if (assigned.has(main.id)) return;
    assigned.add(main.id);
    const descendants: Session[] = [];
    const queue = appendix ? [...children.get(main.id) ?? []] : [];
    for (let i = 0; i < queue.length; i++) {
      const child = queue[i];
      if (assigned.has(child.id)) continue;
      assigned.add(child.id);
      descendants.push(child);
      queue.push(...children.get(child.id) ?? []);
    }
    groups.push({ main, descendants });
  }
  const picked = sessions.filter((s) => ids.has(s.id));
  for (const session of picked) {
    let parent = session.parent;
    const seen = new Set([session.id]);
    while (appendix && parent && !seen.has(parent) && !ids.has(parent)) {
      seen.add(parent);
      parent = byId.get(parent)?.parent;
    }
    if (!appendix || !parent || !ids.has(parent)) add(session);
  }
  for (const session of picked) add(session);
  return groups;
}

export async function exportBatch(sessions: Session[], selected: string[], options: Options, progress: (done: number, total: number) => void) {
  const groups = groupSelections(sessions, selected, options.profile.appendix);
  if (!groups.length) throw new Error("No readable sessions selected");
  const labels = documentLabels[options.language];
  const sections = options.profile.sections;
  const wantTrace = sections.includes("tool_trace");
  const wantContext = sections.some((name) => name.endsWith("_context"));
  await mkdir(options.output, { recursive: true });
  const output = await mkdtemp(join(options.output, ".codex-export-"));
  let completed = 0;
  let issues = 0;
  const total = groups.reduce((n, group) => n + 1 + group.descendants.length, 0);
  const index = [heading(1, labels.index), ""];
  progress(0, total);
  try {
    for (const [i, { main, descendants }] of groups.entries()) {
      const folder = filename(main, i);
      const directory = join(output, folder);
      const images = new Images(directory, options.root);
      await mkdir(directory);
      const append = [heading(1, labels.children), ""];
      const links: string[] = [];
      for (const session of [main, ...descendants]) {
        const isMain = session === main;
        const level = isMain ? 2 : 3;
        const previousMissing = images.missing;
        const log = await loadTimeline(session, wantTrace, wantContext);
        const body = [heading(isMain ? 1 : 2, titleOf(session))];
        if (sections.includes("session_meta")) body.push(listMeta(session, log, options, labels, level));
        if (sections.includes("transcript")) body.push(await transcript(log.messages, session, options, labels, images, level));
        const availableRecords = log.context.filter((entry) => entry.kind === "context" && sections.includes(entry.section));
        const details = [
          { enabled: wantContext, label: labels.hidden, file: "hidden-context.md", entries: availableRecords, full: true, empty: labels.noContext },
          { enabled: wantTrace, label: labels.trace, file: "tool-trace.md", entries: log.tools, full: options.profile.toolDetail === "full", empty: labels.noTools }
        ];
        for (const detail of details.filter((d) => d.enabled)) {
          const split = isMain && options.profile.split;
          const rendered = records(detail.entries, detail.full, options.profile.timestamps, split ? 2 : level, detail.label, detail.empty);
          if (split) {
            links.push(wikiLink(detail.label, detail.file));
            await writeFile(join(directory, detail.file), heading(1, titleOf(session)) + "\n\n" + rendered + "\n", "utf8");
          } else body.push(rendered);
        }
        if (!log.rollout && wantContext) { body.push("> " + labels.noLog); issues++; }
        if (log.skipped) { body.push("> " + labels.skipped + " · " + log.skipped); issues += log.skipped; }
        if (log.unavailable) { body.push("> " + labels.unavailable + " · " + log.unavailable); issues += log.unavailable; }
        if (images.missing > previousMissing) {
          body.push("> " + labels.countImages + " · " + (images.missing - previousMissing));
          issues += images.missing - previousMissing;
        }
        if (isMain) {
          if (descendants.length) links.push(wikiLink(labels.children, "child-sessions.md"));
          if (links.length) body.splice(1, 0, links.map((link) => "- " + link).join("\n"));
          await writeFile(join(directory, "transcript.md"), body.join("\n\n") + "\n", "utf8");
        } else append.push(body.join("\n\n"), "");
        progress(++completed, total);
      }
      if (descendants.length) await writeFile(join(directory, "child-sessions.md"), append.join("\n\n"), "utf8");
      index.push("- " + wikiLink(titleOf(main), encodeURIComponent(folder) + "/transcript.md"));
    }
    await writeFile(join(output, "index.md"), index.join("\n") + "\n", "utf8");
    const date = new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-");
    const final = join(options.output, "Codex Export " + date + "-" + basename(output).slice(-6));
    await rename(output, final);
    return { directory: final, path: join(final, "index.md"), count: completed, issues };
  } catch (error) {
    await rm(output, { recursive: true, force: true });
    throw error;
  }
}
