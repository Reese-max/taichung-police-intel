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

// 同一個主題的不同說法併成一個標籤；未列在表內的詞就是自己的標籤。
const COUNCIL_TOPIC_LABEL_OF = Object.freeze({
  "詐欺": "詐騙", "反詐": "詐騙", "打詐": "詐騙",
  "酒後駕車": "酒駕", "酒測": "酒駕",
  "錄影監視": "監視器", "監視系統": "監視器", "監錄系統": "監視器",
  "家庭暴力": "家暴",
  "槍砲": "槍枝", "槍擊": "槍枝",
  "車禍": "交通事故",
  "違規停車": "違停",
  "警察人力": "警力", "員額": "警力", "缺額": "警力",
  "警察宿舍": "宿舍", "職務宿舍": "宿舍",
  "失竊": "竊盜",
  "跟蹤騷擾": "跟騷",
  "分駐所": "派出所",
  "少年輔導": "少年",
});

const councilTopicLabel = term => COUNCIL_TOPIC_LABEL_OF[term] ?? term;

export const COUNCIL_TOPIC_LABELS = Object.freeze([
  ...new Set(COUNCIL_TOPIC_TERMS.map(councilTopicLabel)),
]);

// 質詢標題長得像「王明哲議員問警察局：…」，主題只算冒號後面的問題本文；
// 泛稱警政詞不在 COUNCIL_TOPIC_TERMS 內，「警察」「員警」不會變成主題。
export function councilTopicLabels(title) {
  if (typeof title !== "string") return [];
  const question = title.replace(/^[^：]*議員問警察局：/, "");
  return [...new Set(councilTopicTerms(question).map(councilTopicLabel))];
}

// 各主題標籤在本批紀錄的命中數：同義詞先併成標籤再計，一筆對一個標籤只計一次；
// 依筆數由多至少排，同筆數依標籤在 COUNCIL_TOPIC_LABELS 的順序。
export function rankCouncilTopics(records) {
  const list = (Array.isArray(records) ? records : [])
    .map(record => ({ record, labels: councilTopicLabels(record?.title) }));
  return COUNCIL_TOPIC_LABELS
    .map((term, index) => {
      const matches = list.filter(entry => entry.labels.includes(term)).map(entry => entry.record);
      return { term, index, count: matches.length, matches };
    })
    .filter(entry => entry.count > 0)
    .sort((a, b) => b.count - a.count || a.index - b.index);
}
