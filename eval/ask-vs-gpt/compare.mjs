import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const VERDICT_RANK = { win: 2, tie: 1, loss: 0 };
const KIND_ORDER = { regressed: 0, improved: 1, other: 2 };
const USAGE = "USAGE: --before <report.json> --after <report.json>";

function isPlainObject(value) {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function indexById(report) {
  const rows = new Map();
  for (const row of report.questions) {
    if (typeof row !== "object" || row === null) continue;
    if (typeof row.id !== "string" || row.id === "") continue;
    if (!rows.has(row.id)) rows.set(row.id, row);
  }
  return rows;
}

function verdictOf(row) {
  return typeof row.verdict === "string" ? row.verdict : "invalid";
}

function reasonOf(row) {
  return String(row.reason ?? "").slice(0, 120);
}

export function compareRuns(before, after) {
  for (const report of [before, after]) {
    if (!isPlainObject(report) || !Array.isArray(report.questions)) throw new Error("INVALID_REPORT");
  }
  const beforeRows = indexById(before);
  const afterRows = indexById(after);
  const counts = { regressed: 0, improved: 0, other: 0, unchanged: 0 };
  const changed = [];
  for (const [id, beforeRow] of beforeRows) {
    const afterRow = afterRows.get(id);
    if (afterRow === undefined) continue;
    const beforeVerdict = verdictOf(beforeRow);
    const afterVerdict = verdictOf(afterRow);
    if (beforeVerdict === afterVerdict) {
      counts.unchanged++;
      continue;
    }
    const beforeRank = Object.hasOwn(VERDICT_RANK, beforeVerdict) ? VERDICT_RANK[beforeVerdict] : undefined;
    const afterRank = Object.hasOwn(VERDICT_RANK, afterVerdict) ? VERDICT_RANK[afterVerdict] : undefined;
    let kind = "other";
    if (beforeRank !== undefined && afterRank !== undefined) kind = afterRank < beforeRank ? "regressed" : "improved";
    counts[kind]++;
    changed.push({
      id,
      category: afterRow.category ?? beforeRow.category ?? "",
      before: beforeVerdict,
      after: afterVerdict,
      before_reason: reasonOf(beforeRow),
      after_reason: reasonOf(afterRow),
      after_answer_kind: typeof afterRow.site?.answer_kind === "string" ? afterRow.site.answer_kind : "",
      kind,
    });
  }
  const only_before = [...beforeRows.keys()].filter((id) => !afterRows.has(id)).sort();
  const only_after = [...afterRows.keys()].filter((id) => !beforeRows.has(id)).sort();
  changed.sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind] || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { counts, changed, only_before, only_after };
}

export function formatComparison(result) {
  const { counts, changed, only_before, only_after } = result;
  const lines = [`ask-vs-gpt compare: regressed=${counts.regressed} improved=${counts.improved} other=${counts.other} unchanged=${counts.unchanged} only_before=${only_before.length} only_after=${only_after.length}`];
  for (const change of changed) {
    const line = `${change.kind.toUpperCase()} ${change.id} ${change.category} ${change.before} -> ${change.after}`;
    lines.push(change.after_reason === "" ? line : `${line} | ${change.after_reason}`);
  }
  return lines;
}

function parseCompareArgs(argv) {
  const flags = { "--before": "before", "--after": "after" };
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const key = Object.hasOwn(flags, argv[i]) && flags[argv[i]];
    if (!key || !argv[i + 1] || argv[i + 1].startsWith("--")) throw new Error(USAGE);
    args[key] = argv[++i];
  }
  if (!args.before || !args.after) throw new Error(USAGE);
  return args;
}

async function main(argv) {
  let args;
  try {
    args = parseCompareArgs(argv);
  } catch {
    console.error(USAGE);
    return 2;
  }
  let result;
  try {
    const before = JSON.parse(await readFile(args.before, "utf8"));
    const after = JSON.parse(await readFile(args.after, "utf8"));
    result = compareRuns(before, after);
  } catch (error) {
    console.error(`compare: ${String(error.message ?? error).split("\n", 1)[0]}`);
    return 1;
  }
  for (const line of formatComparison(result)) console.log(line);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2));
