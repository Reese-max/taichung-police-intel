import { stripPrecincts } from "./national-precinct.js";
import { councilTopicTerms } from "./national-topic-terms.js";
import { isReplyOnTopic } from "./national-reply-pool-lead.js";
import { usesCouncilPool } from "./national-council-pool.js";
import { councilQaIntentPrefix, REPEAT_PREFIX } from "./national-forecast.js";

const GENERIC = new Set(["警政", "警察", "治安", "警察局", "警局", "警方", "警察局長"]);

export function onTopicRecords(records, question, keyword) {
  if (!Array.isArray(records)) return { records, offTopicCount: 0, topic: "" };
  const questionText = typeof question === "string" ? question.replace(/\s+/g, "") : "";
  const names = new Set(records.flatMap(record => typeof record?.proposer === "string"
    ? record.proposer.split(/[、，,；;\s]+/).map(name => name.replace(/議員$/, "")) : [])
    .filter(name => name && questionText.includes(name)));
  const terms = stripPrecincts(typeof keyword === "string" ? keyword : "").split(/\s+/)
    .filter(term => term && !GENERIC.has(term) && !names.has(term.replace(/議員$/, "")));
  if (councilTopicTerms(terms.join(" ")).length === 0) return { records, offTopicCount: 0, topic: "" };
  const filtered = records.filter(record => record?.kind !== "council_qa" || isReplyOnTopic(record, terms));
  const offTopicCount = records.length - filtered.length;
  return { records: offTopicCount ? filtered : records, offTopicCount, topic: terms.join("、") };
}

export function usesTopicScope(question, councilorName) {
  if (!usesCouncilPool(question)) return false;
  const prefix = councilQaIntentPrefix(question);
  return prefix !== "依本頁質詢問答排序，議員較常問警察局的警政詞："
    && !(councilorName != null && (prefix === "依本頁質詢問答，提問議員與質詢日期：" || prefix === REPEAT_PREFIX));
}

export function offTopicNote(offTopicCount, topic, hasOnTopic) {
  if (!offTopicCount) return null;
  return { text: hasOnTopic
    ? `另有 ${offTopicCount} 筆紀錄的質詢摘錄沒有提到「${topic}」，主題可能不同，未計入。`
    : `本次查到的 ${offTopicCount} 筆紀錄，質詢摘錄都沒有提到「${topic}」，主題可能不同，因此不列入統計或清單。`, record_ids: [] };
}
