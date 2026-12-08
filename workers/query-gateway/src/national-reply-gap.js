export const REPLY_GAP_PREFIX = "本頁議會目錄紀錄沒有答復內容：";
export const REPLY_GAP_NOTE = "本站只收這些紀錄的日期、議員與標題，未收錄其答復內容，查不到是否已答復；請以各紀錄官方連結查證原文。";
export const REPLY_GAP_KINDS = Object.freeze(["council_transcript", "council_written_interpellation"]);

export function asksAboutReply(question) {
  if (typeof question !== "string") return false;
  return /答復|答覆|回覆|回復|回應|怎麼答|如何答/.test(question.replace(/\s+/g, ""));
}

export function councilCatalogReplyGapSentence(records, question) {
  if (!asksAboutReply(question) || !Array.isArray(records)) return null;
  const seen = new Set();
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || Array.isArray(record)) continue;
    if (!Number.isSafeInteger(record.id) || !REPLY_GAP_KINDS.includes(record.kind) || seen.has(record.id)) continue;
    seen.add(record.id);
    eligible.push(record);
  }
  if (eligible.length === 0) return null;
  const groups = new Map();
  for (const record of eligible) {
    const name = typeof record.jurisdiction === "string" && record.jurisdiction.trim() ? record.jurisdiction.trim() : "未標示轄區";
    const group = groups.get(name) ?? { name, count: 0 };
    group.count++;
    groups.set(name, group);
  }
  const ordered = [...groups.values()].sort((a, b) => b.count - a.count);
  return {
    text: REPLY_GAP_PREFIX + ordered.map(group => `${group.name} ${group.count} 筆`).join("、") + `，共 ${eligible.length} 筆。` + REPLY_GAP_NOTE,
    record_ids: eligible.map(record => record.id),
  };
}
