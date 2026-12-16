import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const files = readdirSync(root).filter(name => /^rule-.*\.md$/.test(name) && name !== "rule-index.md");
const read = name => readFileSync(new URL(name, root), "utf8");
const titlesByFile = new Map(files.map(file => [
  file,
  [...read(file).matchAll(/^## (.+)$/gm)].map(match => match[1]),
]));

test("ルール文書とサンプルのファイルが一対一で対応する", () => {
  const samples = readdirSync(new URL("tests/", root)).filter(name => /^rule-.*\.json$/.test(name));
  assert.ok(files.length > 0);
  assert.deepEqual(samples.sort(), files.map(name => name.replace(/\.md$/, ".json")).sort());
});

for (const [file, titles] of titlesByFile) {
  test(file + "の各ルールに修正例と維持例があり、判定の根拠を確認できる", () => {
    const groups = JSON.parse(read("tests/" + file.replace(/\.md$/, ".json")));
    assert.ok(titles.length > 0);
    assert.equal(new Set(titles).size, titles.length);
    assert.deepEqual(groups.map(group => group.rule), titles);
    for (const { rule, cases } of groups) {
      const inputs = new Set();
      for (const { context, text, action, reason } of cases) {
        assert.equal(typeof context, "string", rule);
        assert.ok(typeof text === "string" && text.trim(), rule);
        assert.ok(typeof reason === "string" && reason.trim(), rule);
        assert.ok(["edit", "keep", "ask"].includes(action), rule);
        const input = JSON.stringify([context, text]);
        assert.ok(!inputs.has(input), rule + " " + input);
        inputs.add(input);
      }
      for (const action of ["edit", "keep"]) {
        assert.ok(cases.some(item => item.action === action), rule + " " + action);
      }
    }
  });

  test(file + "の手順表と文書間の参照が実際の見出しに一致する", () => {
    const source = read(file);
    for (const [, title] of source.matchAll(/^\| (.+?) \| `methods\//gm)) {
      assert.ok(titles.includes(title), title);
    }
    for (const [, target, reference] of source.matchAll(/`(rule-[\w-]+\.md)`の「(.+)/g)) {
      const found = titlesByFile.get(target)?.some(title => reference.startsWith(title + "」"));
      assert.ok(found, target + " " + reference);
    }
  });
}
