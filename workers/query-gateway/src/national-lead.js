// Mirrors CHAT_INTENT_LEAD_PREFIXES in apps/web/lib/national-chat.js, in the same order.
export const INTENT_LEAD_PREFIXES = Object.freeze([
  "承諾後同一議員再追問：",
  "依本頁質詢問答，同一議員在不同日期重複問的警政詞：",
  "決議送市府研究辦理的議案",
  "答復只表示研議或評估、未提數字或時程",
  "答復中含改善或加強承諾",
  "答復中含會後追蹤承諾",
  "最近一次質詢日的",
  "依本頁六都紀錄，各市標題較常出現的警政詞：",
  "依本頁質詢問答排序，議員較常問警察局的警政詞：",
  "各屆警察局答復比較（依屆別由舊到新）：",
  "警察局答復時間軸",
  "答復摘錄中提到的數字與時程",
  "依本頁質詢問答，提問議員與質詢日期：",
  "警政詞筆數前後比較：",
  "臺北市書面質詢的官方答復連結：",
  "本頁議會目錄紀錄沒有答復內容：",
  "依本頁議會目錄紀錄的日期，",
]);

export function leadIntentSentence(sentences) {
  if (!Array.isArray(sentences) || sentences.length < 2) return sentences;
  const first = sentences[0]?.text;
  if (typeof first !== "string" || (!first.startsWith("共找到 ") && !first.startsWith("本頁列出 "))) return sentences;
  const second = sentences[1]?.text;
  if (typeof second === "string" && INTENT_LEAD_PREFIXES.some(prefix => second.startsWith(prefix))) {
    return [sentences[1], sentences[0], ...sentences.slice(2)];
  }
  return sentences;
}

// Lead with an actual record; totals and query adjustments are supporting context.
export function leadTemplateAnswer(sentences, records) {
  const record = records.find(row => Number.isSafeInteger(row?.id) && typeof row.title === "string" && row.title.trim())
    ?? records.find(row => Number.isSafeInteger(row?.id));
  if (!record) return sentences;
  const title = Array.from((typeof record.title === "string" ? record.title.trim() || "標題未提供" : "標題未提供").replace(/[「」\r\n。！？]/g, " ").replace(/\s+/g, " "));
  const excerpt = title.length > 39 ? title.slice(0, 39).join("") + "…" : title.join("");
  const label = record.kind === "council_qa" ? "質詢紀錄" : record.kind === "bill" ? "議案" : "相關紀錄";
  const proposer = typeof record.proposer === "string" ? record.proposer.trim() : "";
  const date = typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date) ? record.event_date.slice(0, 10) : "";
  const qaLead = record.kind === "council_qa" && proposer && Array.from(proposer).length <= 25 && !/[。！？\r\n]/.test(proposer)
    ? `質詢紀錄包括${proposer}${date ? `於 ${date}` : ""}的質詢。` : "";
  const lead = { text: qaLead || (title.join("") === "標題未提供" ? `這筆${label}未標示標題。` : `${label}包括「${excerpt}」。`), record_ids: [record.id] };
  sentences = sentences.map(sentence => sentence.text?.startsWith("質詢問答（")
    ? { ...sentence, text: sentence.text.replace(/「([^」]*)」/g, (quote, text) => {
        const chars = Array.from(text);
        return chars.length > 40 ? `「${chars.slice(0, 39).join("")}…」` : quote;
      }) }
    : sentence);
  const content = sentences.findIndex(sentence => sentence.record_ids?.length > 0
    && !/^(共找到 |本頁列出 |在 .*期間查不到|在 .*之後查不到|在 .*之前查不到|查詢條件：)/.test(sentence.text));
  if (content < 0) return [lead, ...sentences];
  return [lead, sentences[content], ...sentences.slice(0, content), ...sentences.slice(content + 1)];
}
