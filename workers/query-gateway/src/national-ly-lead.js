const LY_INTERP_CASE_NUMBER = /^第(\d{1,3})屆第(\d{1,2})會期第(\d{1,3})次會議$/;
const LY_BILL_CASE_NUMBER = /^第(\d{1,3})屆第(\d{1,2})會期 (\S+)$/;
const LY_BILL_LEAD_GENERIC = /^本頁有 \d+ 筆議案/;
const LOCAL_BILL_KINDS = new Set(["bill", "bill_gov", "bill_other"]);

export function lyInterpLatestLeadSentence(records) {
  if (!Array.isArray(records)) return null;
  const seen = new Set();
  const eligible = records.filter(record => {
    if (record === null || typeof record !== "object") return false;
    if (!Number.isSafeInteger(record.id) || seen.has(record.id)) return false;
    if (record.kind !== "ly_interp") return false;
    if (typeof record.title !== "string" || !record.title.trim()) return false;
    if (typeof record.case_number !== "string" || !LY_INTERP_CASE_NUMBER.test(record.case_number.trim())) return false;
    seen.add(record.id);
    return true;
  });
  if (!eligible.length) return null;
  const meetingKey = record => LY_INTERP_CASE_NUMBER.exec(record.case_number.trim()).slice(1).map(Number);
  const shown = [...eligible]
    .sort((a, b) => {
      const [aTerm, aPeriod, aMeeting] = meetingKey(a);
      const [bTerm, bPeriod, bMeeting] = meetingKey(b);
      return bTerm - aTerm || bPeriod - aPeriod || bMeeting - aMeeting;
    })
    .slice(0, 3);
  const items = shown.map(record => {
    const chars = Array.from(record.title.trim());
    const title = chars.length > 40 ? chars.slice(0, 39).join("") + "…" : chars.join("");
    return `${record.case_number.trim()}，${title}`;
  });
  return { text: `本頁會次最新的立法院質詢（官方資料未提供日期，依屆、會期、會次排序）：${items.join("；")}。`, record_ids: shown.map(record => record.id) };
}

export function applyLyInterpLatestLead(sentences, records) {
  if (!Array.isArray(sentences)) return sentences;
  const first = sentences[0]?.text;
  if (typeof first !== "string" || !first.startsWith("相關紀錄包括")) return sentences;
  const lead = lyInterpLatestLeadSentence(records);
  if (lead === null) return sentences;
  return [lead, ...sentences.slice(1)];
}

export function lyBillLatestLeadSentence(records) {
  if (!Array.isArray(records)) return null;
  const seen = new Set();
  const eligible = records.filter(record => {
    if (record === null || typeof record !== "object") return false;
    if (!Number.isSafeInteger(record.id) || seen.has(record.id)) return false;
    if (record.kind !== "ly_bill") return false;
    if (typeof record.title !== "string" || !record.title.trim()) return false;
    if (typeof record.case_number !== "string" || !LY_BILL_CASE_NUMBER.test(record.case_number.trim())) return false;
    seen.add(record.id);
    return true;
  });
  if (!eligible.length) return null;
  const sessionKey = record => LY_BILL_CASE_NUMBER.exec(record.case_number.trim()).slice(1).map(Number);
  const shown = [...eligible]
    .sort((a, b) => {
      const [aTerm, aSession] = sessionKey(a);
      const [bTerm, bSession] = sessionKey(b);
      return bTerm - aTerm || bSession - aSession;
    })
    .slice(0, 3);
  const items = shown.map(record => {
    const chars = Array.from(record.title.trim());
    const title = chars.length > 40 ? chars.slice(0, 39).join("") + "…" : chars.join("");
    return `${record.case_number.trim()}，${title}`;
  });
  return { text: `本頁會期最新的立法院議案（官方資料未提供日期，依屆、會期排序）：${items.join("；")}。`, record_ids: shown.map(record => record.id) };
}

export function applyLyBillLatestLead(sentences, records) {
  if (!Array.isArray(sentences)) return sentences;
  const first = sentences[0]?.text;
  if (typeof first !== "string" || !(LY_BILL_LEAD_GENERIC.test(first) || first.startsWith("相關紀錄包括"))) return sentences;
  if (!Array.isArray(records) || records.some(record => LOCAL_BILL_KINDS.has(record?.kind))) return sentences;
  const lead = lyBillLatestLeadSentence(records);
  if (lead === null) return sentences;
  return [lead, ...sentences.slice(1)];
}
