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
