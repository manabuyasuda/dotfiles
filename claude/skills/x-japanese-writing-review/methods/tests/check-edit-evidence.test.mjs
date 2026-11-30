import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../../scripts/check-edit-evidence.mjs", import.meta.url));
function trial(t, source, draft) {
  const dir = mkdtempSync(join(tmpdir(), "review-evidence-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = n => join(dir, n);
  writeFileSync(path("原稿.md"), source);
  const setDraft = value => writeFileSync(path("校正稿.md"), value);
  setDraft(draft);
  function run(records) {
    const args = [cli, path("原稿.md"), path("校正稿.md")];
    if (records) {
      writeFileSync(path("判定.json"), JSON.stringify(records));
      args.push(path("判定.json"));
    }
    return spawnSync(process.execPath, args, { encoding: "utf8" });
  }
  return { run, setDraft };
}

test("見出しと本文の変更を列挙し、未照合の差分や原稿にない引用を受け付けない", t => {
  const source = "# 受け付け\n\n係員は箱を点検します。\n\n箱を台車に戻します。\n";
  const { run, setDraft } = trial(t, source, source.replace("受け付け", "台車上での点検").replace("箱を台車に", "点検した箱を台車に"));
  const changes = JSON.parse(run().stdout);
  assert.equal(changes.length, 2);
  assert.equal(changes[0].before, "# 受け付け");
  assert.notEqual(run([]).status, 0);
  const rows = changes.map(({id}) => ({id, quotes: ["係員は箱を点検します。"], relation: "係員が箱を点検する。"}));
  assert.notEqual(run([{...rows[0], quotes: ["台車上で点検します。"]}, rows[1]]).status, 0);
  assert.notEqual(run([rows[0], rows[0]]).status, 0);
  setDraft(source.replace("係員は箱を点検します。","係員が箱を点検します。"));
  assert.notEqual(run(rows).status, 0);
  const [actual] = JSON.parse(run().stdout);
  assert.equal(run([{...rows[0], id: actual.id}]).status, 0);
});

test("本文の末尾への追加と先頭の削除を識別し、変更なしは判定0件で完了する", t => {
  const {run, setDraft} = trial(t, "最初\n残す行\n", "残す行\n最後\n");
  assert.deepEqual(JSON.parse(run().stdout).map(({before, after}) => [before, after]), [["最初",""],["","最後"]]);
  setDraft("最初\n残す行\n");
  assert.deepEqual(JSON.parse(run().stdout), []);
  assert.equal(run([]).status, 0);
});

test("規定の書き換えは具体例だけでは検証できず、元の規定の引用と選択肢の比較を求める", t => {
  const rule = "点検後の署名は不要です。";
  const example = "例では担当者が日付を記録します。";
  const source = `${rule}\n\n${example}\n`;
  const {run} = trial(t, source, source.replace(rule, "点検後は署名しなくても構いません。"));
  const [change] = JSON.parse(run().stdout);
  assert.equal(change.checkChoices, true);
  const row = {id: change.id, relation: "署名の要否", quotes: [example], choices: "いずれも署名を義務付けない"};
  assert.notEqual(run([row]).status, 0);
  assert.notEqual(run([{...row, quotes: [rule], choices: ""}]).status, 0);
  assert.equal(run([{...row, quotes: [rule]}]).status, 0);
});
