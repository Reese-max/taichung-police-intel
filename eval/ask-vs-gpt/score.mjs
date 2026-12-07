import { checkSiteRecords, questionDateWindow } from "./mechanical.mjs";
import { judgeQuestion } from "./judge-runner.mjs";

export async function scoreQuestion({ question, site, gpt }, { now = new Date(), judgeModel, judge = judgeQuestion } = {}) {
  if (!site || site.ok !== true) {
    return { verdict: "loss", reason: "site_error", fabricated: false, mechanical: null, judge_model: null };
  }
  const mechanical = checkSiteRecords(site.records, questionDateWindow(question, now));
  if (mechanical.fabricated === true) {
    return { verdict: "loss", reason: "fabricated", fabricated: true, mechanical, judge_model: null };
  }
  if (typeof judgeModel !== "string" || judgeModel.length === 0) {
    return { verdict: "loss", reason: "not_judged", fabricated: false, mechanical, judge_model: null };
  }
  const gptAnswer = gpt?.ok === true && typeof gpt.answer === "string" ? gpt.answer : null;
  try {
    const result = await judge({ question, site, gptAnswer, mechanical }, { model: judgeModel });
    return { verdict: result.verdict, reason: result.reason, fabricated: false, mechanical, judge_model: judgeModel };
  } catch (error) {
    return { verdict: "loss", reason: "judge_error: " + String(error?.message ?? error).slice(0, 200), fabricated: false, mechanical, judge_model: judgeModel };
  }
}
