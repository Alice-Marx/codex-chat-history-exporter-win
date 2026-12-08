const assert = require("node:assert/strict");
const { test } = require("node:test");
const { mkdtemp, mkdir, readFile, readdir, rm, writeFile } = require("node:fs/promises");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");
const { scanSessions } = require("../dist/core/session-index");
const { builtins, resolveLanguage } = require("../dist/core/profile");
const { exportBatch } = require("../dist/core/exporter");

const image = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aA5cAAAAASUVORK5CYII=";
const date = "2026-11-01T08:00:00Z";
const item = (type, payload) => JSON.stringify({ timestamp: date, type, payload });
const msg = (role, text, extra = []) => item("response_item", { type: "message", role, content: [{ type: "input_text", text }, ...extra] });

async function createFixture(t) {
  const root = await mkdtemp(join(tmpdir(), "codex-export-test-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "sessions"));
  await mkdir(join(root, "archived_sessions"));
  await writeFile(join(root, "session_index.jsonl"), "\ufeff" + JSON.stringify({ id: "root", thread_name: "样例 [A] & Original" }) + "\n{partial");
  await writeFile(join(root, "sessions", "rollout-root.jsonl"), [
    item("session_meta", { id: "root", originator: "Codex Desktop", source: "vscode", cwd: "C:\\Work" }),
    item("turn_context", { turn_id: "turn-1" }),
    msg("user", "Hello [Image #1] end", [{ type: "input_image", image_url: "data:image/png;base64," + image }]),
    item("event_msg", { type: "user_message", message: "Hello [Image #1] end" }),
    msg("developer", "# AGENTS.md instructions\nHidden workspace text"),
    item("response_item", { type: "function_call", call_id: "abc", name: "Read", arguments: "{\"file\":\"demo\"}" }),
    item("response_item", { type: "function_call_output", call_id: "abc", output: "sample " + "x".repeat(800) + " very-end" }),
    msg("assistant", "原文 with 2 spaces  here."),
    item("event_msg", { type: "item_completed", turn_id: "turn-1", item: { type: "ImageGeneration", id: "gen", saved_path: "missing.png" } }),
    "{incomplete"
  ].join("\r\n"));
  await writeFile(join(root, "archived_sessions", "rollout-child.jsonl"), [
    item("session_meta", { id: "child", source: { subagent: { thread_spawn: { parent_thread_id: "root" } } } }),
    msg("user", "Child's original text"),
    msg("assistant", "An appendix response")
  ].join("\n"));
  const state = new DatabaseSync(join(root, "state_5.sqlite"));
  state.exec("CREATE TABLE threads(id, name, updated_at_ms, originator, thread_source); CREATE TABLE thread_spawn_edges(parent_thread_id, child_thread_id);");
  state.prepare("INSERT INTO threads VALUES (?, ?, ?, ?, ?)").run("sqlite-child", "SQLite 子会话", Date.parse(date), "Codex Desktop", "subagent");
  state.prepare("INSERT INTO thread_spawn_edges VALUES (?, ?)").run("child", "sqlite-child");
  state.close();
  const history = new DatabaseSync(join(root, "thread_history_1.sqlite"));
  history.exec("CREATE TABLE thread_items(thread_id, turn_id, created_at_ms, rollout_ordinal, item_json);");
  const insert = history.prepare("INSERT INTO thread_items VALUES (?, ?, ?, ?, ?)");
  insert.run("root", "turn-1", Date.parse(date), 1, JSON.stringify({ type: "agentMessage", text: "原文 with 2 spaces  here." }));
  insert.run("sqlite-child", "sqlite-turn", Date.parse(date), 1, JSON.stringify({ type: "agentMessage", text: "Projected child response" }));
  history.close();
  return root;
}

test("Windows language preference uses the first preferred language", () => {
  for (const tag of ["zh", "zh-CN", "zh-Hans-CN", "zh-Hant-TW", "zh-Hant-HK", "zh_SG"]) {
    assert.equal(resolveLanguage("system", [tag]), "zh");
  }
  assert.equal(resolveLanguage("system", ["ja-JP", "zh-Hant-TW"]), "en");
  assert.equal(resolveLanguage("system", []), "en");
  assert.equal(resolveLanguage("zh", ["en-US"]), "zh");
  assert.equal(resolveLanguage("en", ["zh-Hant"]), "en");
});

test("discovers active, archived and SQLite-only children and exports all three modes", async (t) => {
  const root = await createFixture(t);
  const { sessions, skipped } = await scanSessions(root);
  assert.equal(skipped, 0);
  assert.equal(sessions.length, 3);
  assert.equal(sessions.find((s) => s.id === "root").title, "样例 [A] & Original");
  assert.equal(sessions.find((s) => s.id === "child").archived, true);
  assert.equal(sessions.find((s) => s.id === "sqlite-child").parent, "child");
  for (const profile of builtins) {
    const result = await exportBatch(sessions, ["root", "child"], {
      root, output: join(root, "exports"), profile, label: "My 自定义模式", language: "en"
    }, () => {});
    assert.equal(result.count, 3);
    assert.ok(result.issues >= 2);
    const index = await readFile(result.path, "utf8");
    assert.match(index, /transcript\.md/);
    const [directory] = (await readdir(result.directory, { withFileTypes: true })).filter((d) => d.isDirectory());
    const folder = join(result.directory, directory.name);
    const transcript = await readFile(join(folder, "transcript.md"), "utf8");
    assert.match(transcript, /Hello [\s\S]*!\[Image\]\(assets\/[a-f0-9]+\.png\)[\s\S]* end/);
    assert.equal(transcript.match(/Hello/g).length, 1);
    assert.match(transcript, /原文 with 2 spaces  here\./);
    assert.equal(transcript.match(/原文 with 2 spaces/g).length, 1);
    assert.match(transcript, /Image unavailable/);
    assert.deepEqual((await readdir(join(folder, "assets"))).length, 1);
    const appendix = await readFile(join(folder, "child-sessions.md"), "utf8");
    assert.match(appendix, /An appendix response/);
    assert.match(appendix, /Projected child response/);
    if (profile.id === "audit") {
      assert.match(transcript, /Tool trace/);
      assert.doesNotMatch(transcript, /very-end|Hidden workspace text/);
    }
    if (profile.id === "reading") assert.doesNotMatch(transcript, /Tool trace|Hidden workspace text/);
    if (profile.id === "forensics") {
      assert.match(await readFile(join(folder, "hidden-context.md"), "utf8"), /Hidden workspace text/);
      assert.match(await readFile(join(folder, "tool-trace.md"), "utf8"), /very-end/);
      assert.match(appendix, /JSONL rollout is unavailable/);
    }
  }
});
