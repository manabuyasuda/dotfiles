import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const script = "scripts/generate-rule-index.mjs";
const sources = readdirSync(join(root, "rule")).filter(name => name.endsWith(".md") && name !== "index.md");
const read = (name, dir = root) => readFileSync(join(dir, name), "utf8");
function run(dir, ...args) {
  return spawnSync(process.execPath, [join(dir, script), ...args], { encoding: "utf8", cwd: tmpdir() });
}

test("一覧に6原本の見出しが確認順に並び、各番号で対応する本文を取得できる", () => {
  const check = run(root, "--check");
  assert.equal(check.status, 0, check.stderr);
  const index = read("rule/index.md");
  const files = [...index.matchAll(/\]\(([\w-]+\.md)\)/g)].map(m => m[1]);
  const order = [...read("workflow/review.md").matchAll(/\]\(\.\.\/rule\/([\w-]+\.md)\)/g)]
    .map(m => m[1]).filter(name => name !== "index.md");
  assert.deepEqual(files, order);
  assert.deepEqual([...files].sort(), sources.sort());

  const rows = [...index.matchAll(/^- ([A-Z]\d+) (.+)$/gm)];
  const ids = rows.map(row => row[1]);
  assert.equal(ids.length, new Set(ids).size);
  const sections = files.flatMap(file => read("rule/" + file).split(/^## /m).slice(1));
  assert.deepEqual(rows.map(row => row[2]), sections.map(section => section.split("\n")[0]));
  const result = run(root, "--read", ...ids);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.stdout.split(/^## /m).slice(1, ids.length + 1).map(s => s.trim()),
    sections.map(s => s.trim()));
});

test("指定した本文と表に対応する判定手順だけを重複なく返す", () => {
  const result = run(root, "--read", "D3", "F12", "F11", "F12", "F4");
  assert.equal(result.status, 0, result.stderr);
  const headings = [...result.stdout.matchAll(/^## (.+)$/gm)].map(m => m[1]);
  const rules = new Map([...read("rule/index.md").matchAll(/^- (\w+) (.+)$/gm)].map(m => [m[1], m[2]]));
  assert.deepEqual(headings.slice(0, 4), ["D3", "F12", "F11", "F4"].map(id => rules.get(id)));
  const paths = ["methods/classify-statements.md", "methods/find-missing-elements.md", "methods/list-interpretations.md"];
  assert.deepEqual(headings.slice(4).sort(), paths);
  for (const path of paths) assert.ok(result.stdout.includes(read(path)));
  assert.doesNotMatch(run(root, "--read", "D3").stdout, /methods\//);
  assert.deepEqual([...run(root, "--read", "F12").stdout.matchAll(/^## (methods\/.+)$/gm)].map(m => m[1]),
    ["methods/list-interpretations.md"]);
});

test("追加で読む規定の判定手順のうち、既読の規定に付いていた手順だけを省く", () => {
  const full = run(root, "--read", "F11");
  assert.equal(full.status, 0, full.stderr);
  const shared = "methods/find-missing-elements.md";
  assert.ok(full.stdout.includes(read(shared)));
  const args = ["--read", "F11", "--seen", "F4"];
  const result = run(root, ...args);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, full.stdout.replace(`\n## ${shared}\n\n${read(shared)}`, ""));
  assert.ok(result.stdout.includes(read("methods/classify-statements.md")));
  assert.equal(run(root, ...args).stdout, result.stdout);
  assert.equal(run(root, "--read", "F11").stdout, full.stdout);
});

test("既読の規定を複数指定しても未読の本文を指定順に一度ずつ返す", () => {
  const result = run(root, "--read", "F4", "F11", "D3", "F11", "F9", "--seen", "F9", "F4", "F4");
  assert.equal(result.status, 0, result.stderr);
  const f11 = read("rule/actionable.md").split(/^## /m)[11];
  assert.equal(result.stdout, `## ${f11}\n${run(root, "--read", "D3").stdout}`);
  const seen = run(root, "--read", "F4", "F11", "--seen", "F11", "F4");
  assert.equal(seen.status, 0, seen.stderr);
  assert.equal(seen.stdout, "");
});

test("欠落や古い一覧からは本文を返さず、再生成後はコード例の見出しを除外する", t => {
  const dir = mkdtempSync(join(tmpdir(), "writing-rules-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "scripts"));
  mkdirSync(join(dir, "rule"));
  copyFileSync(join(root, script), join(dir, script));
  for (const file of sources) copyFileSync(join(root, "rule", file), join(dir, "rule", file));
  assert.equal(run(dir, "--check").status, 1);
  assert.equal(run(dir).status, 0);
  assert.equal(read("rule/index.md", dir), read("rule/index.md"));
  const file = "rule/formatting.md";
  writeFileSync(join(dir, file), read(file).replace("## ", "~~~md\n## 例\n~~~\n\n## 追記\n\n新しい本文\n\n## "));
  for (const args of [["--check"], ["--read", "A1"], ["--read", "A1", "--seen", "A1"]]) {
    const result = run(dir, ...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /generate-rule-index/);
  }
  assert.equal(run(dir).status, 0);
  assert.equal(run(dir, "--check").status, 0);
  assert.match(read("rule/index.md", dir), /- A1 追記\n/);
  assert.equal(run(dir, "--read", "A1").stdout.trim(), "## 追記\n\n新しい本文");
});

test("不正な番号や空の指定では本文を一部も出さない", () => {
  for (const args of [
    ["--read"], ["--read", "A1", "Z999"], ["--other"],
    ["--seen", "A1"], ["--check", "--seen", "A1"],
    ["--read", "--seen", "A1"], ["--read", "A1", "--seen"],
    ["--read", "A1", "--seen", ""], ["--read", "A1", "--seen", "A2", "Z999"],
    ["--read", "A1", "--seen", "A2", "--other"],
    ["--read", "A1", "--seen", "A2", "--seen", "A3"],
  ]) {
    const result = run(root, ...args);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
  }
});
