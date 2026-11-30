#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

function check(original, draft, args) {
  let lines;
  const terms = [];
  for (let i = 0; i < args.length; i += 2) {
    const flag = args[i];
    const value = args[i + 1];
    if (flag === "--keep" && value) terms.push(value);
    else if (flag === "--lines" && !lines && /^[1-9]\d*-[1-9]\d*$/.test(value ?? "")) lines = value.split("-").map(Number);
    else throw Error("引数は --lines 開始行-終了行 または --keep 維持する表記 で指定してください");
  }
  let originalBody = original;
  let draftBody = draft;
  let range = null;
  if (lines) {
    const source = original.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    const [start, end] = lines;
    if (end < start || end > source.length) throw Error("指定範囲が原稿の行数と一致しません");
    const prefix = source.slice(0, start - 1).join("");
    const suffix = source.slice(end).join("");
    if (draft.length < prefix.length + suffix.length || !draft.startsWith(prefix) || !draft.endsWith(suffix)) {
      throw Error("指定範囲外に変更があります");
    }
    originalBody = source.slice(start - 1, end).join("");
    draftBody = draft.slice(prefix.length, draft.length - suffix.length);
    if (suffix && draftBody && !draftBody.endsWith("\n")) throw Error("指定範囲直後の行が結合されています");
    const count = (draftBody.match(/[^\n]*\n|[^\n]+$/g) ?? []).length;
    range = count ? [start, start + count - 1] : [];
  }
  // 重複する文をまとめても用語の出現回数は減るため、減少は担当者に照合させる。
  const reducedTerms = terms.filter(term => draftBody.split(term).length < originalBody.split(term).length);
  return { range, reducedTerms };
}
try {
  const [original, draft, ...args] = process.argv.slice(2);
  if (!original || !draft) throw Error("Usage: review-draft.mjs <original> <draft> [--lines A-B] [--keep TERM]");
  const parserFlag = args.findIndex((flag, i) => i % 2 === 0 && flag === "--ending-parser");
  let parser;
  if (parserFlag >= 0) {
    [, parser] = args.splice(parserFlag, 2);
    if (!parser) throw Error("--ending-parser には uv または利用できるPythonを指定してください");
  }
  const result = check(readFileSync(original, "utf8"), readFileSync(draft, "utf8"), args);
  if (parser) {
    const script = fileURLToPath(new URL("./connective-hints.py", import.meta.url));
    const command = parser === "uv" ? ["run", "--offline", "--script", script] : [script];
    command.push(original, "--ending-pairs-with", draft);
    const index = args.findIndex((flag, i) => i % 2 === 0 && flag === "--lines");
    if (index >= 0) command.push("--lines", args[index + 1]);
    if (result.range?.length) command.push("--draft-lines", result.range.join("-"));
    const parsed = spawnSync(parser, command, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
    try {
      if (parsed.status !== 0) throw Error(parsed.error?.message || parsed.stderr?.trim() || "語尾を検査できませんでした");
      result.endingPairs = JSON.parse(parsed.stdout);
      if (!Array.isArray(result.endingPairs?.original) || !Array.isArray(result.endingPairs?.draft)) {
        throw Error("語尾検査の結果に原稿と作業稿の文の組がありません");
      }
      if (result.range?.length === 0) result.endingPairs.draft = [];
    } catch (error) {
      result.endingPairs = null;
      result.endingError = error.message;
    }
  }
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
