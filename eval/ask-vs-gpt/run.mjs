import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { readGptCache, writeGptCache, getGptAnswer, runCodex, isModelRefused, FALLBACK_MODEL } from "./gpt-baseline.mjs";
import { scoreQuestion } from "./score.mjs";
import { judgeQuestion } from "./judge-runner.mjs";
import { isSameFamilyJudgeModel } from "./judge.mjs";
import { checkAnswerSentences } from "./mechanical.mjs";

export const DEFAULT_GATEWAY_URL = "https://govintel-query-gateway.irisx-tracker.workers.dev";
export const DEFAULT_JUDGE_MODEL = "gemini-2.5-flash";
export const MAX_SITE_ANSWER_SENTENCES = 12;
export const SITE_SENTENCE_LIMIT = 1200;
export const SITE_OUTCOME_LIMIT = 120;
export const DEFAULT_TIME_BUDGET_MS = 8400000;

export function parseArgs(argv) {
  const args = { questions: undefined, out: undefined, gptCache: undefined, gatewayUrl: process.env.QUERY_GATEWAY_URL || DEFAULT_GATEWAY_URL, previewUrl: process.env.ASK_EVAL_PREVIEW_URL || undefined, judgeModel: process.env.ASK_EVAL_JUDGE_MODEL || undefined };
  const flags = { "--questions": "questions", "--out": "out", "--gpt-cache": "gptCache", "--gateway-url": "gatewayUrl", "--endpoint": "gatewayUrl", "--preview-endpoint": "previewUrl", "--judge-model": "judgeModel" };
  const usage = "USAGE: --questions <path> --out <path> --gpt-cache <path> [--gateway-url <url>] [--endpoint <url>] [--preview-endpoint <url>] [--judge-model <name>]";
  for (let i = 0; i < argv.length; i++) {
    const key = Object.hasOwn(flags, argv[i]) && flags[argv[i]];
    if (!key || !argv[i + 1] || argv[i + 1].startsWith("--")) throw new Error(usage);
    args[key] = argv[++i];
  }
  if (!args.questions || !args.out || !args.gptCache) throw new Error(usage);
  return args;
}

export function resolveTimeBudgetMs(env) {
  const value = env?.ASK_EVAL_TIME_BUDGET_S;
  if (typeof value === "string" && /^\d+$/.test(value)) {
    const seconds = Number.parseInt(value, 10);
    if (seconds > 0) return seconds * 1000;
  }
  return DEFAULT_TIME_BUDGET_MS;
}

export function readQuestions(text) {
  const rows = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    let row;
    try {
      row = JSON.parse(line);
      if (typeof row?.question !== "string" || !row.question.trim() || typeof row.category !== "string" || !row.category.trim()) throw new Error();
    } catch {
      throw new Error(`QUESTIONS_INVALID line ${index + 1}`);
    }
    const parsed = { id: typeof row.id === "string" ? row.id : `#${rows.length + 1}`, question: row.question, category: row.category };
    if (Object.hasOwn(row, "history")) {
      const history = row.history;
      if (!Array.isArray(history) || history.length < 1 || history.length > 3
        || !history.every((item) => typeof item === "string" && !/[\r\n]/.test(item) && item.trim().length >= 1 && item.trim().length <= 200)) {
        throw new Error(`QUESTIONS_INVALID line ${index + 1}`);
      }
      parsed.history = history.map((item) => item.trim());
    }
    rows.push(parsed);
  }
  return rows;
}

export function gptPrompt(question, history) {
  if (!Array.isArray(history) || history.length === 0) return question;
  return `先前的問題：${history.join("；")}。目前的問題：${question}`;
}

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export function trimAnswer(value) {
  if (!isPlainObject(value)) return null;
  if (!Array.isArray(value.sentences)) return null;
  const as_of = typeof value.as_of === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value.as_of) ? value.as_of : null;
  const sentences = value.sentences
    .filter(s => isPlainObject(s) && typeof s.text === "string" && s.text.trim().length > 0)
    .slice(0, MAX_SITE_ANSWER_SENTENCES)
    .map(s => {
      const full = typeof s.source_text === "string" && s.source_text.trim().length > 0 ? s.source_text : s.text;
      return {
        text: Array.from(full).slice(0, SITE_SENTENCE_LIMIT).join(""),
        record_ids: Array.isArray(s.record_ids) ? s.record_ids.filter(Number.isSafeInteger).slice(0, 50) : [],
      };
    });
  return { as_of, sentences };
}

export async function askSite(question, { gatewayUrl, fetchImpl, history }) {
  let response;
  try {
    response = await fetchImpl(new URL("/national/ask", gatewayUrl).href, {
      method: "POST", headers: { "content-type": "application/json" },
      body: Array.isArray(history) && history.length > 0
        ? JSON.stringify({ question, history: history.map((q) => ({ question: q })) })
        : JSON.stringify({ question }),
      signal: AbortSignal.timeout(60000),
    });
  } catch (error) {
    return { ok: false, error: "FETCH_ERROR: " + String(error?.message ?? error).slice(0, 200) };
  }
  if (!response.ok) return { ok: false, error: "HTTP_" + response.status };
  let body;
  try { body = await response.json(); } catch { return { ok: false, error: "BAD_JSON" }; }
  const records = Array.isArray(body?.records) ? body.records : [];
  const fallback_reason = body?.parser?.fallback_reason;
  return {
    ok: true, parser_kind: body?.parser?.kind ?? null,
    parser_fallback_reason: typeof fallback_reason === "string" && /^[A-Z0-9_]{1,40}$/.test(fallback_reason) ? fallback_reason : null,
    record_count: records.length,
    record_ids: records.map(r => r?.id).filter(Number.isSafeInteger),
    records: records
      .filter(r => r !== null && typeof r === "object" && !Array.isArray(r))
      .slice(0, 50)
      .map(r => ({
        id: r.id,
        jurisdiction: typeof r.jurisdiction === "string" ? r.jurisdiction : null,
        title: typeof r.title === "string" ? r.title : null,
        event_date: typeof r.event_date === "string" ? r.event_date : null,
        official_url: typeof r.official_url === "string" ? r.official_url : null,
        external_id: typeof r.external_id === "string" ? r.external_id : null,
        case_number: typeof r.case_number === "string" ? r.case_number : null,
        ...(typeof r.kind === "string" && r.kind.trim() ? { kind: r.kind.trim() } : {}),
        ...(typeof r.outcome === "string" && r.outcome.trim() ? { outcome: Array.from(r.outcome.trim()).slice(0, SITE_OUTCOME_LIMIT).join("") } : {}),
      })),
    total: Number.isSafeInteger(body?.total) ? body.total : null,
    total_capped: typeof body?.total_capped === "boolean" ? body.total_capped : null,
    has_next: typeof body?.next_cursor === "string",
    answer: trimAnswer(body?.answer),
    answer_check: checkAnswerSentences(body?.answer, records),
    answer_kind: isPlainObject(body?.answer) && (body.answer.kind === "llm" || body.answer.kind === "template") ? body.answer.kind : null,
    answer_fallback_reason: typeof body?.answer?.fallback_reason === "string" && /^[A-Z0-9_]{1,40}$/.test(body.answer.fallback_reason) ? body.answer.fallback_reason : null,
  };
}

export function summarize(results) {
  const overall = { n: 0, win: 0, tie: 0, loss: 0, invalid: 0, fabricated: 0 };
  const byCategory = {};
  for (const { category, verdict, fabricated } of results) {
    if (!["win", "tie", "loss", "invalid"].includes(verdict)) throw new Error("BAD_VERDICT");
    if (!Object.hasOwn(byCategory, category)) Object.defineProperty(byCategory, category, { value: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 }, enumerable: true });
    overall.n++;
    overall[verdict]++;
    if (fabricated === true) overall.fabricated++;
    byCategory[category].n++;
    byCategory[category][verdict]++;
  }
  return { overall, byCategory, counted: overall.n > 0 && overall.invalid * 2 <= overall.n };
}

export function judgeAbortCategory(reason) {
  if (typeof reason !== "string" || !reason.startsWith("judge_error:")) return null;
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(reason)) return "quota";
  if (/401|403/.test(reason)) return "auth";
  return null;
}

export async function main(argv, { fetchImpl = globalThis.fetch, now = () => new Date(), log = console.error, runGpt = runCodex, judge = judgeQuestion, judgeModel = undefined, defaultJudgeModel = undefined, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), siteRetryDelayMs = 5000, gptRetryDelayMs = 5000, clock = () => Date.now(), timeBudgetMs = resolveTimeBudgetMs(process.env) } = {}) {
  let args, questions;
  try {
    args = parseArgs(argv);
    questions = readQuestions(await readFile(args.questions, "utf8"));
  } catch (error) {
    log(error.message);
    return 2;
  }
  let cache;
  try { cache = await readGptCache(args.gptCache); } catch (error) { log(error.message); return 2; }
  let effectiveJudgeModel = judgeModel ?? args.judgeModel ?? defaultJudgeModel;
  if (typeof effectiveJudgeModel === "string" && effectiveJudgeModel.trim().toLowerCase() === "none") effectiveJudgeModel = undefined;
  const judged = typeof effectiveJudgeModel === "string" && effectiveJudgeModel.length > 0;
  const judgeSameFamily = judged && isSameFamilyJudgeModel(effectiveJudgeModel);
  const previewEnabled = typeof args.previewUrl === "string" && args.previewUrl.trim().length > 0;
  async function decide(site, gpt, prompt) {
    if (site.ok !== true) return { verdict: "loss", reason: "site_error", fabricated: false };
    if (gpt.ok !== true) return { verdict: "invalid", reason: "gpt_unavailable", fabricated: false };
    if (!judged) return { verdict: "invalid", reason: "not_judged", fabricated: false };
    const scored = await scoreQuestion({ question: prompt, site, gpt }, { now: now(), judgeModel: effectiveJudgeModel, judge });
    const decision = { verdict: scored.verdict, reason: scored.reason, fabricated: scored.fabricated, mechanical: scored.mechanical, judge_model: scored.judge_model };
    if (scored.judge_retried === true) decision.judge_retried = true;
    if (scored.criteria !== undefined) decision.criteria = scored.criteria;
    return decision;
  }
  const rows = [];
  let siteRetried = 0;
  let gptRetried = 0;
  let judgeStreakCategory = null;
  let judgeStreak = 0;
  const startedAt = clock();
  for (const [index, { id, category, question, history }] of questions.entries()) {
    let site = await askSite(question, { gatewayUrl: args.gatewayUrl, fetchImpl, history });
    if (site.ok === false && typeof site.error === "string" && site.error.startsWith("FETCH_ERROR")) {
      siteRetried++;
      await sleep(siteRetryDelayMs);
      site = await askSite(question, { gatewayUrl: args.gatewayUrl, fetchImpl, history });
    }
    const prompt = gptPrompt(question, history);
    let gpt;
    const gptOptions = { cache, now: now().getTime(), run: runGpt };
    try {
      gpt = { ok: true, ...await getGptAnswer(prompt, gptOptions) };
    } catch (error) {
      const message = String(error?.message ?? error);
      const primary_error = message.slice(0, 200);
      const retryFallback = async () => {
        try {
          gpt = { ok: true, ...await getGptAnswer(prompt, { ...gptOptions, run: (q) => runGpt(q, { model: FALLBACK_MODEL }) }), fallback_model: FALLBACK_MODEL, primary_error };
          delete cache[prompt]; // a fallback answer must not stand in for the configured model on later runs
        } catch (retryError) {
          gpt = { ok: false, error: String(retryError?.message ?? retryError).slice(0, 200), fallback_model: FALLBACK_MODEL, primary_error };
        }
      };
      if (isModelRefused(message)) {
        gptRetried++;
        await retryFallback();
      } else if (message.startsWith("CODEX_EXIT_")) {
        gptRetried++;
        await sleep(gptRetryDelayMs);
        await retryFallback();
      } else if (message === "GPT_EMPTY_ANSWER") {
        gptRetried++;
        await sleep(gptRetryDelayMs);
        try {
          gpt = { ok: true, ...await getGptAnswer(prompt, gptOptions) };
        } catch (retryError) {
          gpt = { ok: false, error: String(retryError?.message ?? retryError).slice(0, 200), primary_error };
        }
      } else {
        gpt = { ok: false, error: primary_error };
      }
    }
    const row = { id, category, question, ...(history === undefined ? {} : { history }), site, gpt, verdict: undefined, reason: undefined, fabricated: false };
    Object.assign(row, await decide(site, gpt, prompt));
    const siteStatus = site.ok === true ? "ok" : (String(site.error ?? "").split(":", 1)[0].trim() || "error");
    const gptStatus = gpt.ok === true ? (gpt.cached === true ? "cached" : "ok") : "error";
    const reasonKey = typeof row.reason === "string" && row.reason.length > 0
      ? String(row.reason).split(" ", 1)[0].replace(/:$/, "").slice(0, 60)
      : "none";
    const elapsedMs = clock() - startedAt;
    log(`ask-vs-gpt progress: ${index + 1}/${questions.length} id=${id} site=${siteStatus} gpt=${gptStatus} verdict=${row.verdict} reason=${reasonKey} elapsed_s=${Math.round(elapsedMs / 1000)}`);
    const streakCategory = judgeAbortCategory(row.reason);
    if (streakCategory !== null) {
      judgeStreak = streakCategory === judgeStreakCategory ? judgeStreak + 1 : 1;
      judgeStreakCategory = streakCategory;
      if (judgeStreak >= 3) {
        log(`ask-vs-gpt aborted: judge CLI failed on 3 consecutive questions with the same ${streakCategory} error: ${String(row.reason).slice(0, 200)}`);
        await writeReport(buildReport(rows, true));
        return 3;
      }
    } else {
      judgeStreak = 0;
      judgeStreakCategory = null;
    }
    if (previewEnabled) {
      let previewSite = await askSite(question, { gatewayUrl: args.previewUrl, fetchImpl, history });
      if (previewSite.ok === false && typeof previewSite.error === "string" && previewSite.error.startsWith("FETCH_ERROR")) {
        await sleep(siteRetryDelayMs);
        previewSite = await askSite(question, { gatewayUrl: args.previewUrl, fetchImpl, history });
      }
      row.preview = { site: previewSite, ...await decide(previewSite, gpt, prompt) };
    }
    rows.push(row);
    await writeGptCache(args.gptCache, cache);
    await writeReport(buildReport(rows, true));
    if (elapsedMs >= timeBudgetMs && index + 1 < questions.length) {
      const remaining = questions.slice(index + 1);
      for (const skipped of remaining) {
        const skippedRow = { id: skipped.id, category: skipped.category, question: skipped.question, ...(skipped.history === undefined ? {} : { history: skipped.history }), site: { ok: false, error: "SKIPPED_TIME_BUDGET" }, gpt: { ok: false, error: "SKIPPED_TIME_BUDGET" }, verdict: "invalid", reason: "time_budget", fabricated: false };
        if (previewEnabled) skippedRow.preview = { site: { ok: false, error: "SKIPPED_TIME_BUDGET" }, verdict: "invalid", reason: "time_budget", fabricated: false };
        rows.push(skippedRow);
      }
      log(`ask-vs-gpt time budget reached: skipped ${remaining.length} of ${questions.length} questions after elapsed_s=${Math.round(elapsedMs / 1000)}`);
      break;
    }
  }
  if (questions.length === 0) await writeGptCache(args.gptCache, cache);
  function buildReport(rows, partial) {
    const invalidReasons = new Map();
    for (const row of rows) if (row.verdict === "invalid") invalidReasons.set(row.reason, (invalidReasons.get(row.reason) ?? 0) + 1);
    const site_error_reasons = {};
    for (const row of rows) {
      if (row.reason === "site_error") {
        const key = String(row.site?.error ?? "").split(":", 1)[0].trim();
        site_error_reasons[key] = (site_error_reasons[key] ?? 0) + 1;
      }
    }
    const gpt_error_reasons = Object.create(null);
    for (const row of rows) {
      if (row.gpt.ok !== true) {
        const key = String(row.gpt.error).split(":", 1)[0].trim().slice(0, 60);
        gpt_error_reasons[key] = (gpt_error_reasons[key] ?? 0) + 1;
      }
    }
    const loss_breakdown = { site_error: 0, fabricated: 0, judged: 0, criteria_gpt: { correct: 0, complete: 0, cited: 0, fresh: 0 } };
    for (const row of rows) {
      if (row.verdict === "loss") {
        if (row.reason === "site_error") loss_breakdown.site_error++;
        else if (row.fabricated === true) loss_breakdown.fabricated++;
        else loss_breakdown.judged++;
      }
      for (const key of ["correct", "complete", "cited", "fresh"]) {
        if (row.criteria?.[key] === "gpt") loss_breakdown.criteria_gpt[key]++;
      }
    }
    const { overall, byCategory, counted } = summarize(rows);
    const overall_by_parser = { llm: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 }, rules: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 } };
    for (const row of rows) {
      if (row.site?.ok !== true) continue;
      const bucket = row.site.parser_kind === "llm" ? overall_by_parser.llm : overall_by_parser.rules;
      bucket.n++;
      bucket[row.verdict]++;
    }
    const overall_by_answer_kind = { llm: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 }, template: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 } };
    for (const row of rows) {
      if (row.site?.ok !== true) continue;
      const bucket = row.site.answer_kind === "llm" ? overall_by_answer_kind.llm : overall_by_answer_kind.template;
      bucket.n++;
      bucket[row.verdict]++;
    }
    const report = { schema: "ask-vs-gpt-run/v0", generated_at: now().toISOString(), gateway_url: args.gatewayUrl, judged, judge_model: judged ? effectiveJudgeModel : null, judge: { model: judged ? effectiveJudgeModel : null, same_family_as_baseline: judgeSameFamily }, gpt_answered: rows.filter(row => row.gpt.ok === true).length, gpt_cached: rows.filter(row => row.gpt.cached === true).length, invalid_reasons: Object.fromEntries(invalidReasons), site_retried: siteRetried, site_error_reasons, gpt_retried: gptRetried, gpt_error_reasons, loss_breakdown, overall, overall_by_parser, overall_by_answer_kind, byCategory, counted, partial, completed: rows.length, total_questions: questions.length, questions: rows };
    if (previewEnabled) {
      const preview_by_answer_kind = { llm: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 }, template: { n: 0, win: 0, tie: 0, loss: 0, invalid: 0 } };
      for (const row of rows) {
        if (row.preview?.site?.ok !== true) continue;
        const bucket = row.preview.site.answer_kind === "llm" ? preview_by_answer_kind.llm : preview_by_answer_kind.template;
        bucket.n++;
        bucket[row.preview.verdict]++;
      }
      const previewSummary = summarize(rows.map((row) => ({ category: row.category, verdict: row.preview.verdict, fabricated: row.preview.fabricated })));
      report.preview = { gateway_url: args.previewUrl, overall: previewSummary.overall, byCategory: previewSummary.byCategory, counted: previewSummary.counted, overall_by_answer_kind: preview_by_answer_kind };
    }
    return report;
  }
  async function writeReport(report) {
    await mkdir(path.dirname(args.out), { recursive: true });
    await writeFile(args.out + ".tmp", JSON.stringify(report, null, 2) + "\n");
    await rename(args.out + ".tmp", args.out);
  }
  const report = buildReport(rows, false);
  await writeReport(report);
  const { overall, counted, loss_breakdown, site_error_reasons, overall_by_answer_kind } = report;
  const pairs = (entries) => entries.length === 0 ? "none" : entries.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([key, count]) => `${key}=${count}`).join(",");
  const invalidCounts = new Map();
  for (const row of rows) {
    if (row.verdict !== "invalid") continue;
    const key = String(row.reason).split(" ", 1)[0].replace(/:$/, "").slice(0, 60);
    invalidCounts.set(key, (invalidCounts.get(key) ?? 0) + 1);
  }
  log(`ask-vs-gpt summary: n=${overall.n} win=${overall.win} tie=${overall.tie} loss=${overall.loss} invalid=${overall.invalid} fabricated=${overall.fabricated} counted=${counted} | losses site_error=${loss_breakdown.site_error} fabricated=${loss_breakdown.fabricated} judged=${loss_breakdown.judged} | site_errors ${pairs(Object.entries(site_error_reasons))} | invalid ${pairs([...invalidCounts.entries()])} | answers llm=${overall_by_answer_kind.llm.n} template=${overall_by_answer_kind.template.n}${judgeSameFamily ? " | 裁判與 GPT 對照組同家族，分數偏向 GPT 的風險較高，不與 Gemini 裁判的輪次直接比較" : ""}`);
  if (previewEnabled) {
    const p = report.preview;
    log(`ask-vs-gpt preview summary: n=${p.overall.n} win=${p.overall.win} tie=${p.overall.tie} loss=${p.overall.loss} invalid=${p.overall.invalid} fabricated=${p.overall.fabricated} counted=${p.counted} | answers llm=${p.overall_by_answer_kind.llm.n} template=${p.overall_by_answer_kind.template.n}`);
  }
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) process.exitCode = await main(process.argv.slice(2), { defaultJudgeModel: DEFAULT_JUDGE_MODEL });
