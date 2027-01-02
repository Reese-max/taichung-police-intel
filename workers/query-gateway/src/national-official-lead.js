export const OFFICIAL_LEAD_LABELS = Object.freeze({
  police_law_order: "警政署法規命令",
  police_law_draft: "警政署法規草案預告",
  police_law: "內政部警政類法規",
  stats_bulletin: "警政統計通報",
  police_press_release: "警政署新聞稿",
  fraud_statistic: "打詐執行成效",
  constitutional_judgment: "憲法法庭判決",
  constitutional_interpretation: "大法官解釋",
  cib_case_news: "刑事局破案快訊",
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
  const sorted = [...eligible]
    .sort((a, b) => b.event_date.slice(0, 10).localeCompare(a.event_date.slice(0, 10)));
  const shown = [];
  const shownKeys = new Set();
  for (const record of sorted) {
    if (shown.length === 3) break;
    const key = record.event_date.slice(0, 10) + "|" + record.title.trim();
    if (shownKeys.has(key)) continue;
    shownKeys.add(key);
    shown.push(record);
  }
  const items = shown.map(record => {
    const chars = Array.from(record.title.trim());
    const title = chars.length > 40 ? chars.slice(0, 39).join("") + "…" : chars.join("");
    return `${record.event_date.slice(0, 10)}（${OFFICIAL_LEAD_LABELS[record.kind]}）${title}`;
  });
  return { text: `本頁日期最新的官方紀錄：${items.join("；")}。`, record_ids: shown.map(record => record.id) };
}

export function fraudLatestLeadSentence(records) {
  if (!Array.isArray(records)) return null;
  const seen = new Set();
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    if (!Number.isSafeInteger(record.id)) continue;
    if (record.kind !== "fraud_statistic") continue;
    if (seen.has(record.id)) continue;
    seen.add(record.id);
    if (typeof record.title !== "string") continue;
    const match = record.title.match(/（(\d{2,3})年(\d{1,2})月）/);
    if (!match) continue;
    const month = Number(match[2]);
    if (month < 1 || month > 12) continue;
    eligible.push({ record, year: Number(match[1]), month });
  }
  if (!eligible.length) return null;
  const shown = [...eligible]
    .sort((a, b) => b.year - a.year || b.month - a.month)
    .slice(0, 3);
  const [newest, ...rest] = shown;
  const chars = Array.from(newest.record.title.trim());
  const title = chars.length > 80 ? chars.slice(0, 79).join("") + "…" : chars.join("");
  const text = `本頁最新的打詐執行成效：${title}`
    + (rest.length ? `；較早另列 ${rest.map(entry => `${entry.year}年${entry.month}月`).join("、")}` : "")
    + "。";
  return { text, record_ids: shown.map(entry => entry.record.id) };
}

export function crimeStatisticLeadSentence(records) {
  if (!Array.isArray(records)) return null;
  let best = null;
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    if (!Number.isSafeInteger(record.id)) continue;
    if (record.kind !== "crime_statistic") continue;
    if (typeof record.title !== "string" || !record.title.trim()) continue;
    if (typeof record.event_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(record.event_date)) continue;
    const day = new Date(record.event_date + "T00:00:00Z");
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== record.event_date) continue;
    if (best !== null && record.event_date <= best.event_date) continue;
    best = record;
  }
  if (best === null) return null;
  return { text: best.title.trim() + "。這是警政署每週初步統計，正式數字以年度刑案統計為準。", record_ids: [best.id] };
}

export function missingPersonLeadSentence(records) {
  if (!Array.isArray(records)) return null;
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    if (!Number.isSafeInteger(record.id)) continue;
    if (record.kind !== "missing_person_statistic") continue;
    if (typeof record.title !== "string" || !record.title.trim()) continue;
    if (typeof record.event_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(record.event_date)) continue;
    const day = new Date(record.event_date + "T00:00:00Z");
    if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== record.event_date) continue;
    eligible.push(record);
  }
  if (!eligible.length) return null;
  const newest = eligible.reduce((max, record) => record.event_date > max ? record.event_date : max, eligible[0].event_date);
  const onNewest = eligible.filter(record => record.event_date === newest);
  const jurisdiction = onNewest.some(record => record.jurisdiction === "全國") ? "全國" : onNewest[0].jurisdiction;
  const shown = eligible.filter(record => record.jurisdiction === jurisdiction)
    .sort((a, b) => b.event_date.localeCompare(a.event_date))
    .slice(0, 3);
  return {
    text: shown.map(record => record.title.trim()).join("；") + "。這是警政署公布的年度統計，請以官方原文為準。",
    record_ids: shown.map(record => record.id),
  };
}

export function applyOfficialLatestLead(sentences, records) {
  if (!Array.isArray(sentences)) return sentences;
  const first = sentences[0]?.text;
  if (typeof first !== "string" || !first.startsWith("相關紀錄包括")) return sentences;
  const lead = crimeStatisticLeadSentence(records) ?? missingPersonLeadSentence(records) ?? officialLatestLeadSentence(records) ?? fraudLatestLeadSentence(records);
  if (lead === null) return sentences;
  return [lead, ...sentences.slice(1)];
}
