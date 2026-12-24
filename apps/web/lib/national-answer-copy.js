import { answerCitations } from "./national-search.js";

export function answerCopyText(question, answer, records) {
  if (!answer || typeof answer !== "object" || !Array.isArray(answer.sentences) || answer.sentences.length === 0) return "";
  const list = Array.isArray(records) ? records : [];
  const lines = [];
  if (typeof question === "string" && question.trim()) lines.push(`問題：${question.trim()}`);
  lines.push(typeof answer.as_of === "string" && answer.as_of ? `一句話答案（資料截至 ${answer.as_of}）：` : "一句話答案：");
  const cited = [];
  const seen = new Set();
  answer.sentences.forEach((sentence, index) => {
    lines.push(`${index + 1}. ${sentence?.text ?? ""}`);
    const citations = answerCitations(sentence?.record_ids, list);
    if (citations.length === 0) return;
    lines.push(`   依據：${citations.map(citation => citation.dateLabel === null ? `#${citation.id}` : `#${citation.id}（${citation.dateLabel}）`).join("、")}`);
    for (const citation of citations) {
      if (seen.has(citation.id)) continue;
      seen.add(citation.id);
      cited.push(citation.id);
    }
  });
  const sources = cited.filter(id => list.some(row => row && row.id === id)).slice(0, 20);
  if (sources.length > 0) {
    lines.push("", "出處：");
    for (const id of sources) {
      const record = list.find(row => row && row.id === id);
      const title = record.title || "標題未提供";
      const date = typeof record.event_date === "string" && record.event_date.trim() ? record.event_date.trim() : "官方未提供日期";
      const link = typeof record.official_url === "string" && record.official_url !== "" ? record.official_url : "官方連結無法驗證";
      lines.push(`#${id} ${title}（${date}） ${link}`);
    }
  }
  lines.push("資料來源：警察工作知識查詢；請以官方原文為準。");
  return lines.join("\n");
}

export function withOfficialLinks(text, links) {
  if (typeof text !== "string" || text === "") return "";
  if (!Array.isArray(links)) return text;
  const seen = new Set();
  const kept = [];
  for (const link of links) {
    if (!link || typeof link !== "object" || Array.isArray(link)) continue;
    const proto = Object.getPrototypeOf(link);
    if (proto !== Object.prototype && proto !== null) continue;
    if (typeof link.label !== "string" || link.label.trim() === "") continue;
    if (typeof link.url !== "string" || !link.url.startsWith("https://")) continue;
    if (seen.has(link.url)) continue;
    seen.add(link.url);
    kept.push(link);
    if (kept.length >= 10) break;
  }
  if (kept.length === 0) return text;
  const block = ["", "查官方網站：", ...kept.map(l => `${l.label.trim()} ${l.url}`)];
  const lines = text.split("\n");
  if (lines[lines.length - 1] === "資料來源：警察工作知識查詢；請以官方原文為準。") {
    lines.splice(lines.length - 1, 0, ...block);
  } else {
    lines.push(...block);
  }
  return lines.join("\n");
}
