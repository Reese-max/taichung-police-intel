import { councilTopicTerms } from "./national-topic-terms.js";
import { councilSynonyms } from "./national-synonyms.js";

export function askedTopicSplit(records, question) {
  const topics = typeof question === "string" ? councilTopicTerms(question.replace(/\s+/g, "")) : [];
  const kept = [], excluded = [];
  if (!Array.isArray(records)) return { topics, kept, excluded };
  const words = topics.flatMap(topic => [topic, ...councilSynonyms(topic),
    ...(topic === "交通" ? ["違停", "違規停車", "酒駕", "酒測", "測速", "拖吊", "闖紅燈", "行人", "科技執法", "車禍", "飆車"] : [])]);
  const marker = "議員問警察局：";
  for (const record of records) {
    const index = typeof record?.title === "string" ? record.title.indexOf(marker) : -1;
    if (topics.length > 0 && record !== null && typeof record === "object"
      && record.kind === "council_qa" && index !== -1
      && !words.some(word => record.title.slice(index + marker.length).includes(word))) excluded.push(record);
    else kept.push(record);
  }
  return { topics, kept, excluded };
}

export function askedTopicNote(topics, count) {
  return count === 0 ? "" : `另有 ${count} 筆的質詢摘錄沒有提到「${topics.join("、")}」，只在警察局答復提到，未計入。`;
}
