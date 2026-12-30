import { COMMON_SURNAMES, COMPOUND_SURNAMES, RARE_SURNAMES, councilorNameCandidate, councilorNameFromQuestion } from "./national-ask.js";

function firstList(text) {
  const name = `(?:${COMPOUND_SURNAMES.join("|")})[一-龥]{2}|[${COMMON_SURNAMES + RARE_SURNAMES}][一-龥]{2}`;
  const member = `(?:${name})`;
  const sep = String.raw`\s*(?:以及|還有|和|與|跟|及|或|、|，|,)\s*`;
  const title = "(?:市議員|縣議員|議員)";
  const count = "(?:等)?[一二三四五六七八九十兩0-9]+位(?:市議員|縣議員|議員)";
  const formA = new RegExp(`${member}(?:${title})?(?:${sep}${member}(?:${title})?)*${sep}${member}(?:${title}|${count})`);
  const formB = new RegExp(String.raw`議員${member}(?:${sep}${member})+(?=$|[\s\p{P}0-9]|問|質詢|曾|在|對|針對|過去|最近|分別|各|關心|的|這|上|從|於)`, "u");
  const match = formA.exec(text) ?? formB.exec(text);
  if (!match) return null;
  return { match, names: [...match[0].matchAll(new RegExp(member, "g"))].map(item => item[0]) };
}

export function namedCouncilors(question) {
  if (typeof question !== "string" || /除了|其他(?:的)?議員|哪些議員|哪[位個]議員|哪幾[位個]議員|共同|聯合|連署|附議|排名|名次|提案|議案|法案|修法/.test(question)) return [];
  const list = firstList(question);
  if (!list || list.names.some(name => !councilorNameCandidate(name, COMMON_SURNAMES + RARE_SURNAMES))) return [];
  const names = [...new Set(list.names)];
  const rest = question.slice(0, list.match.index) + question.slice(list.match.index + list.match[0].length);
  return names.length >= 2 && !councilorNameFromQuestion(rest) ? names : [];
}

export function replaceCouncilorLists(text, replacement) {
  if (!namedCouncilors(text).length) return text;
  const { match } = firstList(text);
  return text.slice(0, match.index) + replacement + text.slice(match.index + match[0].length);
}
