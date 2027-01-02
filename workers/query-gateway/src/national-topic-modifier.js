import { COUNCIL_TOPIC_TERMS } from "./national-topic-terms.js";

// 議員質詢關鍵字常是「主題＋泛稱動作詞」（反詐騙、詐騙防制、酒駕取締）；
// 字面查詢會漏掉同義寫法的紀錄。整個關鍵字正好是「修飾詞＋單一主題」時收斂成主題本身，
// 兩個主題並存（毒品詐騙）或非清單主題（交通執法）則保持原樣。
const TOPICS = [
  "酒後駕車", "違規停車", "家庭暴力", "闖紅燈",
  "詐騙", "詐欺", "毒品", "毒駕", "酒駕", "酒測", "竊盜", "槍枝", "槍砲", "家暴",
  "性侵", "跟騷", "違停", "飆車", "幫派", "鬥毆",
];
const PREFIXES = ["加強", "強化", "防制", "防治", "防範", "預防", "打擊", "取締", "查緝", "查處", "偵辦", "反", "防"];
const SUFFIXES = ["防制", "防治", "防範", "預防", "打擊", "取締", "查緝", "查處", "偵辦", "犯罪", "案件", "案", "問題", "議題", "情形", "情況", "勤務", "工作", "執法"];
const PLAIN_TOPIC = new RegExp(`^(?:${PREFIXES.join("|")})*(${TOPICS.join("|")})(?:${SUFFIXES.join("|")})*$`);

export function plainCouncilTopic(q) {
  if (typeof q !== "string") return null;
  const compact = q.replace(/\s+/g, "");
  const match = compact.match(PLAIN_TOPIC);
  // 沒有修飾詞可去掉（前後綴至少一個）就不是複合關鍵字。
  if (match === null || match[1] === compact) return null;
  return match[1];
}

const POLICE_BUREAU = /^(?:市政府|縣政府|政府)?(?:警察局長|警察局|市警局|縣警局|警局|警方)(?:對於|針對|對|的)?/;

export function policeBureauTopic(q) {
  if (typeof q !== "string") return null;
  const compact = q.replace(/\s+/g, "");
  const match = POLICE_BUREAU.exec(compact);
  if (match === null) return null;
  const rest = compact.slice(match[0].length);
  if (COUNCIL_TOPIC_TERMS.includes(rest)) return rest;
  return plainCouncilTopic(rest);
}
