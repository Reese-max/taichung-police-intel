const CITY = String.raw`(?:[臺台][北中南]|新北|桃園|高雄)(?:市(?!分局|警分局|縣|區|路|街|港|車站|大學)|(?!市|分局|警分局|縣|區|路|街|港|車站|大學))`;
const TAIL = String.raw`(?:議會|議員|政府警察局|警察局|警局|警方|政府)?`;
const SEP = String.raw`(?:以及|還有|和|與|跟|及|或|、|，|,|/|／|vs)`;
const lists = () => new RegExp(String.raw`${CITY}(?:\s*${TAIL}\s*${SEP}\s*${CITY})+`, "gi");
const cityNames = () => new RegExp(CITY, "g");
const OTHER_CITY = /(?:[臺台](?:北|中|南|東)|新北|桃園|高雄|基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|澎湖|金門|連江)[市縣]?/;

export function namedCouncilCities(question) {
  if (typeof question !== "string" || /六都|各縣市|各議會|哪些縣市|全國/.test(question)) return [];
  const matches = [...question.matchAll(lists())];
  if (OTHER_CITY.test(question.replace(lists(), ""))) return [];
  const cities = [...new Set(matches.flatMap(match => [...match[0].matchAll(cityNames())]
    .map(city => city[0].replace(/^台/, "臺").replace(/市?$/, "市"))))];
  return cities.length >= 2 ? cities : [];
}

export function replaceCityLists(text, replacement) {
  return typeof text === "string" ? text.replace(lists(), () => replacement) : text;
}

export function mergeCityAnswers(results, { question, omitted, by = "city" }) {
  const successful = results.filter(({ data }) => data !== null);
  const first = successful[0].data;
  const filters = Object.fromEntries(Object.entries(first.filters).filter(([key, value]) => (by === "session" ? true : by === "year" ? key !== "from" && key !== "to" : by === "topic" ? key !== "q" : by === "councilor" ? key !== "proposer" : key !== "jurisdiction")
    && (by === "session" || typeof value === "string") && successful.every(({ data }) => data.filters[key] === value)));
  const records = [], ids = new Set();
  for (const { data } of successful) for (const record of data.records) {
    if (!ids.has(record.id)) { ids.add(record.id); records.push(record); }
  }
  const shared = successful.length < 2 ? [] : [...new Set((first.answer?.sentences ?? [])
    .filter(s => !s.record_ids?.length && !/^(?:共找到 |這些紀錄最近一次同步於 )/.test(s.text)).map(s => s.text))]
    .filter(text => !(successful.some(({ data }) => data.records.length === 0) && /查不到|找不到|沒有(?:符合|找到|紀錄)|未找到|無符合/.test(text))
      && successful.every(({ data }) => (data.answer?.sentences ?? []).some(s => !s.record_ids?.length && s.text === text)));
  const sharedSet = new Set(shared);
  const perCity = results.map(({ city, data }) => data === null
    ? [{ text: `${city}：這次查詢失敗，請單獨再問一次。`, record_ids: [] }]
    : (data.answer?.sentences ?? []).filter(s => !/^(?:共找到 |這些紀錄最近一次同步於 )/.test(s.text)
      && (s.record_ids?.length || !sharedSet.has(s.text))).map(s => ({ ...s, text: `${city}：${s.text}`,
        ...(typeof s.source_text === "string" ? { source_text: `${city}：${s.source_text}` } : {}) })));
  const counts = results.map(({ city, data }) => `${city} ${data === null ? "查詢失敗" : Number.isSafeInteger(data.total)
    ? `${data.total}${data.total_capped ? "+" : ""} 筆` : `${data.records.length} 筆以上`}`);
  const cityOverview = `以下依城市分開列出：${counts.join("、")}。各市紀錄分開查詢，說法是否不同，本站不判斷，請比對各筆官方原文。`
    + (omitted.length ? `一次最多列 3 個城市，${omitted.join("、")}請另外查詢。` : "");
  const paged = results.filter(({ data }) => data?.next_cursor != null).map(({ city }) => city);
  const topicOverview = `以下依主題分開列出：${counts.join("、")}。各主題分開查詢，同一筆紀錄可能同時算在兩個主題，請比對各筆官方原文。`
    + (omitted.length ? `一次最多列 3 個主題，${omitted.join("、")}請另外查詢。` : "")
    + (paged.length ? `${paged.join("、")}的紀錄超過一頁，這裡只列最新的部分，要看全部請單獨查詢這個主題。` : "");
  const yearOverview = `以下依年度分開列出：${counts.join("、")}。各年度紀錄分開查詢，說法是否不同，本站不判斷，請比對各筆官方原文。`
    + (omitted.length ? `一次最多列 3 個年度，${omitted.join("、")}請另外查詢。` : "")
    + (paged.length ? `${paged.join("、")}的紀錄超過一頁，這裡只列最新的部分，要看全部請單獨查詢這個年度。` : "");
  const sessionOverview = `以下依會期分開列出：${counts.join("、")}。各會期紀錄分開查詢，說法是否不同，本站不判斷，請比對各筆官方原文。`
    + (omitted.length ? `一次最多列 3 個會期，${omitted.join("、")}請另外查詢。` : "")
    + (paged.length ? `${paged.join("、")}的紀錄超過一頁，這裡只列最新的部分，要看全部請單獨查詢這個會期。` : "");
  const overview = by === "session" ? sessionOverview : by === "year" ? yearOverview : by === "topic" ? topicOverview : by === "city" ? cityOverview : `以下依議員分開列出：${counts.join("、")}。各議員的紀錄分開查詢，請比對各筆官方原文。`
    + (omitted.length ? `一次最多列 3 位議員，${omitted.join("、")}請另外查詢。` : "")
    + (paged.length ? `${paged.join("、")}的紀錄超過一頁，這裡只列最新的部分，要看全部請單獨查詢這位議員。` : "");
  const common = shared.map(text => first.answer.sentences.find(s => s.text === text && !s.record_ids?.length));
  const perCityLimit = 12 - Math.min(2, common.length);
  const sentences = [{ text: overview, record_ids: [] }];
  for (let index = 0; perCity.some(city => index < city.length) && sentences.length < perCityLimit; index++) {
    for (const city of perCity) if (city[index] && sentences.length < perCityLimit) sentences.push(city[index]);
  }
  sentences.push(...common.slice(0, 12 - sentences.length));
  const dates = successful.map(({ data }) => data.answer?.as_of).filter(value => value != null).sort();
  const allTotals = successful.length === results.length && successful.every(({ data }) => Number.isSafeInteger(data.total) && typeof data.total_capped === "boolean");
  return { parser: first.parser, notice: [...new Set(successful.map(({ data }) => data.notice))].join(" "),
    standalone_question: question, records, next_cursor: null, scope: "council", ...(by === "city" ? { jurisdictions: results.map(({ city }) => city) } : {}), filters,
    ...(by !== "topic" && allTotals ? { total: successful.reduce((sum, { data }) => sum + data.total, 0), total_capped: successful.some(({ data }) => data.total_capped) } : {}),
    answer: { kind: successful.every(({ data }) => data.answer?.kind === "llm") ? "llm" : "template", as_of: dates[0] ?? null, sentences } };
}
