import { checkGptLinks, checkSiteRecords, questionDateWindow, unknownAnswerIds } from "./mechanical.mjs";
import { judgeQuestion } from "./judge-runner.mjs";

function isPlainObject(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

export async function scoreQuestion({ question, site, gpt }, { now = new Date(), judgeModel, judge = judgeQuestion, linkFetch = globalThis.fetch, sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)), judgeRetryDelayMs = 10000 } = {}) {
  if (!site || site.ok !== true) {
    return { verdict: "loss", reason: "site_error", fabricated: false, mechanical: null, judge_model: null };
  }
  const dateWindow = questionDateWindow(question, now);
  let mechanical = checkSiteRecords(site.records, dateWindow);
  if (mechanical.fabricated === true) {
    return { verdict: "loss", reason: "fabricated", fabricated: true, mechanical, judge_model: null };
  }
  const unknown = unknownAnswerIds(site.answer, site.records);
  if (unknown.length > 0) {
    return { verdict: "loss", reason: "fabricated_answer_citation", fabricated: true, mechanical: { ...mechanical, fabricated: true, unknown_answer_ids: unknown }, judge_model: null };
  }
  const check = site.answer_check;
  if (isPlainObject(check) && Number.isSafeInteger(check.uncited_sentences) && Number.isSafeInteger(check.unsupported_tokens)) {
    const { uncited_sentences, unsupported_tokens } = check;
    if (uncited_sentences > 0 || unsupported_tokens > 0) {
      return { verdict: "loss", reason: "fabricated_answer_sentence", fabricated: true, mechanical: { ...mechanical, fabricated: true, uncited_sentences, unsupported_tokens }, judge_model: null };
    }
    mechanical = { ...mechanical, uncited_sentences: 0, unsupported_tokens: 0 };
  }
  if (typeof judgeModel !== "string" || judgeModel.length === 0) {
    return { verdict: "invalid", reason: "not_judged", fabricated: false, mechanical, judge_model: null };
  }
  const gptAnswer = gpt?.ok === true && typeof gpt.answer === "string" ? gpt.answer : null;
  if (typeof gptAnswer === "string") {
    let links = null;
    try {
      links = await checkGptLinks(gptAnswer, { fetchImpl: linkFetch });
    } catch {
      links = null;
    }
    if (links !== null) mechanical = { ...mechanical, gpt_links: links };
  }
  let result;
  let judgeRetried = false;
  const today = new Date(now.getTime() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  try {
    result = await judge({ question, site, gptAnswer, mechanical, today, dateWindow }, { model: judgeModel });
  } catch (error) {
    if (!String(error?.message ?? error).startsWith("JUDGE_EXIT_")) {
      return { verdict: "invalid", reason: "judge_error: " + String(error?.message ?? error).slice(0, 200), fabricated: false, mechanical, judge_model: judgeModel };
    }
    judgeRetried = true;
    await sleep(judgeRetryDelayMs);
    try {
      result = await judge({ question, site, gptAnswer, mechanical, today, dateWindow }, { model: judgeModel });
    } catch (retryError) {
      return { verdict: "invalid", reason: "judge_error: " + String(retryError?.message ?? retryError).slice(0, 200), fabricated: false, mechanical, judge_model: judgeModel, judge_retried: true };
    }
  }
  let parsed = null;
  try {
    const verdict = isPlainObject(result) ? result.verdict : null;
    if (verdict === "win" || verdict === "tie" || verdict === "loss") {
      parsed = { verdict, reason: result.reason };
    }
  } catch {
    parsed = null;
  }
  if (parsed === null) {
    return { verdict: "invalid", reason: "judge_bad_verdict", fabricated: false, mechanical, judge_model: judgeModel, ...(judgeRetried ? { judge_retried: true } : {}) };
  }
  const scored = { verdict: parsed.verdict, reason: parsed.reason, fabricated: false, mechanical, judge_model: judgeModel, ...(judgeRetried ? { judge_retried: true } : {}) };
  if (isPlainObject(result.criteria)) {
    const criteria = {};
    for (const key of ["correct", "complete", "cited", "fresh"]) {
      if (["site", "gpt", "tie"].includes(result.criteria[key])) criteria[key] = result.criteria[key];
    }
    if (Object.keys(criteria).length > 0) scored.criteria = criteria;
  }
  if (isPlainObject(scored.criteria) && ["correct", "complete", "cited", "fresh"].every((key) => Object.hasOwn(scored.criteria, key))) {
    const site = ["correct", "complete", "cited", "fresh"].filter((key) => scored.criteria[key] === "site").length;
    const gptVotes = ["correct", "complete", "cited", "fresh"].filter((key) => scored.criteria[key] === "gpt").length;
    if ((scored.verdict === "loss" && site > gptVotes) || (scored.verdict === "win" && gptVotes > site)) {
      return { verdict: "invalid", reason: `judge_inconsistent: verdict=${scored.verdict} site=${site} gpt=${gptVotes}`, fabricated: false, mechanical, judge_model: judgeModel, criteria: scored.criteria, ...(judgeRetried ? { judge_retried: true } : {}) };
    }
  }
  return scored;
}
