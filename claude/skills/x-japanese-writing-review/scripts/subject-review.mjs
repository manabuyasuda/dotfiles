#!/usr/bin/env node
import { readFileSync } from "node:fs";

// 物や方法の選択にも同じ表現を使うため、表記だけで著者への質問にはしない。
const choice = /どちら(?:か|でも)|いずれ(?:か|でも)|どっち(?:か|でも)|(?:のうち|の中から|の中の)[^。！？]{0,24}(?:[1１一](?:人|名)|ひとり|一方|片方)|(?:両者|[2２二]者)(?:のうち)?の?(?:一方|片方)|の(?:片方|一方)が/u;
const alternativeSubject = /(?:または|もしくは|あるいは|又は|若しくは)[^。！？]{1,40}が/u;
const actionOrder = /[てで]から|[ただ]後[にで]|後[、，]/u;
const states = new Set(["identified", "optional", "unresolved", "irrelevant"]);
const sentenceId = /^S[1-9]\d*$/;

function candidates(file, extraFile) {
  const result = [];
  const seen = new Set();
  const extraIds = extraFile ? JSON.parse(readFileSync(extraFile, "utf8")) : [];
  if (!Array.isArray(extraIds) || !extraIds.every(id => typeof id === "string" && sentenceId.test(id))) {
    throw Error("通読で見つけた候補は原稿の文番号の配列で指定してください");
  }
  const pending = new Set(extraIds);
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line) continue;
    const match = /^(S[1-9]\d*)\tL[1-9]\d*\t([^\n]+)$/.exec(line);
    if (!match || seen.has(match[1])) throw Error(`採番済み原稿の行が不正です: ${line}`);
    const [, id, text] = match;
    seen.add(id);
    const foundByReader = pending.delete(id);
    if (foundByReader || choice.test(text) || alternativeSubject.test(text) || actionOrder.test(text)) {
      result.push({ id, text });
    }
  }
  if (pending.size) throw Error(`原稿にない文番号があります: ${[...pending].join(", ")}`);
  return result;
}

function readRows(file) {
  const rows = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(rows)) throw Error(`JSON 配列が必要です: ${file}`);
  const byId = new Map();
  for (const row of rows) {
    if (!row || typeof row.id !== "string" || !sentenceId.test(row.id) || byId.has(row.id)) {
      throw Error(`文番号が不正または重複しています: ${row?.id}`);
    }
    byId.set(row.id, row);
  }
  return byId;
}

function questions(candidateFile, decisionFile, reportFile) {
  const wanted = readRows(candidateFile);
  const decisions = readRows(decisionFile);
  const sourcesByQuestion = new Map();
  for (const [id, candidate] of wanted) {
    if (typeof candidate.text !== "string" || !candidate.text.trim()) throw Error(`${id}: 原文がありません`);
    const row = decisions.get(id);
    if (!row) throw Error(`${id}: 判定がありません`);
    if (!states.has(row.status) || typeof row.evidence !== "string" || !row.evidence.trim()) {
      throw Error(`${id}: 判定または根拠が不正です`);
    }
    const unresolved = row.status === "unresolved";
    if (typeof row.question !== "string" || /[\r\n]/.test(row.question) || Boolean(row.question.trim()) !== unresolved) {
      throw Error(`${id}: 未解決の判定だけに1行の質問が必要です`);
    }
    if (unresolved) {
      const question = row.question.trim();
      if (!sourcesByQuestion.has(question)) sourcesByQuestion.set(question, []);
      sourcesByQuestion.get(question).push(candidate.text.replace(/\s+/gu, " ").trim());
    }
    decisions.delete(id);
  }
  if (decisions.size) throw Error(`候補にない判定があります: ${[...decisions.keys()].join(", ")}`);
  // 同じ質問を複数の動作に使ったときは、どの動作の担当を尋ねているかを本文で示す。
  const result = [];
  for (const [question, sources] of sourcesByQuestion) {
    const quotes = [...new Set(sources)].map(text => `「${text}」`).join("、");
    result.push(sources.length === 1 ? question : `${question}（対象の原文：${quotes}）`);
  }
  if (reportFile) {
    const report = readFileSync(reportFile, "utf8");
    for (const question of result) {
      if (!report.includes(question)) throw Error(`最終報告に質問がありません: ${question}`);
    }
  }
  return result;
}

const [command, ...files] = process.argv.slice(2);
try {
  if (command === "candidates" && (files.length === 1 || files.length === 2)) {
    console.log(JSON.stringify(candidates(...files)));
  } else if (command === "questions" && (files.length === 2 || files.length === 3)) {
    for (const question of questions(...files)) console.log(question);
  } else {
    throw Error("Usage: subject-review.mjs candidates <numbered.tsv> [extra-ids.json] | questions <candidates.json> <decisions.json> [report.md]");
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
