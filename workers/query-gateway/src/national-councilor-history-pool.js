import { earliestAskedLeadSentence } from "./national-earliest-lead.js";
import { councilorAskedCountLeadSentence } from "./national-councilor-count-lead.js";
import { councilorAskedYesNoLeadSentence, councilorHistoryLeadSentence, councilorHistoryTopicsSentence } from "./national-forecast-lead.js";
import { limitCitations, unpage } from "./national-council-pool.js";

export function councilorHistoryLeads(records, question, more) {
  if (!Array.isArray(records) || typeof question !== "string") return [];
  return [
    { key: "earliest", sentence: earliestAskedLeadSentence(records, question, more === true) },
    { key: "count", sentence: councilorAskedCountLeadSentence(records, question) },
    { key: "yesno", sentence: councilorAskedYesNoLeadSentence(records, question) },
    { key: "history", sentence: councilorHistoryLeadSentence(records, question) },
    { key: "topics", sentence: councilorHistoryTopicsSentence(records, question) },
  ].filter(lead => lead.sentence !== null);
}

export function applyCouncilorHistoryPool(sentences, pageRecords, pool, question, { more, councilor } = {}) {
  const page = councilorHistoryLeads(pageRecords, question, true);
  const pooled = councilorHistoryLeads(pool, question, more === true);
  if (!Array.isArray(sentences) || page.length === 0 || pooled.length === 0) return { sentences, extras: [] };
  const pageTexts = new Set(page.map(lead => lead.sentence.text));
  const leads = pooled.map(({ key, sentence }) => {
    const lead = { ...sentence, text: unpage(sentence.text) };
    if (typeof sentence.source_text === "string") lead.source_text = unpage(sentence.source_text);
    if (key === "topics") lead.record_ids = limitCitations(sentence.record_ids, pool, lead.text);
    return lead;
  });
  let insertAt = -1;
  const kept = [];
  for (const sentence of sentences) {
    const text = typeof sentence?.text === "string" ? sentence.text : "";
    if (pageTexts.has(text)) {
      if (insertAt === -1) insertAt = kept.length;
      continue;
    }
    if (typeof councilor === "string" && councilor.trim() !== ""
      && (text.startsWith("依本頁質詢問答，提問議員與質詢日期：")
        || text.startsWith("依本頁質詢問答排序，議員較常問警察局的警政詞："))) continue;
    kept.push(sentence);
  }
  const days = pool.map(record => typeof record?.event_date === "string" ? record.event_date.slice(0, 10) : "")
    .filter(day => /^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(Date.parse(day + "T00:00:00Z"))
      && new Date(day + "T00:00:00Z").toISOString().slice(0, 10) === day).sort();
  const range = days.length === 0 ? "" : `（${days[0]} 至 ${days[days.length - 1]}）`;
  const scope = { text: `以上統計本次查詢 ${pool.length} 筆紀錄${range}${more === true ? "，更早的紀錄未計入。" : "。"}`, record_ids: [] };
  const added = [...leads, ...(sentences.some(sentence => typeof sentence?.text === "string" && sentence.text.startsWith("以上統計本次查詢")) ? [] : [scope])];
  const at = insertAt === -1 ? 0 : insertAt;
  const next = [...kept.slice(0, at), ...added, ...kept.slice(at)];
  const pageIds = new Set((Array.isArray(pageRecords) ? pageRecords : []).map(record => record?.id));
  const wanted = new Set(leads.flatMap(lead => Array.isArray(lead.record_ids) ? lead.record_ids : []).filter(id => !pageIds.has(id)));
  const seen = new Set();
  const extras = pool.filter(record => {
    if (record === null || typeof record !== "object" || !wanted.has(record.id) || seen.has(record.id)) return false;
    seen.add(record.id);
    return true;
  });
  return { sentences: next, extras };
}
