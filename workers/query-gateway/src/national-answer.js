const DATE_PREFIX = /^\d{4}-\d{2}-\d{2}/;

const isDated = record => typeof record.event_date === "string" && DATE_PREFIX.test(record.event_date);
const jurisdictionOf = record =>
  typeof record.jurisdiction === "string" && record.jurisdiction ? record.jurisdiction : "未標示轄區";

export function buildAskAnswer(records, options = {}) {
  const { total, total_capped, has_more, dropped_range } = options ?? {};
  const list = (Array.isArray(records) ? records : [])
    .filter(record => record !== null && typeof record === "object" && Number.isSafeInteger(record.id));
  if (list.length === 0) {
    return { as_of: null, sentences: [{ text: "查不到符合條件的紀錄。", record_ids: [] }] };
  }

  const range = dropped_range !== null && typeof dropped_range === "object" && !Array.isArray(dropped_range) ? dropped_range : {};
  const day = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  const from = day(range.from), to = day(range.to);
  const prefix = from && to ? `在 ${from} 至 ${to} 期間查不到符合條件的紀錄，以下改列不限日期的結果：`
    : from ? `在 ${from} 之後查不到符合條件的紀錄，以下改列不限日期的結果：`
    : to ? `在 ${to} 之前查不到符合條件的紀錄，以下改列不限日期的結果：` : "";

  const sentences = [];
  sentences.push({
    text: prefix + (Number.isSafeInteger(total)
      ? `共找到 ${total}${total_capped === true ? "+" : ""} 筆符合條件的紀錄，本頁列出 ${list.length} 筆。`
      : has_more === true
        ? `本頁列出 ${list.length} 筆符合條件的紀錄，另有更多結果可載入，總數未計算。`
        : `本頁列出 ${list.length} 筆符合條件的紀錄。`),
    record_ids: list.map(record => record.id),
  });

  const groups = new Map();
  for (const record of list) {
    const name = jurisdictionOf(record);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(record.id);
  }
  const shown = [...groups.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 3);
  const shownNames = new Set(shown.map(([name]) => name));
  sentences.push({
    text: `本頁紀錄的轄區分布：${shown.map(([name, ids]) => `${name} ${ids.length} 筆`).join("、")}${groups.size > 3 ? `等 ${groups.size} 個轄區` : ""}。`,
    record_ids: list.filter(record => shownNames.has(jurisdictionOf(record))).map(record => record.id),
  });

  let latest = null;
  for (const record of list) {
    if (isDated(record) && (!latest || record.event_date.slice(0, 10) > latest.event_date.slice(0, 10))) latest = record;
  }
  if (latest) {
    const trimmed = typeof latest.title === "string" ? latest.title.trim() : "";
    let title = trimmed || "（無標題）";
    if (title.length > 40) title = `${title.slice(0, 40)}…`;
    const jurisdiction = typeof latest.jurisdiction === "string" && latest.jurisdiction ? latest.jurisdiction : "";
    const caseNumber = typeof latest.case_number === "string" && latest.case_number ? `，案號 ${latest.case_number}` : "";
    sentences.push({
      text: `日期最新的一筆是${jurisdiction}「${title}」（${latest.event_date.slice(0, 10)}${caseNumber}）。`,
      record_ids: [latest.id],
    });
    const undated = list.filter(record => !isDated(record));
    if (undated.length > 0) {
      sentences.push({ text: `其中 ${undated.length} 筆沒有標示日期。`, record_ids: undated.map(record => record.id) });
    }
  } else {
    sentences.push({ text: "本頁紀錄都沒有標示日期，請以官方連結確認時間。", record_ids: [] });
  }

  let as_of = null;
  for (const record of list) {
    if (typeof record.fetched_at === "string" && DATE_PREFIX.test(record.fetched_at)) {
      const day = record.fetched_at.slice(0, 10);
      if (as_of === null || day > as_of) as_of = day;
    }
  }
  if (as_of !== null) {
    sentences.push({
      text: `這些紀錄最近一次同步於 ${as_of}（資料截至日期）。`,
      record_ids: list.filter(record => typeof record.fetched_at === "string" && DATE_PREFIX.test(record.fetched_at)
        && record.fetched_at.slice(0, 10) === as_of).map(record => record.id),
    });
  }
  return { as_of, sentences };
}
