import { answerCitations } from "./national-search.js";

export function answerCopyText(question, answer, records) {
  if (!answer || typeof answer !== "object" || !Array.isArray(answer.sentences) || !answer.sentences.length) return "";
  records = Array.isArray(records) ? records : [];
  const lines = [];
  const ids = new Set();
  if (typeof question === "string" && question.trim()) lines.push(`問題：${question.trim()}`);
  lines.push(typeof answer.as_of === "string" && answer.as_of.trim() ? `一句話答案（資料截至 ${answer.as_of}）：` : "一句話答案：");
  answer.sentences.forEach((sentence, index) => {
    lines.push(`${index + 1}. ${sentence.text}`);
    const citations = answerCitations(sentence.record_ids, records);
    if (citations.length) lines.push(`   依據：${citations.map(({ id, dateLabel }) => `#${id}${dateLabel === null ? "" : `（${dateLabel}）`}`).join("、")}`);
    for (const { id } of citations) {
      if (ids.size < 20 && records.some(row => row && row.id === id)) ids.add(id);
    }
  });
  if (ids.size) {
    lines.push("", "出處：");
    for (const id of ids) {
      const row = records.find(record => record && record.id === id);
      const title = typeof row.title === "string" && row.title.trim() ? row.title : "標題未提供";
      const date = typeof row.event_date === "string" && row.event_date.trim() ? row.event_date.trim() : "官方未提供日期";
      const link = typeof row.official_url === "string" && row.official_url.trim() ? row.official_url : "官方連結無法驗證";
      lines.push(`#${id} ${title}（${date}） ${link}`);
    }
  }
  lines.push("資料來源：警察工作知識查詢；請以官方原文為準。");
  return lines.join("\n");
}
