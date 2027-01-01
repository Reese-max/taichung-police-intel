import { councilQaIntentPrefix, REPEAT_PREFIX, REASK_PREFIX, UNCLEAR_REPLY_PREFIX, IMPROVEMENT_PLEDGE_PREFIX, asksLatestFollowup, CATALOG_EVERY_DATE_PREFIX } from "./national-forecast.js";
import { asksHowPoliceAnswered } from "./national-lead.js";
import { POLICE_SUBTOPIC_TERMS } from "./national-answer.js";
import { councilorRankLeadSentence, councilorRankExamplesSentence, forecastLeadSentence, repeatAskerLeadSentence, catalogEveryMeetingLeadSentence, isCatalogSessionLead } from "./national-forecast-lead.js";
import { COUNCIL_TOPIC_LABELS, councilTopicLabels } from "./national-topic-terms.js";
import { reaskLeadSentence } from "./national-reask-lead.js";
import { unclearReplyLeadSentence } from "./national-unclear-reply-lead.js";
import { improvementPledgeLeadSentence } from "./national-pledge-lead.js";
import { followupCommitmentLeadSentence } from "./national-followup-lead.js";
import { councilCaseListSentence } from "./national-council-case-list.js";

const COUNCILOR_RANK_PREFIX = "依本頁質詢問答，提問議員與質詢日期：";
const FORECAST_PREFIX = "依本頁質詢問答排序，議員較常問警察局的警政詞：";

const POOL_LEADS = new Map([
  [COUNCILOR_RANK_PREFIX, councilorRankLeadSentence],
  [FORECAST_PREFIX, forecastLeadSentence],
  [REPEAT_PREFIX, (records, question, options) => repeatAskerLeadSentence(records, question) ?? catalogEveryMeetingLeadSentence(records, question, options)],
]);

// The four follow-up intents answer from up to 1,020 pooled records with concrete
// cases; their page-level lead stays the fallback when no case is found.
const CASE_LIST_LEADS = new Map([
  [REASK_PREFIX, reaskLeadSentence],
  [UNCLEAR_REPLY_PREFIX, unclearReplyLeadSentence],
  [IMPROVEMENT_PLEDGE_PREFIX, improvementPledgeLeadSentence],
  ["答復中含會後追蹤承諾", followupCommitmentLeadSentence],
]);

// The case-list follow-up intents pool the jurisdiction's council records.
// Latest-meeting follow-up questions already have a latest-meeting answer.
export function usesCaseListPool(question) {
  return typeof question === "string" && CASE_LIST_LEADS.has(councilQaIntentPrefix(question))
    && !asksLatestFollowup(question);
}

// Pool ranking only pays off for the three single-jurisdiction ranking leads;
// questions that also ask how the bureau answered keep the page's reply leads.
// The case-list intents always use the pool.
export function usesCouncilPool(question) {
  if (usesCaseListPool(question)) return true;
  if (typeof question !== "string") return false;
  const prefix = councilQaIntentPrefix(question);
  if (!POOL_LEADS.has(prefix)) return false;
  return !asksHowPoliceAnswered(question);
}

const recordDay = record => {
  const day = typeof record?.event_date === "string" ? record.event_date.slice(0, 10) : "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return "";
  const parsed = Date.parse(day + "T00:00:00Z");
  return Number.isNaN(parsed) || new Date(parsed).toISOString().slice(0, 10) !== day ? "" : day;
};

const proposerNames = record => typeof record?.proposer === "string"
  ? [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => name !== ""))]
  : [];

// The pooled lead can name many councilors and topics; cite each label's
// newest matching records round-robin so none loses its citation to the rest.
export function limitCitations(record_ids, pool, text) {
  const cited = new Set(Array.isArray(record_ids) ? record_ids : []);
  const candidates = pool
    .filter(record => record !== null && typeof record === "object" && cited.has(record.id))
    .sort((a, b) => recordDay(b).localeCompare(recordDay(a)));
  const namePool = new Set();
  for (const record of pool) for (const name of proposerNames(record)) namePool.add(name);
  const labels = [...new Set([...namePool, ...POLICE_SUBTOPIC_TERMS, ...COUNCIL_TOPIC_LABELS].filter(label => text.includes(label)))]
    .sort((a, b) => text.indexOf(a) - text.indexOf(b));
  const matches = (record, label) => proposerNames(record).includes(label)
    || (typeof record.title === "string" && record.title.includes(label))
    || councilTopicLabels(record.title).includes(label);
  const queues = labels.map(label => ({ taken: 0, items: candidates.filter(record => matches(record, label)) }));
  const picked = [];
  const pickedIds = new Set();
  while (picked.length < 28) {
    let progress = false;
    for (const queue of queues) {
      if (queue.taken >= 3) continue;
      let record = null;
      while (queue.items.length > 0) {
        const candidate = queue.items.shift();
        if (!pickedIds.has(candidate.id)) { record = candidate; break; }
      }
      if (record === null) continue;
      pickedIds.add(record.id);
      picked.push(record.id);
      queue.taken += 1;
      progress = true;
      if (picked.length >= 28) break;
    }
    if (!progress) break;
  }
  if (picked.length === 0) return (Array.isArray(record_ids) ? record_ids : []).slice(0, 10);
  return picked;
}

// 本頁 only ever means the fetched page; inside 「…」 it may quote a title,
// so the swap must skip quoted spans.
export const unpage = value => typeof value === "string"
  ? value.replace(/「[^」]*」|本頁/g, part => part === "本頁" ? "本次查詢" : part)
  : value;

export function applyCouncilPool(sentences, pageRecords, pool, question, { more } = {}) {
  const prefix = councilQaIntentPrefix(question);
  const caseLead = typeof prefix === "string" ? CASE_LIST_LEADS.get(prefix) : undefined;
  const leadOf = typeof prefix === "string" ? (caseLead ?? POOL_LEADS.get(prefix)) : undefined;
  let pooled = null;
  let caseList = false;
  if (leadOf !== undefined && Array.isArray(pool)) {
    if (caseLead !== undefined) {
      pooled = councilCaseListSentence(pool, question);
      caseList = pooled !== null;
      if (pooled === null) pooled = caseLead(pool, question);
    } else {
      pooled = leadOf(pool, question, { more: more === true });
    }
  }
  if (pooled === null || !Array.isArray(sentences)) return { sentences, extras: [] };
  const lead = { ...pooled, text: unpage(pooled.text) };
  if (typeof pooled.source_text === "string") lead.source_text = unpage(pooled.source_text);
  lead.record_ids = caseList
    ? (Array.isArray(pooled.record_ids) ? pooled.record_ids : [])
    : caseLead !== undefined
      ? (Array.isArray(pooled.record_ids) ? pooled.record_ids.slice(0, 10) : [])
      : limitCitations(pooled.record_ids, pool, lead.text);
  const pooledExamples = prefix === COUNCILOR_RANK_PREFIX ? councilorRankExamplesSentence(pool, question) : null;
  const examples = pooledExamples === null ? null : { ...pooledExamples, text: unpage(pooledExamples.text) };
  if (examples !== null && typeof pooledExamples.source_text === "string") examples.source_text = unpage(pooledExamples.source_text);
  const days = pool.map(recordDay).filter(day => day !== "").sort();
  const range = days.length === 0 ? "" : `（${days[0]} 至 ${days[days.length - 1]}）`;
  const scope = { text: `以上統計本次查詢 ${pool.length} 筆紀錄${range}${more ? "，更早的紀錄未計入。" : "。"}`, record_ids: [] };
  const pageLead = leadOf(Array.isArray(pageRecords) ? pageRecords : [], question);
  const pageExamples = councilorRankExamplesSentence(Array.isArray(pageRecords) ? pageRecords : [], question);
  const sessionLead = isCatalogSessionLead(lead.text);
  let insertAt = -1;
  const kept = [];
  for (const sentence of sentences) {
    const text = typeof sentence?.text === "string" ? sentence.text : "";
    if (pageLead !== null && text === pageLead.text) {
      if (insertAt === -1) insertAt = kept.length;
      continue;
    }
    if (pageExamples !== null && text === pageExamples.text) continue;
    if (typeof prefix === "string" && text.startsWith(prefix)) continue;
    if (sessionLead && text.startsWith(CATALOG_EVERY_DATE_PREFIX)) continue;
    kept.push(sentence);
  }
  const added = [lead, ...(examples === null ? [] : [examples]), scope];
  const next = [...kept.slice(0, insertAt === -1 ? 0 : insertAt), ...added, ...kept.slice(insertAt === -1 ? 0 : insertAt)];
  const pageIds = new Set((Array.isArray(pageRecords) ? pageRecords : []).map(record => record?.id));
  const wanted = new Set();
  for (const sentence of added) {
    for (const id of Array.isArray(sentence.record_ids) ? sentence.record_ids : []) {
      if (!pageIds.has(id)) wanted.add(id);
    }
  }
  const extras = [];
  const seen = new Set();
  for (const record of pool) {
    if (record === null || typeof record !== "object" || !wanted.has(record.id) || seen.has(record.id)) continue;
    seen.add(record.id);
    extras.push(record);
  }
  return { sentences: next, extras };
}
