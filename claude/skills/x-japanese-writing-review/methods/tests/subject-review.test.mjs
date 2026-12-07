import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../../scripts/subject-review.mjs", import.meta.url));
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), "subject-review-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return (command, ...inputs) => {
    const paths = inputs.map((input, i) => {
      const path = join(dir, String(i));
      writeFileSync(path, typeof input === "string" ? input : JSON.stringify(input));
      return path;
    });
    return spawnSync(process.execPath, [cli, command, ...paths], { encoding: "utf8" });
  };
}

test("対象範囲内の選択表現を原文・文番号とともに抽出する", (t) => {
  const run = fixture(t);
  const sentences = [
    "受付担当者は鍵の貸出票に署名します。",
    "鍵はこの2人のどちらか1人が事務室へ返します。",
    "電話は、この2人のうち、1人が担当します。",
    "受付係と当直係のどちらでも処理できます。",
    "この二者の一方が\t窓口に連絡します。",
    "いずれかの用紙を選びます。",
  ];
  const result = run("candidates", sentences.map((text, i) => `S${i + 8}\tL${i + 25}\t${text}`).join("\r\n"));
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), sentences.slice(1).map((text, i) => ({ id: `S${i + 9}`, text })));
  assert.deepEqual(JSON.parse(run("candidates", "").stdout), []);
});

test("順に行う動作を含む文を担当者の確認候補にする", (t) => {
  const run = fixture(t);
  const sentences = [
    "テストが十分に通ったことを確認してから、本番環境に反映します。",
    "申請を受理した後に、結果を記録します。",
    "確認後、承認します。",
    "最後に結果を報告します。",
  ];
  const numbered = sentences.map((text, i) => `S${i + 1}\tL7\t${text}`).join("\n");
  const result = run("candidates", numbered);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), sentences.slice(0, 3).map((text, i) => ({ id: `S${i + 1}`, text })));
});

test("欠けた原文・重複した番号の一覧を受理しない", (t) => {
  const run = fixture(t);
  for (const input of ["S1\tL1", "S1\tL1\t本文\nS1\tL2\tいずれか"]) {
    const result = run("candidates", input);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, "");
  }
});

test("通読で見つけた省略と機械抽出した選択肢を、重複せず原文順に並べる", (t) => {
  const run = fixture(t);
  const sentences = [
    "作業が済んだら窓口へ連絡します。",
    ...["または", "もしくは", "あるいは", "又は", "若しくは"].map(word => `受付係${word}当直係が登録します。`),
    "どちらか1人が事務室に報告します。",
    "二人のうちの一名が窓口へ連絡します。",
    "この2人のうち当直表で指定された1人が届出を受理します。",
    "受付担当者と当直者の片方が鍵を返します。",
    "受付係は結果を記録します。",
  ];
  const numbered = sentences.map((text, i) => `S${i + 1}\tL1\t${text}`).join("\n");
  const result = run("candidates", numbered, ["S7", "S1", "S1"]);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), sentences.slice(0, -1).map((text, i) => ({ id: `S${i + 1}`, text })));
  for (const ids of [["S99"], ["S0"], [null], {}, ["#S1"]]) {
    const invalid = run("candidates", numbered, ids);
    assert.notEqual(invalid.status, 0);
    assert.equal(invalid.stdout, "");
  }
});

test("別の文の同じ質問は原文を併記して一度だけ尋ね、最終報告でもその対応を検査する", (t) => {
  const run = fixture(t);
  const candidates = [{ id: "S3", text: "鍵を\t返します。" }, { id: "S9", text: "窓口へ連絡します。" }];
  const decisions = candidates.map(({ id }) => ({ id, status: "unresolved", evidence: "どちらか1人が担当。", question: "どちらが担当しますか？" }));
  const line = "どちらが担当しますか？（対象の原文：「鍵を 返します。」、「窓口へ連絡します。」）";
  const rendered = run("questions", candidates, decisions);
  assert.equal(rendered.status, 0, rendered.stderr);
  assert.equal(rendered.stdout, line + "\n");
  assert.equal(run("questions", candidates, decisions, "- " + line).status, 0);
  const withoutSources = run("questions", candidates, decisions, "どちらが担当しますか？");
  assert.notEqual(withoutSources.status, 0);
  assert.equal(withoutSources.stdout, "");
});

const candidates = Array.from({ length: 5 }, (_, i) => ({ id: `S${i + 1}`, text: `本文${i + 1}` }));
const decisions = [
  { id: "S5", status: "unresolved", evidence: "電話の担当は2人のうち1人。", question: "どちらが電話しますか？" },
  { id: "S2", status: "optional", evidence: "どちらが受け付けてもよい。", question: "" },
  { id: "S1", status: "identified", evidence: "当直表で決まる。", question: "" },
  { id: "S3", status: "unresolved", evidence: "鍵を返す担当は2人のうち1人。", question: "どちらが返却しますか？" },
  { id: "S4", status: "irrelevant", evidence: "選ぶのは用紙。", question: "" },
];

test("未解決の質問だけを判定の提出順によらず原稿順に出力する", (t) => {
  const run = fixture(t);
  const expected = "どちらが返却しますか？\nどちらが電話しますか？\n";
  const report = "修正概要\n\n- どちらが電話しますか？\n- どちらが返却しますか？\n";
  for (const extra of [[], [report]]) {
    const result = run("questions", candidates, decisions, ...extra);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, expected);
  }
  assert.equal(run("questions", [], [], "確認事項なし").status, 0);
});

test("判定の欠番・余分な番号・重複・不備や、最終報告への転載漏れは部分出力しない", (t) => {
  const run = fixture(t);
  const badFirst = (fields) => [{ ...decisions[0], ...fields }, ...decisions.slice(1)];
  const bad = [
    [candidates, decisions.slice(1)],
    [candidates, [...decisions, { ...decisions[0], id: "S10" }]],
    [candidates, [...decisions, decisions[0]]],
    [[...candidates, candidates[0]], decisions],
    [[{ id: "S1", text: "" }], [decisions[2]]],
    [candidates, badFirst({ id: "S0" })],
    [candidates, badFirst({ status: "unknown" })],
    [candidates, badFirst({ evidence: " " })],
    [candidates, badFirst({ question: "" })],
    [candidates, badFirst({ question: "1行目\n2行目" })],
    [candidates, badFirst({ status: "identified" })],
    [candidates, [null]],
    [candidates, {}],
    [candidates, decisions, "どちらが返却しますか？"],
  ];
  for (const args of bad) {
    const result = run("questions", ...args);
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, "");
    assert.ok(result.stderr.trim());
  }
});
