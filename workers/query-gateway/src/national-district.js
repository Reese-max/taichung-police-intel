const districts = names => Object.freeze(names.split(" ").map(name => name + "區"));

export const DISTRICTS_BY_CITY = Object.freeze({
  臺北市: districts("中正 大同 中山 松山 大安 萬華 信義 士林 北投 內湖 南港 文山"),
  新北市: districts("板橋 三重 中和 永和 新莊 新店 樹林 鶯歌 三峽 淡水 汐止 瑞芳 土城 蘆洲 五股 泰山 林口 深坑 石碇 坪林 三芝 石門 八里 平溪 雙溪 貢寮 金山 萬里 烏來"),
  桃園市: districts("桃園 中壢 平鎮 八德 楊梅 蘆竹 大溪 龍潭 龜山 大園 觀音 新屋 復興"),
  臺中市: districts("中 東 南 西 北 西屯 南屯 北屯 豐原 東勢 大甲 清水 沙鹿 梧棲 后里 神岡 潭子 大雅 新社 石岡 外埔 大安 烏日 大肚 龍井 霧峰 太平 大里 和平"),
  臺南市: districts("東 南 北 安南 安平 中西 新營 鹽水 白河 柳營 後壁 東山 麻豆 下營 六甲 官田 大內 佳里 學甲 西港 七股 將軍 北門 新化 善化 新市 安定 山上 玉井 楠西 南化 左鎮 仁德 歸仁 關廟 龍崎 永康"),
  高雄市: districts("鹽埕 鼓山 左營 楠梓 三民 新興 前金 苓雅 前鎮 旗津 小港 鳳山 林園 大寮 大樹 大社 仁武 鳥松 岡山 橋頭 燕巢 田寮 阿蓮 路竹 湖內 茄萣 永安 彌陀 梓官 旗山 美濃 六龜 甲仙 杉林 內門 茂林 桃源 那瑪夏"),
});

const SHORT_FORMS = new Set("西屯 南屯 北屯 豐原 霧峰 沙鹿 梧棲 烏日 潭子 大甲 大雅 后里 神岡 龍井 萬華 士林 北投 內湖 南港 中壢 平鎮 楊梅 蘆竹 龜山 板橋 新莊 淡水 汐止 蘆洲 林口 永康 安南 安平 麻豆 佳里 學甲 善化 歸仁 仁德 新營".split(" "));
const all = [...new Set(Object.values(DISTRICTS_BY_CITY).flat())].sort((a, b) => b.length - a.length);
const districtPattern = new RegExp(all.join("|"), "g");
const cityPattern = city => new RegExp(city.replace("臺", "[臺台]").replace("市", "市?"));

function mentions(text, city, followup = false) {
  if (typeof text !== "string" || typeof city !== "string" || !Object.hasOwn(DISTRICTS_BY_CITY, city)) return [];
  const prefix = new RegExp(cityPattern(city).source + "$");
  const found = [];
  for (const match of text.matchAll(districtPattern)) {
    const [name] = match, start = match.index, end = start + name.length;
    if (text[end] === "域" || !DISTRICTS_BY_CITY[city].includes(name)) continue;
    if (name.length === 2 && !prefix.test(text.slice(0, start))
      && !(followup && start === 0)
      && !(found.at(-1)?.end === start - 1 && /[、和與跟及]/.test(text[start - 1]))) continue;
    found.push({ name, start, end });
  }
  return found;
}

export function districtsFromQuestion(question, city) {
  return [...new Set(mentions(question, city).map(item => item.name))].slice(0, 3);
}

export function stripDistricts(text, names) {
  if (typeof text !== "string" || !Array.isArray(names) || !names.length || names.some(name => typeof name !== "string")) return text;
  const short = names.map(name => name.slice(0, -1));
  return text.replace(districtPattern, name => names.includes(name) ? "" : name)
    .split(/\s+/).filter(word => word && !short.includes(word)).join(" ");
}

export function addDistrictCity(question) {
  if (typeof question !== "string") return question;
  const rest = question.replace(districtPattern, name => name.length > 2 ? "" : name);
  if (/[台臺][北中南東]|新北|桃園|高雄|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|澎湖|金門|連江|立法院|全國|六都|各縣市/.test(rest)) return question;
  for (const { 0: name, index } of question.matchAll(districtPattern)) {
    if (name.length === 2 || question[index + name.length] === "域") continue;
    const cities = Object.keys(DISTRICTS_BY_CITY).filter(city => DISTRICTS_BY_CITY[city].includes(name));
    if (cities.length !== 1 || ["中正區", "中山區", "信義區"].includes(name)) return question;
    return question.slice(0, index) + cities[0] + question.slice(index);
  }
  return question;
}

export function swapDistrict(rest, previous, city) {
  if (typeof rest !== "string" || typeof previous !== "string") return null;
  const matches = mentions(rest, city, true);
  if (!matches.length) return null;
  const names = [...new Set(matches.map(item => item.name))].slice(0, 3);
  const pattern = cityPattern(city);
  if (stripDistricts(rest, names).replace(pattern, "").replace(/[的呢和與跟及\s\p{P}]/gu, "")) return null;
  const replacement = names.join("、");
  const old = mentions(previous, city);
  if (!old.length) return pattern.test(previous) ? previous.replace(pattern, "$&" + replacement) : null;
  for (let i = old.length - 1; i >= 0; i--) {
    const { start, end } = old[i];
    const joined = i > 0 && old[i - 1].end === start - 1 && /[、和與跟及]/.test(previous[start - 1]);
    previous = previous.slice(0, joined ? start - 1 : start) + (i ? "" : replacement) + previous.slice(end);
  }
  return previous;
}

export function districtCondition(name, city) {
  if (typeof city !== "string" || !Object.hasOwn(DISTRICTS_BY_CITY, city) || !DISTRICTS_BY_CITY[city].includes(name)) return null;
  const longer = DISTRICTS_BY_CITY[city].filter(other => other !== name && other.includes(name));
  const short = name.slice(0, -1);
  const values = [], clauses = [];
  for (const field of ["r.title", "r.outcome"]) {
    let text = "COALESCE(" + field + ",'')";
    for (const other of longer) text = "replace(" + text + ", ?, '')";
    clauses.push("instr(" + text + ", ?) > 0");
    values.push(...longer, name);
    if (SHORT_FORMS.has(short)) {
      clauses.push("instr(replace(replace(" + text + ", ?, ''), ?, ''), ?) > 0");
      values.push(...longer, short + "路", short + "街", short);
    }
  }
  return { sql: clauses.join(" OR "), values };
}
