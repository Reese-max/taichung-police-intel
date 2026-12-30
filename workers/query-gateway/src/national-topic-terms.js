import { POLICE_SUBTOPIC_TERMS } from "./national-answer.js";

// 「警察局」是答方主詞而非質詢主題；泛稱警政用詞一律不當主題詞，免得把「警察局監視器」讀成兩個主題。
const GENERIC_TERMS = new Set(["警察", "警政", "警局", "警員", "員警", "警用", "治安", "刑案", "犯罪"]);
const EXTRA_TERMS = ["打詐", "酒測", "監視系統", "監錄系統", "警察人力", "員額", "缺額", "警察宿舍", "職務宿舍", "宿舍", "廳舍", "違停", "違規停車", "車禍", "交通", "科技執法", "檢舉", "行人", "失竊", "槍擊", "跟騷", "跟蹤騷擾", "幫派", "鬥毆", "密錄器", "無人機", "少年", "校園", "巡邏", "噪音", "改裝車", "超勤", "加班"];

export const COUNCIL_TOPIC_TERMS = Object.freeze([
  ...new Set([...POLICE_SUBTOPIC_TERMS.filter(term => !GENERIC_TERMS.has(term)), ...EXTRA_TERMS]),
]);

// 由左至右掃，命中處取最長的主題詞再從詞尾繼續；「交通事故」只算交通事故，不再另記交通。
export function councilTopicTerms(text) {
  if (typeof text !== "string") return [];
  const found = [];
  for (let i = 0; i < text.length;) {
    let longest = null;
    for (const term of COUNCIL_TOPIC_TERMS) {
      if (term.length > (longest?.length ?? 0) && text.startsWith(term, i)) longest = term;
    }
    if (longest === null) i += 1;
    else {
      if (!found.includes(longest)) found.push(longest);
      i += longest.length;
    }
  }
  return found;
}

export function mainCouncilTopic(text) {
  let best = null;
  for (const term of councilTopicTerms(text)) if (best === null || term.length > best.length) best = term;
  return best;
}
