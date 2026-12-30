const parties = ["中國國民黨", "國民黨", "民主進步黨", "民進黨", "台灣民眾黨", "臺灣民眾黨", "民眾黨", "時代力量", "台灣基進", "臺灣基進", "親民黨", "新黨", "綠黨", "社民黨", "無黨團結聯盟", "無黨籍", "藍營", "綠營", "白營", "執政黨", "在野黨"];
const spaced = word => [...word].join("\\s*");
const party = `(?:${parties.map(spaced).join("|")})`;
const gender = `(?:${["女性", "男性", "女", "男"].map(spaced).join("|")})`;
const partyTrait = `${party}(?:\\s*籍)?(?:\\s*${gender})?(?:\\s*[、和與跟及]\\s*${party}(?:\\s*籍)?(?:\\s*${gender})?)*`;
const otherTrait = `(?:${gender}|第\\s*[0-9０-９零〇一二兩三四五六七八九十百]+\\s*選\\s*區(?:\\s*選\\s*出)?|${["新科", "新任", "資深", "連任"].map(spaced).join("|")}|(?:${["平地原住民", "山地原住民", "原住民"].map(spaced).join("|")})(?:\\s*籍)?)`;
const phrase = new RegExp(`(?:${partyTrait}\\s*(?:的\\s*)?(?:[市縣]\\s*)?(?:議\\s*會\\s*黨\\s*團|黨\\s*團|議\\s*員)|${otherTrait}\\s*(?:的\\s*)?(?:[市縣]\\s*)?議\\s*員)`, "g");
const partyWord = new RegExp(`^(?:${parties.join("|")})籍?$`);

export function councilorTraits(question) {
  if (typeof question !== "string") return [];
  return [...new Set([...question.matchAll(phrase)].map(match => match[0].replace(/\s/g, "")))].slice(0, 3);
}

export function stripCouncilorTraits(text) {
  if (typeof text !== "string") return text;
  return text.replace(phrase, "議員").replace(/(^|\s+)\S+(?=\s|$)/g, (match, prefix) => {
    const word = match.slice(prefix.length);
    return partyWord.test(word) ? "" : match;
  }).replace(/^\s+(?=\S)/, (spaces, offset, value) => text.startsWith(spaces) ? spaces : "");
}

export function councilorTraitNote(traits, hasRecords) {
  if (!traits.length) return null;
  const names = traits.join("、");
  return { text: hasRecords
    ? `本站紀錄沒有議員的政黨、性別、選區與資歷，無法只列「${names}」；以下紀錄與統計包含所有議員，不能當成「${names}」的結果。要查特定議員請直接寫姓名。`
    : `本站紀錄沒有議員的政黨、性別、選區與資歷，無法依「${names}」篩選；要查特定議員請直接寫姓名。`, record_ids: [] };
}
