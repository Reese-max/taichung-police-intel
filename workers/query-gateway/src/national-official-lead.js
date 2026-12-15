export const OFFICIAL_LEAD_LABELS = Object.freeze({
  police_law_order: "警政署法規命令",
  police_law_draft: "警政署法規草案預告",
  stats_bulletin: "警政統計通報",
  police_press_release: "警政署新聞稿",
  fraud_statistic: "打詐執行成效",
});

export function officialLatestLeadSentence(records) {
  if (!Array.isArray(records)) return null;
  const seen = new Set();
  const eligible = records.filter(record => {
    if (record === null || typeof record !== "object") return false;
    if (!Number.isSafeInteger(record.id) || seen.has(record.id)) return false;
    if (!Object.hasOwn(OFFICIAL_LEAD_LABELS, record.kind)) return false;
    if (typeof record.title !== "string" || !record.title.trim()) return false;
    if (typeof record.event_date !== "string" || !/^\d{4}-\d{2}-\d{2}/.test(record.event_date)) return false;
    seen.add(record.id);
    return true;
  });
  if (!eligible.length) return null;
  const shown = [...eligible]
    .sort((a, b) => b.event_date.slice(0, 10).localeCompare(a.event_date.slice(0, 10)))
    .slice(0, 3);
  const items = shown.map(record => {
    const chars = Array.from(record.title.trim());
    const title = chars.length > 40 ? chars.slice(0, 39).join("") + "…" : chars.join("");
    return `${record.event_date.slice(0, 10)}（${OFFICIAL_LEAD_LABELS[record.kind]}）${title}`;
  });
  return { text: `本頁日期最新的官方紀錄：${items.join("；")}。`, record_ids: shown.map(record => record.id) };
}

export function applyOfficialLatestLead(sentences, records) {
  if (!Array.isArray(sentences)) return sentences;
  const first = sentences[0]?.text;
  if (typeof first !== "string" || !first.startsWith("相關紀錄包括")) return sentences;
  const lead = officialLatestLeadSentence(records) ?? datasetLatestLeadSentence(records);
  if (lead === null) return sentences;
  return [lead, ...sentences.slice(1)];
}

export function datasetLatestLeadSentence(records) {
  if (!Array.isArray(records)) return null;
  const seen = new Set();
  const eligible = records.filter(record => {
    if (record === null || typeof record !== "object") return false;
    if (!Number.isSafeInteger(record.id) || seen.has(record.id)) return false;
    if (record.kind !== "dataset") return false;
    if (typeof record.title !== "string" || !record.title.trim()) return false;
    seen.add(record.id);
    return true;
  });
  if (!eligible.length) return null;
  const dateOf = record =>
    typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
      ? record.event_date.slice(0, 10)
      : null;
  const shown = [
    ...eligible.filter(record => dateOf(record) !== null)
      .sort((a, b) => dateOf(b).localeCompare(dateOf(a))),
    ...eligible.filter(record => dateOf(record) === null),
  ].slice(0, 3);
  const items = shown.map(record => {
    const date = dateOf(record);
    const chars = Array.from(record.title.trim().replace(/[「」]/g, ""));
    const title = chars.length > 40 ? chars.slice(0, 39).join("") + "…" : chars.join("");
    const authority = typeof record.authority === "string" ? record.authority.trim() : "";
    const freq = typeof record.case_number === "string" ? record.case_number.trim() : "";
    const paren = authority && freq ? `（${authority}，更新頻率 ${freq}）`
      : authority ? `（${authority}）`
      : freq ? `（更新頻率 ${freq}）`
      : "";
    return `${date || "日期未標示"}「${title}」${paren}`;
  });
  return {
    text: `本頁有 ${eligible.length} 筆開放資料集，依詮釋資料更新時間由新到舊列前 ${shown.length} 筆：${items.join("；")}。`,
    record_ids: shown.map(record => record.id),
  };
}
