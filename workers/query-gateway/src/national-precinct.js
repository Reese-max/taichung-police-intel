const NUMBERED = ["第一", "第二", "第三", "第四", "第五", "第六"];
const TAIPEI = ["大同", "萬華", "中山", "大安", "中正第一", "中正第二", "松山", "信義", "士林", "北投", "文山第一", "文山第二", "南港", "內湖"];
const NEW_TAIPEI = ["板橋", "三重", "中和", "永和", "新莊", "新店", "土城", "海山", "蘆洲", "三峽", "樹林", "淡水", "汐止", "金山", "林口", "瑞芳"];
const TAOYUAN = ["桃園", "中壢", "平鎮", "八德", "楊梅", "大園", "蘆竹", "龜山", "龍潭", "大溪"];
const TAICHUNG = ["豐原", "霧峰", "烏日", "清水", "大甲", "太平", "東勢", "和平", "大雅"];
const TAINAN = ["新營", "白河", "麻豆", "佳里", "學甲", "善化", "新化", "歸仁", "永康", "玉井"];
const KAOHSIUNG = ["新興", "苓雅", "前鎮", "三民第一", "三民第二", "鼓山", "左營", "楠梓", "小港", "鹽埕", "鳳山", "仁武", "岡山", "林園", "旗山", "六龜", "湖內"];

// 議員口語與答復單位署名用的簡稱；「保大」（確保大家）與「交大」（大學）會誤判，不收。
export const POLICE_UNIT_SPELLINGS = Object.freeze({
  交通警察大隊: Object.freeze(["交通警察大隊", "交通大隊", "交警大隊"]),
  刑事警察大隊: Object.freeze(["刑事警察大隊", "刑警大隊", "刑事大隊", "刑大"]),
  保安警察大隊: Object.freeze(["保安警察大隊", "保安大隊"]),
  婦幼警察隊: Object.freeze(["婦幼警察隊", "婦幼隊"]),
  少年警察隊: Object.freeze(["少年警察隊", "少年隊"]),
  捷運警察隊: Object.freeze(["捷運警察隊", "捷運隊", "捷警隊"]),
});

export const PRECINCT_NAMES = Object.freeze([
  ...new Set(
    [...NUMBERED, ...TAIPEI, ...NEW_TAIPEI, ...TAOYUAN, ...TAICHUNG, ...TAINAN, ...KAOHSIUNG]
      .map(name => `${name}分局`),
  ),
  ...Object.keys(POLICE_UNIT_SPELLINGS),
]);

const CJK_DIGIT = { 一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6" };

// Records write the same precinct as 大甲分局, 大甲警分局, 第3分局 or 中正一分局.
// 「三分局」 is never produced: a bare 第N has no place name to stand on.
export function precinctSpellings(name) {
  if (!PRECINCT_NAMES.includes(name)) return [];
  if (Object.hasOwn(POLICE_UNIT_SPELLINGS, name)) return POLICE_UNIT_SPELLINGS[name];
  const base = name.slice(0, -2);
  const spellings = [name, `${base}警分局`];
  const numbered = /第([一二三四五六])/.exec(base);
  if (numbered !== null) {
    const digit = base.replace(`第${numbered[1]}`, `第${CJK_DIGIT[numbered[1]]}`);
    spellings.push(`${digit}分局`, `${digit}警分局`);
    if (numbered.index > 0) {
      const dropped = base.replace(`第${numbered[1]}`, numbered[1]);
      spellings.push(`${dropped}分局`, `${dropped}警分局`);
    }
  }
  return spellings;
}

// Longest spellings first, so 中正第一分局 is never also read as 第一分局.
const SPELLING_TABLE = Object.freeze(
  PRECINCT_NAMES
    .flatMap(name => precinctSpellings(name).map(spelling => [spelling, name]))
    .sort((a, b) => b[0].length - a[0].length),
);

// Generic wording such as 「哪些分局」「各分局」「13個分局」 names no precinct and returns [].
export function precinctsFromQuestion(question) {
  if (typeof question !== "string") return [];
  const text = question.replace(/\s+/g, "")
    .replace(/[０-９]/g, char => String(char.charCodeAt(0) - 0xFF10));
  const found = [];
  let index = 0;
  while (index < text.length && found.length < 3) {
    let match = null;
    for (const entry of SPELLING_TABLE) {
      if (text.startsWith(entry[0], index)) { match = entry; break; }
    }
    if (match === null) index += 1;
    else {
      index += match[0].length;
      if (!found.includes(match[1])) found.push(match[1]);
    }
  }
  return found;
}

export function stripPrecincts(q) {
  if (typeof q !== "string") return "";
  let text = q;
  for (const [spelling] of SPELLING_TABLE) text = text.split(spelling).join("");
  return text.replace(/\s+/g, " ").trim();
}

// All spellings of non-分局 units, longest first; 分局 names are never in this list.
const UNIT_SPELLINGS = Object.freeze(
  Object.values(POLICE_UNIT_SPELLINGS).flat().sort((a, b) => b.length - a.length),
);

export function stripPoliceUnits(text) {
  if (typeof text !== "string") return "";
  let stripped = text;
  for (const spelling of UNIT_SPELLINGS) {
    stripped = stripped.replace(new RegExp(`${spelling}(?:大隊長|隊長|長)?`, "g"), "");
  }
  return stripped.replace(/\s+/g, " ").trim();
}

export function precinctNoun(names) {
  return Array.isArray(names) && names.every(name => typeof name === "string" && name.endsWith("分局")) ? "分局" : "單位";
}
