import { stripPrecincts } from "./national-precinct.js";
import { councilTopicTerms } from "./national-topic-terms.js";
import { isReplyOnTopic } from "./national-reply-pool-lead.js";
import { usesCouncilPool } from "./national-council-pool.js";
import { councilQaIntentPrefix, REPEAT_PREFIX } from "./national-forecast.js";

const GENERIC_TERMS = new Set(["警政", "警察", "治安", "警察局", "警局", "警方", "警察局長"]);
const FORECAST_PREFIX = "依本頁質詢問答排序，議員較常問警察局的警政詞：";
const COUNCILOR_RANK_PREFIX = "依本頁質詢問答，提問議員與質詢日期：";

const proposerNames = record => typeof record?.proposer === "string"
  ? record.proposer.split(/[、，,；;\s]+/).map(name => name.replace(/議員$/, "")).filter(name => name !== "")
  : [];

// /national/search also matches a council_qa row when the keyword only appears
// in the police reply, so rankings and lists must count only rows whose title
// subject covers the keyword's topic terms. An unrecognised keyword never
// hides records: it returns the same array with offTopicCount 0.
export function onTopicRecords(records, question, keyword) {
  const compact = typeof question === "string" ? question.replace(/\s+/g, "") : "";
  const names = new Set();
  for (const record of Array.isArray(records) ? records : []) {
    for (const name of proposerNames(record)) names.add(name);
  }
  const terms = stripPrecincts(typeof keyword === "string" ? keyword : "")
    .split(/\s+/)
    .filter(term => term !== "" && !GENERIC_TERMS.has(term)
      && !(names.has(term.replace(/議員$/, "")) && compact.includes(term.replace(/議員$/, ""))));
  if (!Array.isArray(records) || councilTopicTerms(terms.join(" ")).length === 0) {
    return { records, offTopicCount: 0, topic: "" };
  }
  const topic = terms.join("、");
  const kept = records.filter(record => record?.kind !== "council_qa" || isReplyOnTopic(record, terms));
  return kept.length === records.length
    ? { records, offTopicCount: 0, topic }
    : { records: kept, offTopicCount: records.length - kept.length, topic };
}

// Topic scoping answers "who asked / what was promised on X": it applies to the
// same intents that pool records, except the forecast ranking (it ranks topics,
// not councilors) and named-councilor rank/repeat questions (NIN-1142).
export function usesTopicScope(question, councilorName) {
  if (!usesCouncilPool(question)) return false;
  const prefix = councilQaIntentPrefix(question);
  if (prefix === FORECAST_PREFIX) return false;
  if (councilorName !== null && (prefix === COUNCILOR_RANK_PREFIX || prefix === REPEAT_PREFIX)) return false;
  return true;
}

export function offTopicNote(offTopicCount, topic, hasOnTopic) {
  if (offTopicCount === 0) return null;
  return {
    text: hasOnTopic
      ? `另有 ${offTopicCount} 筆紀錄的質詢摘錄沒有提到「${topic}」，主題可能不同，未計入。`
      : `本次查到的 ${offTopicCount} 筆紀錄，質詢摘錄都沒有提到「${topic}」，主題可能不同，因此不列入統計或清單。`,
    record_ids: [],
  };
}
