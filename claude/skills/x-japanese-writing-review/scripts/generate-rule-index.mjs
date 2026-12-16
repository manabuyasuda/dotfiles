import { existsSync, lstatSync, readFileSync, writeFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const categories = {
  A: "formatting",
  B: "concise",
  C: "structure",
  D: "self-contained",
  E: "unambiguous",
  F: "actionable",
};

function parse(source) {
  const headings = [];
  const methods = new Map();
  let title, fence;
  for (const match of source.matchAll(/^.+$/gm)) {
    const line = match[0];
    if (fence) {
      if (fence.test(line)) fence = null;
      continue;
    }
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (marker) {
      fence = new RegExp(`^ {0,3}${marker[0]}{${marker.length},}\\s*$`);
    } else if (line.startsWith("# ")) {
      title = line.slice(2);
    } else if (line.startsWith("## ")) {
      headings.push({ name: line.slice(3), start: match.index });
    } else if (!headings.length && line.startsWith("|")) {
      const [, name, cell = ""] = line.split("|");
      const paths = Array.from(cell.matchAll(/`([^`]+)`/g), (m) => m[1]);
      if (paths.length) methods.set(name.trim(), paths);
    }
  }
  return { title, headings, methods };
}

const rules = new Map();
const lines = [
  "<!-- node scripts/generate-rule-index.mjs で原本から生成します。 -->",
  "<!-- textlint-disable ja-spacing/ja-space-between-half-and-full-width, ja-spacing/ja-no-space-around-parentheses, prh, @textlint-ja/ai-writing/no-ai-hype-expressions, ja-technical-writing/no-doubled-joshi, ja-technical-writing/ja-no-redundant-expression -->",
  "",
  "# ルール一覧",
];
for (const [letter, category] of Object.entries(categories)) {
  const file = `${category}.md`;
  const source = read(`rule/${file}`);
  const { title, headings, methods } = parse(source);
  const names = new Set(headings.map(({ name }) => name));
  if (!title || !names.size || names.size !== headings.length || [...methods.keys()].some(name => !names.has(name))) {
    fail(`rule/${file}の見出しと判定手順の対応を確認してください。`);
  }
  lines.push("", `## [${letter} ${title}](${file})`, "");
  headings.forEach(({ name, start }, i) => {
    const id = letter + (i + 1);
    lines.push(`- ${id} ${name}`);
    const body = source.slice(start, headings[i + 1]?.start);
    rules.set(id, { body, paths: methods.get(name) ?? [] });
  });
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const [mode, ...args] = process.argv.slice(2);
const separator = args.indexOf("--seen");
const ids = separator < 0 ? args : args.slice(0, separator);
const seen = new Set(separator < 0 ? [] : args.slice(separator + 1));
const check = mode === "--check" && args.length === 0;
const select = mode === "--read" && ids.length > 0 && (separator < 0 || seen.size > 0);
const index = new URL("rule/index.md", root);
const content = lines.join("\n") + "\n";
const current = existsSync(index) && read(index) === content;
if (mode === undefined) {
  if (!current) writeFileSync(index, content);
} else if (!check && !select) {
  fail("node scripts/generate-rule-index.mjs [--check | --read ID ... [--seen ID ...]]");
} else if (!current) {
  fail("rule/index.mdを更新してください。\nnode scripts/generate-rule-index.mjs");
} else if (select) {
  for (const id of [...ids, ...seen]) {
    if (!rules.has(id)) fail(`ルールID「${id}」は一覧にありません。`);
  }
  const output = [];
  const methods = new Set();
  for (const id of new Set(ids)) {
    if (seen.has(id)) continue;
    const { body, paths } = rules.get(id);
    output.push(body);
    for (const path of paths) methods.add(path);
  }
  for (const id of seen) {
    for (const path of rules.get(id).paths) methods.delete(path);
  }
  for (const path of methods) {
    if (
      !/^methods\/[\w-]+\.md$/.test(path) ||
      !lstatSync(new URL(path, root), { throwIfNoEntry: false })?.isFile()
    ) {
      fail(`メソッド「${path}」を読み込めません。`);
    }
    output.push(`## ${path}\n\n${read(path)}`);
  }
  process.stdout.write(output.join("\n"));
}
