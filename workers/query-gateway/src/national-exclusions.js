import { COUNCIL_TOPIC_TERMS, councilTopicTerms, councilTopicLabels } from "./national-topic-terms.js";
import { councilorNameCandidate, COMMON_SURNAMES, RARE_SURNAMES, COMPOUND_SURNAMES } from "./national-ask.js";

export function askedExclusions(question) {
  if (typeof question !== "string") return null;
  // Match the entire list first, then reject unknown members rather than partially excluding it.
  const patterns = [
    /(?:除了|除)([^，,。！？；;（）()\[\]]+?)(?:以外|之外|外)/u,
    /除了([^，,。！？；;（）()\[\]]+?)(?=[，,]|還|其他|其餘|另外|別的)/u,
    /撇除([^，,。！？；;（）()\[\]]+)/u,
    /(?:^|(?<=[，,。！？；;（(\[請但並]))(?:不包含|不包括|不含|排除|扣除|不要列)([^，,。！？；;（）()\[\]]+?)(?:的?(?:問題|議題|質詢|紀錄|部分))?(?=$|[，,。！？；;）)\]])/u,
    /(?:^|(?<=[，,。！？；;]))([^，,。！？；;（）()\[\]]+?)(?:的先不要列|的不要列|不要算進去)(?=$|[，,。！？；;）)\]])/u,
  ];
  let match;
  for (const pattern of patterns) { match = pattern.exec(question); if (match) break; }
  if (!match) return null;
  const members = match[1].split(/\s*(?:以及|還有|和|與|跟|及|或|、)\s*/u);
  if (!members.length || members.length > 5 || members.some(item => !item.trim())) return null;
  const hasTitle = members.some(item => item.trim().endsWith("議員"));
  const topics = [], councilors = [];
  for (const item of members) {
    const member = item.trim();
    const term = COUNCIL_TOPIC_TERMS.find(t => member === t || new RegExp(`^${t}(?:取締|執法|防制|防治|查緝|宣導|稽查|不足|安全)?(?:的)?(?:問題|議題|案件|質詢)?$`, "u").test(member));
    if (term) { for (const label of councilTopicLabels(term)) if (!topics.includes(label)) topics.push(label); continue; }
    const titled = member.endsWith("議員");
    const name = titled ? member.slice(0, -2) : member;
    const validLength = [...name].length >= 2 && [...name].length <= (COMPOUND_SURNAMES.some(s => name.startsWith(s)) ? 4 : 3);
    if ((!titled && !hasTitle) || !validLength || !councilorNameCandidate(name, COMMON_SURNAMES + RARE_SURNAMES)) return null;
    if (!councilors.includes(name)) councilors.push(name);
  }
  let before = question.slice(0, match.index), after = question.slice(match.index + match[0].length);
  if (/^\s*[，,]?\s*(?:也|還要|一併)/u.test(after)) return null;
  if (/[(（\[]\s*$/u.test(before) && /^\s*[)）\]]/u.test(after)) {
    before = before.replace(/[(（\[]\s*$/u, ""); after = after.replace(/^\s*[)）\]]/u, "");
  } else if (/^\s*[，,]/u.test(after)) after = after.replace(/^\s*[，,]\s*/u, "");
  else before = before.replace(/[，,]\s*$/u, "");
  const text = (before + after).trim();
  const words = COUNCIL_TOPIC_TERMS.filter(term => councilTopicLabels(term).some(label => topics.includes(label)));
  if (/提案|議案|法案|修法/u.test(text) || councilTopicTerms(text).some(term => councilTopicLabels(term).some(label => topics.includes(label))) || councilors.some(name => text.includes(name))) return null;
  return { text, topics, words, councilors };
}

export function withExclusions(text, exclusions) {
  if (!exclusions) return text;
  const items = [...exclusions.topics, ...exclusions.councilors.map(name => `${name}議員`)];
  if (!items.length) return text;
  const result = `${text}（不含${items.join("、")}）`;
  return result.length <= 200 ? result : text;
}
