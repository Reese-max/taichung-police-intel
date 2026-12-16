// Catalog-only councils (kind "council_transcript", e.g. the Kaohsiung catalog)
// get a councilor-scoped lead when the question names a listed councilor:
// how many catalog records list them, on which dates, and the latest meeting
// label — never record titles, per the Kaohsiung catalog rule.
export function catalogCouncilorLeadSentence(records, question) {
  if (typeof question !== "string" || !Array.isArray(records)) return null;
  const compact = question.replace(/\s+/g, "");
  if (compact.includes("議案")) return null;
  if (records.some(record => record !== null && typeof record === "object"
    && (record.kind === "council_qa" || record.kind === "council_written_interpellation"))) return null;
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object" || !Number.isSafeInteger(record.id)
      || record.kind !== "council_transcript"
      || typeof record.proposer !== "string") continue;
    const names = [...new Set(record.proposer.split(/[、，,；;\s]+/)
      .map(name => name.replace(/議員$/, ""))
      .filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))];
    if (names.length === 0) continue;
    eligible.push({ id: record.id, event_date: record.event_date, case_number: record.case_number, names });
  }
  const councilor = eligible.flatMap(record => record.names).find(name => compact.includes(name));
  if (councilor === undefined) return null;
  const seen = new Set();
  const pool = eligible.filter(record => {
    if (seen.has(record.id) || !record.names.includes(councilor)) return false;
    seen.add(record.id);
    return true;
  });
  const day = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : null;
  const days = [...new Set(pool.map(record => day(record)).filter(value => value !== null))].sort();
  const note = "；本站只收目錄資料，質詢與答復內容請開官方原文查閱。";
  if (days.length === 0) {
    return { text: `${councilor}議員在本頁 ${pool.length} 筆議會目錄紀錄列名，紀錄都沒有標示日期${note}`, record_ids: pool.map(record => record.id) };
  }
  const earliest = days[0];
  const latest = days.at(-1);
  const range = earliest === latest ? `（${latest}）` : `（${earliest} 至 ${latest}）`;
  const labels = [...new Set(pool.filter(record => day(record) === latest)
    .map(record => typeof record.case_number === "string" ? record.case_number.trim() : "")
    .filter(label => label !== ""))];
  const labelText = labels.length <= 2 ? labels.join("、") : `${labels.slice(0, 2).join("、")}等 ${labels.length} 種場次`;
  const text = `${councilor}議員在本頁 ${pool.length} 筆議會目錄紀錄列名，共 ${days.length} 個質詢日${range}，最近一次是 ${latest}${labelText ? `，場次：${labelText}` : ""}${note}`;
  const record_ids = [
    ...pool.filter(record => day(record) === latest).map(record => record.id),
    ...pool.filter(record => day(record) !== latest).map(record => record.id),
  ];
  return { text, record_ids };
}

export function applyCatalogCouncilorLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = catalogCouncilorLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("相關紀錄") || first.startsWith("本頁有 ") || first.startsWith("最近一次是 "))) {
    return [lead, ...sentences.slice(1)];
  }
  return sentences;
}
