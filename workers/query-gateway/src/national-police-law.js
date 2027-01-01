import { UNCOVERED_LAW_ORDER_NOTE } from "./national-empty-hint.js";

const QUESTION_STRIP = /[\s「」『』《》〈〉“”"'‘’]/g;
// 標題後面接著規、令、律…（「警察法規」）或「施行細則」時，那是另一個詞而不是在問這部法規。
const LAW_BOUNDARY_BAD = /^(?:[規令律制案院庭]|施行細則)/;
const NAMED_LAW_EXCLUDE = /提案|質詢|議案|法案|修法|草案|議員|議會|立法院|立委|新聞|統計|採購|標案|判決|釋字|警察局|分局|局長/;
const NAMED_LAW_ASK = /修正|修改|公布|發布|訂定|施行|廢止|有效|現行|什麼時候|何時|日期|原文|條文|全文|內容|連結|網址|哪裡|規定|是什麼|第[0-9０-９一二三四五六七八九十百千]+條/;
const PUNCT_ONLY = /^[\p{P}\p{S}]+$/u;

function stripQuestion(question) {
  return question.replace(QUESTION_STRIP, "");
}

// 每個出現位置都要看：任一位置的後接文字通過邊界檢查才算問到這個標題。
function titleMentioned(question, title) {
  let index = question.indexOf(title);
  while (index !== -1) {
    if (!LAW_BOUNDARY_BAD.test(question.slice(index + title.length))) return true;
    index = question.indexOf(title, index + 1);
  }
  return false;
}

// 問句點名收錄在內政部警政法規清單裡的法規標題時回傳該標題；取通過邊界檢查的最長標題，
// 所以「社會秩序維護法施行細則」不會落到「社會秩序維護法」。查庫失敗一律回 null。
export async function storedPoliceLawTitle(db, question) {
  if (typeof question !== "string" || db === null || typeof db !== "object" || typeof db.prepare !== "function") return null;
  const stripped = stripQuestion(question);
  if (stripped === "") return null;
  const variants = [...new Set([stripped, stripped.replaceAll("台", "臺")])];
  const candidates = new Map();
  try {
    for (const variant of variants) {
      const rows = await db.prepare("SELECT title FROM records WHERE kind = 'police_law' AND length(title) >= 3 AND instr(?, title) > 0 ORDER BY length(title) DESC LIMIT 5").bind(variant).all();
      if (rows?.success === false) return null;
      for (const row of Array.isArray(rows?.results) ? rows.results : []) {
        if (typeof row?.title === "string" && !candidates.has(row.title)) candidates.set(row.title, variant);
      }
    }
  } catch { return null; }
  for (const title of [...candidates.keys()].sort((a, b) => b.length - a.length)) {
    if (titleMentioned(candidates.get(title), title)) return title;
  }
  return null;
}

// 先拿掉標題再判斷剩下的文字（標題本身可能含「警察局」這類字）：剩下的話是問法案、
// 議會、新聞等其他來源就不算在問這部法規；空白、只剩標點或帶修正／廢止／原文等問法才算。
export function asksAboutNamedLaw(question, title) {
  if (typeof question !== "string" || typeof title !== "string" || title === "") return false;
  const rest = stripQuestion(question).split(title).join("");
  if (NAMED_LAW_EXCLUDE.test(rest)) return false;
  if (rest === "" || PUNCT_ONLY.test(rest)) return true;
  return NAMED_LAW_ASK.test(rest);
}

// 「內政部主管的警政法規有哪些？」「現行警察法規有哪些？」這類整類問法；
// 「法規命令」與「警察法規有哪些」不算，維持原本的 police_law_order 或一般查詢。
export function asksPoliceLawList(question) {
  if (typeof question !== "string") return false;
  if (!question.includes("法規")) return false;
  if (!question.includes("現行") && !question.includes("內政部主管")) return false;
  if (question.includes("法規命令") || NAMED_LAW_EXCLUDE.test(question)) return false;
  return true;
}

export function policeLawLeadSentence(records, filters) {
  if (filters === null || typeof filters !== "object" || filters.kind !== "police_law") return null;
  if (typeof filters.q !== "string" || filters.q.trim() === "" || !Array.isArray(records)) return null;
  const record = records.find(row => row !== null && typeof row === "object" && row.kind === "police_law"
    && row.title === filters.q && Number.isSafeInteger(row.id));
  if (record === undefined) return null;
  const caseNumber = typeof record.case_number === "string" ? record.case_number : "";
  const category = (caseNumber.split("・")[1] ?? "").replace("（已廢止）", "").replace("已廢止", "").trim();
  const date = typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date) ? record.event_date.slice(0, 10) : null;
  const text = `「${record.title}」列在內政部主管法規（警政）清單${category ? `，類別是${category}` : ""}，${date !== null ? `清單所列日期為 ${date}` : "清單未標示日期"}${caseNumber.includes("已廢止") ? "，清單標示為已廢止" : ""}；條文請開啟官方原文連結。`;
  return { text, record_ids: [record.id] };
}

export function policeLawCoverageSentence(filters, records) {
  if (filters === null || typeof filters !== "object" || filters.kind !== "police_law" || !Array.isArray(records)) return null;
  const ids = [];
  for (const row of records) {
    if (row === null || typeof row !== "object" || row.kind !== "police_law" || !Number.isSafeInteger(row.id) || ids.includes(row.id)) continue;
    ids.push(row.id);
    if (ids.length >= 5) break;
  }
  return ids.length ? { text: UNCOVERED_LAW_ORDER_NOTE, record_ids: ids } : null;
}
