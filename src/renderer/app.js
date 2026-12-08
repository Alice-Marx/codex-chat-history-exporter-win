"use strict";

const $ = (id) => document.getElementById(id);
const api = window.archive;
const copy = (value) => structuredClone(value);
const controls = ["title", "path", "relation", "from", "to"];
const dictionary = {
  en: {
    subtitle: "Local Codex history to Markdown", language: "Interface language", system: "Follow system",
    sessions: "Sessions", refresh: "Refresh", title: "Title", path: "Workspace path", relation: "Relationship",
    searchTitle: "Search titles or session IDs", searchPath: "Search folders", all: "All sessions", main: "Main sessions",
    child: "Child sessions", internal: "Internal sessions", from: "Updated from", to: "Updated through", reset: "Clear filters",
    selectMatches: "Select matching sessions", sessionName: "Session", updated: "Updated", type: "Type",
    mainTag: "Main", childTag: "Child", internalTag: "Internal", archived: "Archived", untitled: "Untitled session",
    clearSelection: "Clear selection", settings: "Export settings", settingsHint: "Choose what goes into your Markdown files.",
    mode: "Export mode", reading: "Reading", audit: "Audit", forensics: "Forensics",
    readingHint: "Conversation and images", auditHint: "Conversation, timestamps and tool activity",
    forensicsHint: "Full local traces and hidden context", appendix: "Include child sessions",
    appendixHint: "Add linked sessions as a Markdown appendix.", customModes: "Custom modes", chooseMode: "Choose a custom mode",
    delete: "Delete", customize: "Customize contents", timestamps: "Message timestamps",
    split: "Separate context and tools into files", toolDetail: "Tool detail", summary: "Summary", full: "Full records",
    modeName: "New mode name", save: "Save mode", folders: "Folders", dataFolder: "Codex data folder",
    exportFolder: "Export folder", browse: "Browse", browseRoot: "Browse for Codex data", browseOutput: "Browse for the export folder",
    openFolder: "Open export folder", export: "Export Markdown",
    transcript: "Conversation and images", session_meta: "Session information", tool_trace: "Tool trace",
    system_context: "System context", memory_context: "Memory context", workspace_context: "Workspace rules",
    collaboration_context: "Collaboration context",
    found: (n) => n === 1 ? "1 local session" : n + " local sessions",
    matches: (n, total) => n + " of " + total + " shown",
    selected: (n) => n === 1 ? "1 session selected" : n + " sessions selected",
    children: (n) => n === 1 ? "Filter to 1 child session" : "Filter to " + n + " child sessions",
    related: (title) => "Children of " + title, clearRelated: "Clear parent filter",
    scanning: "Reading local session history…", none: "No session history found in this folder.",
    noMatches: "No sessions match these filters.", scanError: "Could not read the Codex data folder.",
    scanWarning: (n) => "Skipped unreadable sources or logs: " + n,
    ready: "Select sessions and choose an export mode.", loaded: "Ready to export to Markdown.",
    incoherentDate: "The start date must be on or before the end date.", dateFormat: "Enter a valid date as YYYY-MM-DD.",
    needSection: "Choose at least one export section.", saved: (name) => "Saved mode “" + name + "”.",
    exporting: (n, total) => "Exporting sessions… " + n + " / " + total,
    finished: (n, issues) => "Exported " + n + (n === 1 ? " session." : " sessions.") + (issues ? " See Markdown for " + issues + " source or image notices." : ""),
    failed: "Export failed.", appError: "The operation could not be completed.", custom: "Custom settings"
  },
  zh: {
    subtitle: "将本机 Codex 会话导出为 Markdown", language: "界面语言", system: "跟随系统",
    sessions: "会话列表", refresh: "刷新", title: "标题", path: "工作目录", relation: "会话关系",
    searchTitle: "搜索标题或会话 ID", searchPath: "搜索目录", all: "全部会话", main: "主会话",
    child: "子会话", internal: "内部会话", from: "更新起始日期", to: "更新截止日期", reset: "清除筛选",
    selectMatches: "勾选所有匹配会话", sessionName: "会话", updated: "更新时间", type: "类型",
    mainTag: "主会话", childTag: "子会话", internalTag: "内部", archived: "已归档", untitled: "未命名会话",
    clearSelection: "清空勾选", settings: "导出设置", settingsHint: "选择 Markdown 文件包含的内容。",
    mode: "导出模式", reading: "阅读版", audit: "审计版", forensics: "取证版",
    readingHint: "聊天正文与图片", auditHint: "正文、时间戳与工具活动",
    forensicsHint: "完整本机轨迹与隐藏上下文", appendix: "包含子会话",
    appendixHint: "把关联子会话写入 Markdown 附录。", customModes: "自定义模式", chooseMode: "选择自定义模式",
    delete: "删除", customize: "自定义导出内容", timestamps: "消息时间戳",
    split: "将上下文与工具轨迹写入独立文件", toolDetail: "工具轨迹详情", summary: "摘要", full: "完整记录",
    modeName: "新模式名称", save: "保存模式", folders: "目录", dataFolder: "Codex 数据目录",
    exportFolder: "导出目录", browse: "浏览", browseRoot: "浏览 Codex 数据目录", browseOutput: "浏览导出目录",
    openFolder: "打开导出目录", export: "导出 Markdown",
    transcript: "聊天正文与图片", session_meta: "会话信息", tool_trace: "工具轨迹",
    system_context: "系统上下文", memory_context: "记忆上下文", workspace_context: "工作区规则",
    collaboration_context: "协作上下文",
    found: (n) => n + " 条本机会话", matches: (n, total) => "显示 " + n + " / " + total + " 条",
    selected: (n) => "已勾选 " + n + " 条会话", children: (n) => "筛选 " + n + " 条子会话",
    related: (title) => title + " 的子会话", clearRelated: "清除父会话筛选",
    scanning: "正在读取本机会话…", none: "该目录中没有找到会话记录。",
    noMatches: "没有符合筛选条件的会话。", scanError: "无法读取 Codex 数据目录。",
    scanWarning: (n) => "已跳过无法读取的日志或数据库 " + n + " 项",
    ready: "勾选要导出的会话并选择导出模式。", loaded: "可以导出为 Markdown。",
    incoherentDate: "起始日期不能晚于截止日期。", dateFormat: "请输入有效日期，格式为 YYYY-MM-DD。",
    needSection: "请至少选择一项导出内容。", saved: (name) => "已保存模式「" + name + "」。",
    exporting: (n, total) => "正在导出会话… " + n + " / " + total,
    finished: (n, issues) => "已导出 " + n + " 条会话。" + (issues ? " 数据来源或图片的 " + issues + " 条提示请见 Markdown。" : ""),
    failed: "导出失败。", appError: "操作未能完成。", custom: "自定义设置"
  }
};

const state = {
  language: "en", systemLanguage: "en", preference: "system", rows: [], selected: new Set(), matches: [],
  named: [], builtin: [], profile: null, parent: "", scanning: false, error: "", skipped: 0, exporting: false,
  status: null, result: null
};
const visibleDateKey = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "";
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};
const t = (key, ...args) => {
  const value = dictionary[state.language][key];
  return typeof value === "function" ? value(...args) : value;
};
const formatTitle = (session) => session.title || t("untitled");
const profileName = (p) => p.name || t(p.id) || t("custom");
const matchingPath = (value) => value.replace(/[\\/]+/g, "\\").toLowerCase();

function node(tag, className, content) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content) element.textContent = content;
  return element;
}

function translate() {
  document.documentElement.lang = state.language === "zh" ? "zh-Hans" : "en";
  document.querySelectorAll("[data-t]").forEach((el) => { el.textContent = t(el.dataset.t); });
  document.querySelectorAll("[data-placeholder]").forEach((el) => { el.placeholder = t(el.dataset.placeholder); });
  document.querySelectorAll("[data-aria]").forEach((el) => { el.setAttribute("aria-label", t(el.dataset.aria)); });
  renderModes();
  renderList();
}

function renderStatus() {
  const p = state.profile;
  $("selected").textContent = t("selected", state.selected.size);
  $("clear-selection").disabled = !state.selected.size;
  $("export").disabled = !state.selected.size || state.exporting || state.scanning || !p?.sections.length;
  $("refresh").disabled = state.scanning || state.exporting;
  $("choose-root").disabled = state.scanning || state.exporting;
  $("choose-output").disabled = state.exporting;
  $("open-export").hidden = !state.result || state.exporting;
  $("progress").hidden = !state.exporting;
  const current = state.status ?? { key: state.selected.size ? p?.sections.length ? "loaded" : "needSection" : "ready" };
  const status = $("status");
  status.classList.toggle("error", Boolean(current.detail) || Boolean(current.error));
  status.textContent = t(current.key, ...(current.args ?? [])) + (current.detail ? " " + current.detail : "");
  status.title = status.textContent;
}

function updateSelection() {
  const selected = state.matches.filter((s) => state.selected.has(s.id)).length;
  $("select-all").checked = !!state.matches.length && selected === state.matches.length;
  $("select-all").indeterminate = selected > 0 && selected < state.matches.length;
  $("select-all").disabled = state.matches.length === 0;
  for (const row of $("rows").rows) {
    const checked = state.selected.has(row.dataset.id);
    row.setAttribute("aria-selected", String(checked));
    row.querySelector("input").checked = checked;
  }
  renderStatus();
}

function renderList() {
  const title = $("title").value.trim().toLowerCase();
  const path = matchingPath($("path").value.trim());
  const relation = $("relation").value;
  const from = $("from").value.trim();
  const to = $("to").value.trim();
  function invalidDate(value) {
    if (!value) return false;
    const date = new Date(value + "T00:00:00Z");
    return !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value;
  }
  const invalidFrom = invalidDate(from);
  const invalidTo = invalidDate(to);
  const inverted = Boolean(from && to && from > to);
  $("from").setAttribute("aria-invalid", String(invalidFrom || inverted));
  $("to").setAttribute("aria-invalid", String(invalidTo || inverted));
  const dateError = invalidFrom || invalidTo ? "dateFormat" : inverted ? "incoherentDate" : "";
  state.matches = dateError ? [] : state.rows.filter((session) => {
    const date = visibleDateKey(session.updated);
    return (!title || (session.title + " " + session.id).toLowerCase().includes(title)) &&
      (!path || [session.cwd, session.rollout ?? ""].some((name) => matchingPath(name).includes(path))) &&
      (relation === "all" || relation === session.relation) &&
      (!state.parent || session.parent === state.parent) &&
      (!from || date >= from) && (!to || !!date && date <= to);
  });
  const parent = state.rows.find((s) => s.id === state.parent);
  $("related").hidden = !parent;
  $("related").textContent = parent ? t("related", formatTitle(parent)) + " ×" : "";
  $("related").title = t("clearRelated");
  $("catalog-meta").textContent = state.scanning ? t("scanning") : t("found", state.rows.length);
  $("matches").textContent = t("matches", state.matches.length, state.rows.length);
  $("empty").hidden = !!state.matches.length;
  $("empty-text").textContent = t(state.scanning ? "scanning" : state.error ? "scanError" :
    dateError || (state.rows.length ? "noMatches" : "none"));

  const fragment = document.createDocumentFragment();
  const dateFmt = new Intl.DateTimeFormat(state.language === "zh" ? "zh-CN" : "en", { dateStyle: "medium" });
  for (const session of state.matches) {
    const row = node("tr");
    row.dataset.id = session.id;
    const checkCell = row.insertCell();
    const checkbox = node("input");
    checkbox.type = "checkbox";
    checkbox.setAttribute("aria-label", formatTitle(session));
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) state.selected.add(session.id);
      else state.selected.delete(session.id);
      state.status = null;
      updateSelection();
    });
    checkCell.append(checkbox);
    const cell = row.insertCell();
    const content = node("div", "session-cell");
    const name = node("span", "session-name", formatTitle(session));
    name.title = formatTitle(session) + "\n" + session.id;
    content.append(name);
    if (session.cwd) {
      const location = node("span", "session-path", session.cwd);
      location.title = session.cwd;
      content.append(location);
    }
    cell.append(content);
    const dateCell = row.insertCell();
    dateCell.className = "session-time";
    if (session.updated) {
      dateCell.textContent = dateFmt.format(new Date(session.updated));
      dateCell.title = new Date(session.updated).toLocaleString(state.language);
    } else dateCell.textContent = "—";
    const relationCell = row.insertCell();
    const tag = node("span", "relation-tag " + session.relation, t(session.relation + "Tag"));
    if (session.archived) tag.title = t("archived");
    relationCell.append(tag);
    if (session.children) {
      const button = node("button", "children-link", "+" + session.children);
      button.title = t("children", session.children);
      button.setAttribute("aria-label", button.title);
      button.addEventListener("click", () => {
        clearFilters();
        $("relation").value = "child";
        state.parent = session.id;
        renderList();
      });
      relationCell.append(button);
    }
    row.addEventListener("click", (event) => {
      if (!event.target.closest("input, button") && !window.getSelection().toString()) checkbox.click();
    });
    fragment.append(row);
  }
  $("rows").replaceChildren(fragment);
  updateSelection();
}

function renderModes() {
  if (!state.profile) return;
  const p = state.profile;
  const fragments = state.builtin.map((mode) => {
    const button = node("button", "preset");
    button.type = "button";
    button.setAttribute("aria-pressed", String(p.id === mode.id));
    const marker = node("span", "radio");
    marker.setAttribute("aria-hidden", "true");
    const text = node("span");
    text.append(node("strong", "", profileName(mode)), node("small", "", t(mode.id + "Hint")));
    button.append(marker, text);
    button.addEventListener("click", () => applyProfile(mode));
    return button;
  });
  $("presets").replaceChildren(...fragments);
  $("custom-row").hidden = !state.named.length;
  const placeholder = new Option(t("chooseMode"), "");
  placeholder.disabled = true;
  $("custom-modes").replaceChildren(placeholder, ...state.named.map((mode) => new Option(mode.name, mode.id)));
  const custom = state.named.some((mode) => mode.id === p.id);
  $("custom-modes").value = custom ? p.id : "";
  $("delete-mode").disabled = !custom;

  const sectionControls = state.builtin.find((mode) => mode.id === "forensics").sections.map((name) => {
    const label = node("label");
    const input = node("input");
    input.type = "checkbox";
    input.id = "section-" + name;
    input.checked = p.sections.includes(name);
    input.addEventListener("change", () => {
      p.sections = input.checked ? [...p.sections, name] : p.sections.filter((section) => section !== name);
      $("tool-detail").disabled = !p.sections.includes("tool_trace");
      optionsChanged();
    });
    label.append(input, node("span", "", t(name)));
    return label;
  });
  $("sections").replaceChildren(...sectionControls);
  $("appendix").checked = p.appendix;
  $("timestamps").checked = p.timestamps;
  $("split").checked = p.split;
  $("tool-detail").value = p.toolDetail;
  $("tool-detail").disabled = !p.sections.includes("tool_trace");
}

function clearFilters() {
  for (const id of controls) $(id).value = id === "relation" ? "all" : "";
  state.parent = "";
}

function setStatus(key, args = [], detail = "") {
  state.status = { key, args, detail };
  renderStatus();
}

function optionsChanged() {
  state.status = null;
  renderStatus();
  void api.saveOptions(state.profile).catch((error) => setStatus("appError", [], error.message));
}

function applyProfile(profile) {
  state.profile = copy(profile);
  renderModes();
  optionsChanged();
}

async function scan(clear = false) {
  state.scanning = true;
  state.error = "";
  if (clear) {
    state.selected.clear();
    state.rows = [];
    state.parent = "";
  }
  state.status = { key: "scanning" };
  renderList();
  try {
    const result = await api.scan();
    state.rows = result.sessions;
    const available = new Set(state.rows.map((session) => session.id));
    state.selected = new Set([...state.selected].filter((id) => available.has(id)));
    if (!available.has(state.parent)) state.parent = "";
    state.status = result.skipped ? { key: "scanWarning", args: [result.skipped] } : null;
  } catch (error) {
    state.error = error.message;
    state.status = { key: "scanError", detail: error.message };
  } finally {
    state.scanning = false;
    renderList();
  }
}

async function choose(kind) {
  try {
    const path = await api.choose(kind);
    if (path && path !== $(kind).value) {
      $(kind).value = path;
      $(kind).title = path;
      if (kind === "root") await scan(true);
    }
  } catch (error) { setStatus("appError", [], error.message); }
}

async function start() {
  const initial = await api.initialize();
  state.systemLanguage = initial.systemLanguage;
  state.preference = initial.settings.language;
  state.language = state.preference === "system" ? state.systemLanguage : state.preference;
  state.builtin = initial.builtins;
  state.named = initial.settings.profiles;
  state.profile = copy(initial.settings.exportProfile ?? state.builtin[0]);
  $("language").value = state.preference;
  for (const id of ["root", "output"]) {
    $(id).value = initial.settings[id];
    $(id).title = initial.settings[id];
  }
  translate();

  $("language").addEventListener("change", async () => {
    const preference = $("language").value;
    state.preference = preference;
    state.language = preference === "system" ? state.systemLanguage : preference;
    translate();
    try {
      const system = await api.language(preference);
      if (system !== state.systemLanguage) {
        state.systemLanguage = system;
        if (state.preference === "system") { state.language = system; translate(); }
      }
    } catch (error) { setStatus("appError", [], error.message); }
  });

  for (const id of controls) $(id).addEventListener("input", renderList);
  $("reset").addEventListener("click", () => { clearFilters(); renderList(); });
  $("related").addEventListener("click", () => { state.parent = ""; $("relation").value = "all"; renderList(); });
  $("refresh").addEventListener("click", () => scan());
  $("clear-selection").addEventListener("click", () => { state.selected.clear(); state.status = null; updateSelection(); });
  $("select-all").addEventListener("change", () => {
    const checked = $("select-all").checked;
    for (const session of state.matches) {
      if (checked) state.selected.add(session.id);
      else state.selected.delete(session.id);
    }
    state.status = null;
    updateSelection();
  });
  for (const id of ["appendix", "timestamps", "split"]) $(id).addEventListener("change", () => {
    state.profile[id] = $(id).checked;
    optionsChanged();
  });
  $("tool-detail").addEventListener("change", () => { state.profile.toolDetail = $("tool-detail").value; optionsChanged(); });
  $("custom-modes").addEventListener("change", () => {
    const mode = state.named.find((m) => m.id === $("custom-modes").value);
    if (mode) applyProfile(mode);
  });
  $("save-mode").addEventListener("click", async () => {
    const input = $("mode-name");
    if (!input.value.trim()) { input.focus(); return; }
    if (!state.profile.sections.length) { setStatus("needSection"); return; }
    const matching = state.named.find((mode) => mode.name === input.value);
    const mode = { ...copy(state.profile), id: matching?.id ?? crypto.randomUUID(), name: input.value };
    const named = matching ? state.named.map((m) => m === matching ? mode : m) : [...state.named, mode];
    try {
      await api.saveProfiles(named);
      state.named = named;
      input.value = "";
      applyProfile(mode);
      setStatus("saved", [mode.name]);
    } catch (error) { setStatus("appError", [], error.message); }
  });
  $("delete-mode").addEventListener("click", async () => {
    const named = state.named.filter((mode) => mode.id !== state.profile.id);
    try {
      await api.saveProfiles(named);
      state.named = named;
      applyProfile(state.builtin[0]);
    } catch (error) { setStatus("appError", [], error.message); }
  });
  $("choose-root").addEventListener("click", () => choose("root"));
  $("choose-output").addEventListener("click", () => choose("output"));
  $("open-export").addEventListener("click", () => api.open().catch((error) => setStatus("appError", [], error.message)));
  $("export").addEventListener("click", async () => {
    state.exporting = true;
    $("progress").value = 0;
    setStatus("exporting", [0, state.selected.size]);
    try {
      state.result = await api.export([...state.selected], state.profile, profileName(state.profile));
      setStatus("finished", [state.result.count, state.result.issues]);
    } catch (error) { setStatus("failed", [], error.message); }
    finally { state.exporting = false; renderStatus(); }
  });
  api.onProgress(({ done, total }) => {
    $("progress").value = total ? done / total : 0;
    setStatus("exporting", [done, total]);
  });
  await scan();
}

void start().catch((error) => setStatus("appError", [], error.message));
