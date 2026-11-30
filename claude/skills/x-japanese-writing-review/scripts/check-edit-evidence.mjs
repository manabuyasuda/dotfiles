#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ruleWord = /必須|任意|禁止|不要|違反|許容|例外/u;

function changedPassages(originalPath, draftPath, source, draft) {
  // Gitの差分は一時コピーだけを比較する。文の挿入や分割後も、変更範囲を再現できる。
  const result = spawnSync("git", ["diff", "--no-index", "--no-ext-diff", "--no-textconv", "--no-color",
    "--text", "--unified=0", "--", resolve(originalPath), resolve(draftPath)], {
    encoding: "utf8", maxBuffer: 4 * (Buffer.byteLength(source) + Buffer.byteLength(draft)) + 65536,
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && result.status !== 1) throw Error(result.stderr || "差分を取得できません");
  const sourceLines = source.split(/\r?\n/);
  const draftLines = draft.split(/\r?\n/);
  const passages = [];
  for (const match of result.stdout.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
    const [, from, removed = "1", to, added = "1"] = match;
    const before = sourceLines.slice(Number(from) - 1, Number(from) - 1 + Number(removed)).join("\n");
    const after = draftLines.slice(Number(to) - 1, Number(to) - 1 + Number(added)).join("\n");
    if (!before.trim() && !after.trim()) continue;
    const key = createHash("sha256").update(JSON.stringify([from, before, to, after])).digest("hex").slice(0, 12);
    const passage = { id: key, from: Number(from), to: Number(to), before, after };
    if (ruleWord.test(before) || ruleWord.test(after)) passage.checkChoices = true;
    passages.push(passage);
  }
  return passages;
}

function verify(passages, source, records) {
  if (!Array.isArray(records)) throw Error("判定はJSON配列で指定してください");
  const required = new Map(passages.map(p => [p.id, p]));
  for (const row of records) {
    const passage = required.get(row?.id);
    if (!passage) throw Error("判定の番号が差分と一致しないか、重複しています");
    required.delete(row.id);
    if (!Array.isArray(row.quotes) || !row.quotes.length ||
        row.quotes.some(q => typeof q !== "string" || !q.trim() || !source.includes(q.replace(/\r\n/g, "\n")))) {
      throw Error(`${row.id}: 関係を示す原文をそのまま引用してください`);
    }
    if (typeof row.relation !== "string" || !row.relation.trim()) throw Error(`${row.id}: 動作と対象・条件の対応がありません`);
    if (passage.checkChoices) {
      if (typeof row.choices !== "string" || !row.choices.trim()) throw Error(`${row.id}: 読者が選べる行動を原稿と修正稿で比較してください`);
      // 実装例だけを引用して、その方法を全員の義務に変える誤修正を防ぐ。
      if (ruleWord.test(passage.before) && !row.quotes.some(q => ruleWord.test(q) && passage.before.includes(q.replace(/\r\n/g, "\n")))) {
        throw Error(`${row.id}: 変更前の差分から元の規定を引用してください`);
      }
    }
  }
  if (required.size) throw Error(`判定のない差分: ${[...required.keys()].join(", ")}`);
}

try {
  const [originalPath, draftPath, recordsPath, ...rest] = process.argv.slice(2);
  if (!originalPath || !draftPath || rest.length) throw Error("Usage: check-edit-evidence.mjs <original> <draft> [evidence.json]");
  const source = readFileSync(originalPath, "utf8");
  const passages = changedPassages(originalPath, draftPath, source, readFileSync(draftPath, "utf8"));
  if (recordsPath) verify(passages, source.replace(/\r\n/g, "\n"), JSON.parse(readFileSync(recordsPath, "utf8")));
  else console.log(JSON.stringify(passages));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
