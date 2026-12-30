import { COUNCIL_TOPIC_TERMS, councilTopicLabels, councilTopicTerms } from "./national-topic-terms.js";

const separator = String.raw`(?:以及|還有|和|與|跟|及|或|、|/|／)`;
const terms = [...COUNCIL_TOPIC_TERMS].sort((a, b) => b.length - a.length)
  .map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
const member = String.raw`(?:${terms})(?!局|部|署|大隊|中隊|隊|警察|分局)(?:取締|執法|防制|防治|查緝|宣導|稽查|不足|缺口|設置|增設|整建|管理|安全)?(?:的?(?:問題|議題|案件))?`;
const list = () => new RegExp(String.raw`${member}(?:\s*${separator}\s*${member})+`, "g");
const members = () => new RegExp(member, "g");

function topicList(question) {
  if (typeof question !== "string" || /同時|兼|併|關聯|關係|除了|以外|排除|不含|不要|排名|排行|排序|次數|前(?:[0-9]+|[一二三四五六七八九十]+)(?:大|名|項|個)|最常|最該|最優先|最多|最少|增加|成長|可能|提案|議案|法案|修法|六都|各縣市|各議會|哪些縣市|全國|立法院/.test(question)) return null;
  const match = list().exec(question);
  if (!match) return null;
  const before = question.slice(0, match.index), after = question.slice(match.index + match[0].length);
  if (new RegExp(String.raw`${separator}\s*$`).test(before) || new RegExp(String.raw`^\s*${separator}`).test(after)
    || councilTopicTerms(before + after).length) return null;
  const labels = new Set(), topics = [];
  for (const phrase of match[0].match(members())) {
    const label = councilTopicLabels(phrase)[0];
    if (!labels.has(label)) { labels.add(label); topics.push(phrase); }
  }
  return topics.length >= 2 ? { match, topics } : null;
}

export function namedCouncilTopics(question) {
  return topicList(question)?.topics ?? [];
}

export function replaceTopicLists(text, replacement) {
  const found = topicList(text);
  if (!found) return text;
  const { match } = found;
  return text.slice(0, match.index) + replacement + text.slice(match.index + match[0].length);
}
