import { errorMessage, JURISDICTIONS, KIND_LABELS, standaloneQuestionNote, answerKindLabel, uncoveredSourceLinks, filtersShareSearch } from "./national-search.js";
import { conversationDateLabel } from "./national-chat-store.js";

export const CHAT_STARTER_QUESTIONS = [
  { label: "議員問過什麼", question: "臺中市議會議員最近質詢警察局哪些議題？" },
  { label: "本局怎麼答", question: "桃園市政府警察局在市政總質詢怎麼答復詐騙問題？" },
  { label: "待追蹤事項", question: "臺北市議會書面質詢中，警察局答應研議或會後提供的事項有哪些？" },
  { label: "可能被問什麼", question: "新北市議會議員最常問警察局哪些主題？" },
  { label: "立法院議案", question: "立法院最近有哪些和警察職權相關的議案？" },
  { label: "政府採購", question: "警察局最近有哪些監視器採購案？" },
  { label: "警政統計", question: "警政署最近的警政統計通報公布了哪些統計？" },
  { label: "打詐成效", question: "警政署打詐儀錶板最近公布了哪些執行成效？" },
  { label: "警政署新聞稿", question: "警政署最近發布了哪些新聞稿？" },
  { label: "開放資料集", question: "警政署有哪些開放資料集？" },
  { label: "警政署法規命令", question: "警政署最近發布了哪些法規命令？" },
  { label: "憲法法庭判決", question: "憲法法庭最近有哪些判決？" },
];

export const CHAT_QUESTION_LIMIT = 200;

export function chatDraftCount(value, limit = CHAT_QUESTION_LIMIT) {
  if (typeof value !== "string") return "";
  const size = Number.isSafeInteger(limit) && limit > 0 ? limit : 200;
  const n = value.length;
  if (n < size - 50) return "";
  if (n >= size) return `${n} / ${size} 字（已達上限）`;
  return `${n} / ${size} 字`;
}

export function chatDraftAfterSend(draft, sent) {
  if (typeof draft !== "string") return "";
  if (typeof sent !== "string") return draft;
  return draft.trim() === sent.trim() ? "" : draft;
}

export function shouldSubmitOnKey(event) {
  if (!event || typeof event !== "object") return false;
  return event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229;
}

export function chatComposerHeight(value, scrollHeight, max = 160) {
  if (typeof value !== "string" || value === "") return null;
  if (typeof scrollHeight !== "number" || !Number.isFinite(scrollHeight) || scrollHeight <= 0) return null;
  const limit = Number.isFinite(max) && max > 0 ? max : 160;
  return Math.min(Math.ceil(scrollHeight), limit);
}

export function chatQuestionFromQuery(search) {
  if (typeof search !== "string") return "";
  let params;
  try { params = new URLSearchParams(search.replace(/^\?/, "")); } catch { return ""; }
  const value = params.get("q");
  if (value === null) return "";
  const question = value.trim();
  if (!question || question.length > 200 || question.includes("\0")) return "";
  return question;
}

export function chatUrlWithoutQuery(href) {
  if (typeof href !== "string" || href === "") return null;
  let url;
  try { url = new URL(href); } catch { return null; }
  url.searchParams.delete("q");
  return url.pathname + url.search + url.hash;
}

export function chatShareUrl(href, turn) {
  if (typeof href !== "string" || href === "") return "";
  let url;
  try { url = new URL(href); } catch { return ""; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "";
  if (!turn || typeof turn !== "object" || turn.status !== "done") return "";
  const standalone = turn.data?.standalone_question;
  const question = typeof standalone === "string" && standalone.trim() !== ""
    ? standalone.trim()
    : (typeof turn.question === "string" ? turn.question.trim() : "");
  if (question === "" || question.length > 200 || question.includes("\0")) return "";
  url.search = "";
  url.hash = "";
  url.searchParams.set("q", question);
  return url.toString();
}

export function chatTurnTimeLabel(turn) {
  if (!turn || typeof turn !== "object") return "";
  if (turn.status !== "done" && turn.status !== "error") return "";
  if (typeof turn.id !== "number" || !Number.isFinite(turn.id) || turn.id <= 0) return "";
  const label = conversationDateLabel(turn.id);
  if (label === "") return "";
  return `提問於 ${label}`;
}

export function chatHistory(turns) {
  if (!Array.isArray(turns)) return [];
  return turns
    .filter(turn => turn && turn.status === "done")
    .map(turn => {
      const standalone = turn.data?.standalone_question;
      const value = typeof standalone === "string" && standalone !== "" ? standalone : turn.question;
      return typeof value === "string" ? value.trim() : "";
    })
    .filter(value => value !== "")
    .slice(-3);
}

export const CHAT_INTENT_LEAD_PREFIXES = Object.freeze([
  "承諾後同一議員再追問：",
  "依本頁質詢問答，同一議員在不同日期重複問的警政詞：",
  "決議送市府研究辦理的議案",
  "答復只表示研議或評估、未提數字或時程",
  "答復中含改善或加強承諾",
  "答復中含會後追蹤承諾",
  "最近一次質詢日的",
  "依本頁六都紀錄，各市標題較常出現的警政詞：",
  "依本頁質詢問答排序，議員較常問警察局的警政詞：",
  "各屆警察局答復比較（依屆別由舊到新）：",
  "警察局答復時間軸",
  "答復摘錄中提到的數字與時程",
  "依本頁質詢問答，提問議員與質詢日期：",
  "警政詞筆數前後比較：",
  "臺北市書面質詢的官方答復連結：",
  "本頁議會目錄紀錄沒有答復內容：",
  "依本頁議會目錄紀錄的日期，",
]);

export const CHAT_LEAD_PREFIXES = ["質詢問答（", "答復中含會後追蹤承諾", "各轄區日期最新的一筆：", "日期最新的", "本頁紀錄都沒有標示日期"];

export function chatLeadFirstAnswer(answer) {
  if (!answer || typeof answer !== "object" || !Array.isArray(answer.sentences) || answer.sentences.length < 2) return answer;
  if (answer.kind === "llm") return answer;
  const first = answer.sentences[0]?.text;
  if (typeof first !== "string" || (!first.startsWith("共找到 ") && !first.startsWith("本頁列出 "))) return answer;
  const intent = answer.sentences[1]?.text;
  if (typeof intent === "string" && CHAT_INTENT_LEAD_PREFIXES.some(prefix => intent.startsWith(prefix))) {
    return { ...answer, sentences: [answer.sentences[1], answer.sentences[0], ...answer.sentences.slice(2)] };
  }
  for (const prefix of CHAT_LEAD_PREFIXES) {
    const index = answer.sentences.findIndex((sentence, i) => i >= 1 && typeof sentence?.text === "string" && sentence.text.startsWith(prefix));
    if (index === -1) continue;
    const sentences = answer.sentences.slice();
    sentences.splice(index, 1);
    sentences.unshift(answer.sentences[index]);
    return { ...answer, sentences };
  }
  return answer;
}

export function chatAggregateSentence(text) {
  if (typeof text !== "string") return false;
  const rest = text.replace(/^在 [^：]*以下改列不限日期的結果：/, "");
  return rest.startsWith("共找到 ")
    || rest.startsWith("本頁列出 ")
    || text.includes("本頁紀錄的轄區分布：")
    || text.includes("全部命中的轄區分布：")
    || text.startsWith("這些紀錄最近一次同步於 ");
}

export function chatPlainText(text) {
  if (typeof text !== "string") return "";
  const segments = [];
  let index = 0;
  while (index < text.length) {
    const open = text.indexOf("「", index);
    if (open === -1) {
      segments.push({ quoted: false, value: text.slice(index) });
      break;
    }
    if (open > index) segments.push({ quoted: false, value: text.slice(index, open) });
    const close = text.indexOf("」", open + 1);
    if (close === -1) {
      segments.push({ quoted: true, value: text.slice(open) });
      break;
    }
    segments.push({ quoted: true, value: text.slice(open, close + 1) });
    index = close + 1;
  }
  const plain = value => value
    .replaceAll("本頁有 ", "這次查到 ")
    .replaceAll("本頁含 ", "這次查到 ")
    .replaceAll("本頁列出 ", "這次列出 ")
    .replaceAll("本頁", "這次查到的");
  return segments.map(segment => segment.quoted ? segment.value : plain(segment.value)).join("");
}

export function chatAnswerSources(answer, records) {
  const empty = { sentences: [], sources: [] };
  if (!answer || typeof answer !== "object" || !Array.isArray(answer.sentences) || answer.sentences.length === 0) return empty;
  const list = Array.isArray(records) ? records : [];
  const numbers = new Map();
  const sources = [];
  const sentences = answer.sentences.map(sentence => {
    const text = typeof sentence?.text === "string" ? sentence.text : "";
    if (answer.kind !== "llm" && chatAggregateSentence(text)) return { text, refs: [] };
    const refs = [];
    for (const id of (Array.isArray(sentence?.record_ids) ? sentence.record_ids : [])) {
      const record = list.find(row => row && row.id === id);
      if (!record) continue;
      let number = numbers.get(id);
      if (number === undefined) {
        if (sources.length >= 20) continue;
        number = sources.length + 1;
        numbers.set(id, number);
        const trimmed = value => typeof value === "string" && value.trim() !== "" ? value.trim() : null;
        sources.push({
          number,
          id,
          title: trimmed(record.title) ?? "標題未提供",
          ...(record.kind === "council_qa" && trimmed(record.outcome) ? { outcome: trimmed(record.outcome) } : {}),
          authority: trimmed(record.authority) ?? trimmed(record.jurisdiction) ?? "機關未提供",
          dateLabel: trimmed(record.event_date) ?? "官方未提供日期",
          url: typeof record.official_url === "string" && record.official_url !== "" ? record.official_url : null,
        });
      }
      if (!refs.includes(number)) refs.push(number);
    }
    if (refs.length && typeof sentence?.source_text === "string" && sentence.source_text !== text) {
      const source = sources[refs[0] - 1];
      (source.excerpts ??= []).push({ text: sentence.source_text, refs });
    }
    return { text, refs };
  });
  return { sentences, sources };
}

export function chatSourceDetails(source, records) {
  if (!source || typeof source !== "object") return { kindLabel: "", linkLabel: "" };
  const list = Array.isArray(records) ? records : [];
  const record = list.find(row => row && row.id === source.id);
  const kindLabel = record && typeof record.kind === "string" && Object.hasOwn(KIND_LABELS, record.kind) ? KIND_LABELS[record.kind] : "";
  const title = typeof source.title === "string" && source.title !== "" ? source.title : "標題未提供";
  return { kindLabel, linkLabel: `開啟官方原文（另開視窗）：${title}` };
}

export function chatOtherRecords(answer, records) {
  if (!Array.isArray(records)) return { items: [], total: 0 };
  const cited = new Set(chatAnswerSources(chatLeadFirstAnswer(answer), records).sources.map(source => source.id));
  const seen = new Set();
  const kept = [];
  const trimmed = value => typeof value === "string" && value.trim() !== "" ? value.trim() : null;
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    if (record.id === undefined || record.id === null || cited.has(record.id) || seen.has(record.id)) continue;
    seen.add(record.id);
    kept.push({
      id: record.id,
      kindLabel: typeof record.kind === "string" && Object.hasOwn(KIND_LABELS, record.kind) ? KIND_LABELS[record.kind] : "",
      title: trimmed(record.title) ?? "標題未提供",
      authority: trimmed(record.authority) ?? trimmed(record.jurisdiction) ?? "機關未提供",
      dateLabel: trimmed(record.event_date) ?? "官方未提供日期",
      url: typeof record.official_url === "string" && record.official_url !== "" ? record.official_url : null,
    });
  }
  return { items: kept.slice(0, 20), total: kept.length };
}

export function chatSentenceRefs(refs, limit = 3) {
  if (!Array.isArray(refs)) return { shown: [], hiddenCount: 0 };
  const size = Number.isSafeInteger(limit) && limit > 0 ? limit : 3;
  return { shown: refs.slice(0, size), hiddenCount: Math.max(0, refs.length - size) };
}

export function chatAnswerSections(sentences, limit = 5) {
  if (!Array.isArray(sentences)) return { lead: [], more: [] };
  const size = Number.isSafeInteger(limit) && limit > 0 ? limit : 5;
  return { lead: sentences.slice(0, size), more: sentences.slice(size) };
}

export function chatAnswerFooter(answer) {
  if (!answer || typeof answer !== "object" || !Array.isArray(answer.sentences)) return { officialLinks: [], asOf: "" };
  return {
    officialLinks: uncoveredSourceLinks(answer.sentences),
    asOf: typeof answer.as_of === "string" && /^\d{4}-\d{2}-\d{2}$/.test(answer.as_of) ? answer.as_of : "",
  };
}

// 臺北市、桃園市探測時回 403／連線重置（docs/govintel/POLICE_KNOWLEDGE_SOURCES.md），可達性未確認，先不收錄。
export const CITY_LAW_LINKS = Object.freeze({
  "臺中市": Object.freeze({ label: "臺中市政府主管法規共用系統", url: "https://law.taichung.gov.tw/" }),
  "新北市": Object.freeze({ label: "新北市政府電子法規查詢系統", url: "https://web.law.ntpc.gov.tw/" }),
  "臺南市": Object.freeze({ label: "臺南市政府主管法規共用系統", url: "https://law01.tainan.gov.tw/GLRSNEWSOUT/" }),
  "高雄市": Object.freeze({ label: "高雄市政府主管法規共用系統", url: "https://outlaw.kcg.gov.tw/" }),
});

// 網址來自 docs/govintel/POLICE_KNOWLEDGE_SOURCES.md 的臺中市、新北市與高雄市警察局主管法規清單探測結果。
export const CITY_POLICE_LAW_LINKS = Object.freeze({
  "臺中市": Object.freeze({ label: "臺中市政府警察局主管法規（警察類）", url: "https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313" }),
  "新北市": Object.freeze({ label: "新北市政府警察局主管法規（警政類）", url: "https://web.law.ntpc.gov.tw/Scripts/Query2.aspx?no=C012&name=%E8%AD%A6%E6%94%BF%E9%A1%9E" }),
  "高雄市": Object.freeze({ label: "高雄市政府警察局主管法規", url: "https://outlaw.kcg.gov.tw/LawCategoryContentList.aspx?CategoryID=08" }),
});

export function chatCityLawLinks(answer, filters) {
  if (!answer || typeof answer !== "object" || !Array.isArray(answer.sentences)) return [];
  const hasLawNote = answer.sentences.some(sentence =>
    sentence && typeof sentence === "object" && typeof sentence.text === "string" && sentence.text.includes("本站目前還沒有收錄法規條文"));
  if (!hasLawNote) return [];
  if (!filters || typeof filters !== "object" || typeof filters.jurisdiction !== "string") return [];
  const jurisdiction = filters.jurisdiction.trim().replace(/^台/, "臺");
  if (!Object.hasOwn(CITY_LAW_LINKS, jurisdiction)) return [];
  const links = [];
  if (Object.hasOwn(CITY_POLICE_LAW_LINKS, jurisdiction)) {
    const police = CITY_POLICE_LAW_LINKS[jurisdiction];
    links.push({ label: police.label, url: police.url });
  }
  const city = CITY_LAW_LINKS[jurisdiction];
  links.push({ label: city.label, url: city.url });
  return links;
}

export function chatSearchPagePath(data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.records) || data.records.length === 0) return "";
  if (data.paging?.scope === "council" || data.paging?.region === "six") return "";
  const search = filtersShareSearch(data.filters);
  if (search === "") return "";
  return `/national/${search}`;
}

export function chatAnswerNotes(question, data) {
  if (!data || typeof data !== "object") return { understood: "", kindLabel: "" };
  return {
    understood: standaloneQuestionNote(question, data.standalone_question),
    kindLabel: data.answer && typeof data.answer === "object" ? answerKindLabel(data.answer.kind) : "",
  };
}

export function chatArrivalAnnouncement(data) {
  if (data && typeof data === "object" && data.answer && typeof data.answer === "object" && Array.isArray(data.answer.sentences) && data.answer.sentences.length > 0) {
    return `回答已產生，共 ${data.answer.sentences.length} 句。`;
  }
  const message = chatNoAnswerMessage(data);
  if (message === CHAT_NO_ANSWER_FALLBACK) return "查不到可直接回答的官方紀錄。";
  return message;
}

const NATIONAL_ONLY_KINDS = new Set(["stats_bulletin", "fraud_statistic", "police_press_release", "dataset", "police_law_order", "police_law_draft", "police_law", "cib_case_news"]);

export const CHAT_NO_ANSWER_FALLBACK = "查不到可直接回答的官方紀錄，請換個關鍵字或指定縣市再問一次。";

export function chatNoAnswerMessage(data) {
  if (!data || typeof data !== "object" || !data.filters || typeof data.filters !== "object" || Array.isArray(data.filters)) {
    return CHAT_NO_ANSWER_FALLBACK;
  }
  const field = name => typeof data.filters[name] === "string" ? data.filters[name].trim() : "";
  const q = field("q");
  const jurisdiction = field("jurisdiction");
  const kind = field("kind");
  const from = field("from");
  const to = field("to");
  const parts = [];
  if (q !== "") parts.push(`關鍵字「${q}」`);
  if (jurisdiction !== "") parts.push(`縣市／機關：${jurisdiction}`);
  if (kind !== "") parts.push(`類型：${KIND_LABELS[kind] || kind}`);
  if (from !== "" || to !== "") parts.push(`日期：${from || "不限"}～${to || "不限"}`);
  if (parts.length === 0) return CHAT_NO_ANSWER_FALLBACK;
  const records = Array.isArray(data.records) ? data.records : [];
  if (records.length === 0) {
    const tips = [q !== "" ? "換個關鍵字" : "加上關鍵字"];
    if (from !== "" || to !== "") tips.push("放寬日期");
    if (NATIONAL_ONLY_KINDS.has(kind) || LY_KINDS.has(kind) || kind === "constitutional_judgment" || kind === "constitutional_interpretation") {
      tips.push("不限資料類型");
    } else {
      tips.push(jurisdiction !== "" ? "不指定縣市" : "指定縣市");
    }
    const joinedTips = tips.slice(0, -1).join("、") + "或" + tips[tips.length - 1];
    return `本站收錄的官方紀錄中，查不到符合這些條件的紀錄：${parts.join("、")}。可以${joinedTips}再問一次。`;
  }
  return `找到 ${records.length} 筆符合條件（${parts.join("、")}）的紀錄，但沒有能直接回答這個問題的內容；請換個問法再問一次。`;
}

export function chatPendingAnnouncement(elapsedMs) {
  const ms = typeof elapsedMs === "number" && Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : 0;
  return Math.floor(ms / 1000) < 8 ? "正在查詢官方紀錄並整理回答" : "回應較慢，仍在等待";
}

export function chatPendingStatus(elapsedMs) {
  const ms = typeof elapsedMs === "number" && Number.isFinite(elapsedMs) && elapsedMs >= 0 ? elapsedMs : 0;
  const seconds = Math.floor(ms / 1000);
  return `${chatPendingAnnouncement(elapsedMs)}…已等待 ${seconds} 秒`;
}

export const CHAT_STOPPED_MESSAGE = "已停止這次查詢，可以按「重試」再問一次。";
export const CHAT_RESTRICTED_MESSAGE = "問題含有可能的個人資料或敏感字詞（例如身分證、電話號碼、住址、密碼、個資、未公開），本站不處理這類問題；請移除這些字詞後再問一次。";
export const CHAT_INVALID_QUESTION_MESSAGE = "這個問題無法送出，請確認問題在 200 字以內、不是空白後再問一次。";

// Must exceed the gateway's two sequential 10 s model calls (parse + answer) plus D1 queries.
export const CHAT_ASK_TIMEOUT_MS = 30000;

export function chatErrorMessage(reason) {
  if (reason?.name === "AbortError") return CHAT_STOPPED_MESSAGE;
  if (reason?.code === "INPUT_RESTRICTED") return CHAT_RESTRICTED_MESSAGE;
  if (reason?.status === 400 || reason?.code === "INVALID_ARGUMENTS") return CHAT_INVALID_QUESTION_MESSAGE;
  return errorMessage(reason?.status, reason?.name === "TimeoutError" ? "TIMEOUT" : reason?.code || reason?.name);
}

export function retryTarget(turns, id) {
  if (!Array.isArray(turns)) return null;
  const last = turns[turns.length - 1];
  if (!last || last.id !== id || last.status !== "error") return null;
  if (typeof last.question !== "string" || !last.question.trim()) return null;
  return { question: last.question.trim(), turns: turns.slice(0, -1) };
}

export function chatFocusTarget(pending, turns) {
  if (pending !== "retry" && pending !== "stop") return null;
  if (!Array.isArray(turns) || turns.length === 0) return null;
  const last = turns[turns.length - 1];
  if (last === null || typeof last !== "object") return null;
  if (pending === "retry") {
    if (last.status === "error") return "retry";
    if (last.status === "loading") return null;
    return "input";
  }
  if (last.status === "loading") return "stop";
  if (last.status === "error") return "retry";
  return "input";
}

export function chatDrawerTabTarget(event, index, count) {
  if (!event || typeof event !== "object") return null;
  if (event.key !== "Tab") return null;
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  if (!Number.isInteger(index) || index < 0 || index >= count) {
    return event.shiftKey ? "last" : "first";
  }
  if (!event.shiftKey && index === count - 1) return "first";
  if (event.shiftKey && index === 0) return "last";
  return null;
}

export function regenerateTarget(turns, id) {
  if (!Array.isArray(turns)) return null;
  const last = turns[turns.length - 1];
  if (!last || last.id !== id || last.status !== "done") return null;
  if (typeof last.question !== "string" || !last.question.trim()) return null;
  return { question: last.question.trim(), turns: turns.slice(0, -1) };
}

export function editTarget(turns, id) {
  if (!Array.isArray(turns)) return null;
  const last = turns[turns.length - 1];
  if (!last || last.id !== id || (last.status !== "done" && last.status !== "error")) return null;
  if (typeof last.question !== "string" || !last.question.trim()) return null;
  return { question: last.question.trim(), turns: turns.slice(0, -1) };
}

export function chatCopyButtonLabel(question, index) {
  if (!Number.isInteger(index) || index < 0) return "複製回答與出處";
  const n = index + 1;
  const q = typeof question === "string" ? question.trim().replace(/\s+/g, " ") : "";
  if (q === "") return `複製第 ${n} 題的回答與出處`;
  const clipped = Array.from(q).length > 20 ? Array.from(q).slice(0, 20).join("") + "…" : q;
  return `複製第 ${n} 題「${clipped}」的回答與出處`;
}

const COUNCIL_CITIES = JURISDICTIONS.filter(city => city !== "立法院" && city !== "全國");
const SIX_COUNCIL_CITIES = new Set(["臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市"]);
const COUNCIL_KINDS = new Set(["council_qa", "council_transcript", "council_written_interpellation", "bill", "bill_gov", "bill_other"]);
const CHAT_ANSWER_INTENT = /怎麼答|如何答|怎麼回|答復|答覆|回答|回應|答詢/;
const CHAT_FOLLOWUP_INTENT = /追蹤|承諾|會後|列管|結案|辦結|研究辦理|研議/;
const CHAT_FORECAST_INTENT = /常問|可能被問|會被問|可能會問|預測|下次|下一?個?會期/;
const LY_KINDS = new Set(["ly_bill", "ly_interp"]);
const PRESS_KINDS = new Set(["police_press_release"]);
const PROCUREMENT_KINDS = new Set(["tender", "award"]);
const LAW_KINDS = new Set(["police_law_order", "police_law_draft", "police_law"]);
const NATIONAL_FOLLOW_UP_KINDS = new Set(["stats_bulletin", "fraud_statistic", "police_press_release", "dataset", "police_law_order", "police_law_draft", "police_law"]);
const COUNCIL_RETRY_KINDS = new Set(["stats_bulletin", "fraud_statistic", "dataset"]);
const NATIONAL_FOLLOW_UP_CANDIDATES = [
  { label: "警政統計", kinds: new Set(["stats_bulletin"]), question: CHAT_STARTER_QUESTIONS.find(item => item.label === "警政統計").question },
  { label: "打詐成效", kinds: new Set(["fraud_statistic"]), question: CHAT_STARTER_QUESTIONS.find(item => item.label === "打詐成效").question },
  { label: "警政署新聞稿", kinds: PRESS_KINDS, question: CHAT_STARTER_QUESTIONS.find(item => item.label === "警政署新聞稿").question },
  { label: "開放資料集", kinds: new Set(["dataset"]), question: CHAT_STARTER_QUESTIONS.find(item => item.label === "開放資料集").question },
];
const LAW_FOLLOW_UP_CANDIDATES = [
  { label: "警政署法規命令", kinds: new Set(["police_law_order"]), question: "警政署最近發布了哪些法規命令？" },
  { label: "法規草案預告", kinds: new Set(["police_law_draft"]), question: "警政署最近預告了哪些法規草案？" },
];
const LY_FOLLOW_UP_CANDIDATES = ["警政署法規命令", "警政署新聞稿", "政府採購"]
  .map(label => ({ label, question: CHAT_STARTER_QUESTIONS.find(item => item.label === label).question }));
const PROCUREMENT_FOLLOW_UP_CANDIDATES = ["警政署法規命令", "立法院議案", "警政署新聞稿"]
  .map(label => ({ label, question: CHAT_STARTER_QUESTIONS.find(item => item.label === label).question }));
const CONSTITUTIONAL_FOLLOW_UP_CANDIDATES = ["警政署法規命令", "立法院議案", "警政署新聞稿"]
  .map(label => ({ label, question: CHAT_STARTER_QUESTIONS.find(item => item.label === label).question }));
const CIB_FOLLOW_UP_CANDIDATES = ["警政署新聞稿", "打詐成效", "警政統計"]
  .map(label => ({ label, question: CHAT_STARTER_QUESTIONS.find(item => item.label === label).question }));
const CONSTITUTIONAL_KEYWORDLESS_QUESTION = "憲法法庭最近有哪些判決？";
const CONSTITUTIONAL_INTERPRETATION_KEYWORDLESS_QUESTION = "大法官最近有哪些解釋？";
const CIB_CASE_NEWS_KEYWORDLESS_QUESTION = "刑事局破案快訊有哪些？";

export function chatFollowUpSuggestions(question, data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.records) || data.records.length === 0) return [];
  const rawKeyword = typeof data.filters?.q === "string" ? data.filters.q.trim() : "";
  const keyword = rawKeyword.length >= 1 && rawKeyword.length <= 20 && !rawKeyword.includes("\0") ? rawKeyword : "";
  const filtered = data.filters?.jurisdiction;
  let jurisdiction = "";
  if (typeof filtered === "string" && COUNCIL_CITIES.includes(filtered)) {
    jurisdiction = filtered;
  } else {
    const counts = new Map();
    for (const record of data.records) {
      const value = record?.jurisdiction;
      if (typeof value === "string" && COUNCIL_CITIES.includes(value)) counts.set(value, (counts.get(value) || 0) + 1);
    }
    let best = 0;
    for (const [value, count] of counts) {
      if (count > best) { best = count; jurisdiction = value; }
    }
  }
  let candidates;
  if (jurisdiction !== "" && data.records.some(record => COUNCIL_KINDS.has(record?.kind))) {
    candidates = [
      { label: "本局怎麼答", intent: CHAT_ANSWER_INTENT, question: keyword ? `${jurisdiction}政府警察局怎麼答復議員有關${keyword}的質詢？` : `${jurisdiction}政府警察局最近怎麼答復議員質詢？` },
      { label: "待追蹤事項", intent: CHAT_FOLLOWUP_INTENT, question: keyword ? `${jurisdiction}議會質詢中，警察局答應研議或會後提供的${keyword}相關事項有哪些？` : `${jurisdiction}議會質詢中，警察局答應研議或會後提供的事項有哪些？` },
      { label: "可能被問什麼", intent: CHAT_FORECAST_INTENT, question: keyword ? `${jurisdiction}議會議員最常問警察局哪些和${keyword}有關的主題？` : `${jurisdiction}議會議員最常問警察局哪些主題？` },
    ];
    const askedTexts = [];
    if (typeof question === "string") askedTexts.push(question.replace(/\s+/g, ""));
    if (typeof data.standalone_question === "string") askedTexts.push(data.standalone_question.replace(/\s+/g, ""));
    candidates = candidates.filter(candidate => !candidate.intent || !askedTexts.some(text => candidate.intent.test(text)));
    const proposers = new Map();
    const namedProposers = new Map();
    for (const record of data.records) {
      if (!COUNCIL_KINDS.has(record?.kind) || record.jurisdiction !== jurisdiction || typeof record.proposer !== "string") continue;
      const name = record.proposer.trim();
      if (/^[一-鿿]{2,4}$/.test(name)) proposers.set(name, (proposers.get(name) || 0) + 1);
      const seen = new Set();
      for (const piece of record.proposer.split(/[、，,；;\s]+/)) {
        const part = piece.trim().replace(/議員$/, "").replace(/等[0-9０-９一二兩三四五六七八九十]+[人位]$/, "");
        if (!/^[一-鿿]{2,4}$/.test(part) || seen.has(part)) continue;
        seen.add(part);
        namedProposers.set(part, (namedProposers.get(part) || 0) + 1);
      }
    }
    const trimmedAsk = value => typeof value === "string" ? value.trim() : "";
    const askedQuestion = trimmedAsk(question);
    const askedStandalone = trimmedAsk(data.standalone_question);
    let councilor = "";
    let top = 0;
    for (const [name, count] of namedProposers) {
      if ((askedQuestion.includes(name) || askedStandalone.includes(name)) && count > top) {
        top = count;
        councilor = name;
      }
    }
    const named = councilor !== "";
    if (!named) {
      top = 0;
      for (const [name, count] of proposers) {
        if (count > top) { top = count; councilor = name; }
      }
    }
    if (named) {
      for (let index = 0; index < candidates.length; index++) {
        const candidate = candidates[index];
        if (candidate.label === "本局怎麼答") {
          candidates[index] = { ...candidate, question: keyword ? `${jurisdiction}政府警察局怎麼答復${councilor}議員有關${keyword}的質詢？` : `${jurisdiction}政府警察局怎麼答復${councilor}議員的質詢？` };
        } else if (candidate.label === "可能被問什麼") {
          candidates[index] = { ...candidate, label: "這位議員可能問什麼", question: `${jurisdiction}議會${councilor}議員下次可能會問警察局什麼？` };
        }
      }
    } else if (councilor !== "") {
      candidates.unshift({ label: "同一議員的其他質詢", question: `${jurisdiction}議會${councilor}議員問過警察局哪些問題？` });
    }
    const councilRecords = data.records.filter(record => COUNCIL_KINDS.has(record?.kind) && record.jurisdiction === jurisdiction);
    if (councilRecords.length > 0 && councilRecords.every(record => record.kind === "council_transcript")) {
      const catalogCandidates = [];
      if (named) {
        catalogCandidates.push({ label: "這位議員列名的質詢日", question: `${jurisdiction}議會${councilor}議員列名過哪些質詢日期？` });
      }
      if (!askedTexts.some(text => /最近一次|最近一場|最新一次|最新一場|最後一次|上一次|上次/.test(text))) {
        catalogCandidates.push({ label: "最近一次質詢", question: `${jurisdiction}議會最近一次質詢是哪一天？有哪些議員列名？` });
      }
      if (!askedTexts.some(text => /每次|重複|連續|多次/.test(text))) {
        catalogCandidates.push({ label: "每次都列名的議員", question: `${jurisdiction}議會哪幾位議員每次質詢都列名？` });
      }
      candidates = catalogCandidates;
    }
  } else if (keyword !== "") {
    candidates = [
      { label: "議會質詢", kinds: COUNCIL_KINDS, question: jurisdiction ? `${jurisdiction}議會議員最近有哪些${keyword}相關的警察局質詢？` : `各縣市議會議員最近有哪些${keyword}相關的警察局質詢？` },
      { label: "立法院議案", kinds: LY_KINDS, question: `立法院最近有哪些和${keyword}相關的議案？` },
      { label: "警政署新聞稿", kinds: PRESS_KINDS, question: `警政署最近有哪些和${keyword}相關的新聞稿？` },
      { label: "政府採購", kinds: PROCUREMENT_KINDS, question: `警察局最近有哪些和${keyword}相關的採購案？` },
    ];
    const kinds = new Set();
    for (const record of data.records) {
      if (record !== null && typeof record === "object" && typeof record.kind === "string") kinds.add(record.kind);
    }
    if (kinds.size > 0) candidates = candidates.filter(candidate => ![...kinds].every(kind => candidate.kinds.has(kind)));
    if (kinds.size > 0 && [...kinds].every(kind => kind === "constitutional_judgment")) {
      candidates = [...candidates.slice(0, 1), { label: "大法官解釋", question: `大法官有哪些和${keyword}相關的解釋？` }, ...candidates.slice(1)];
    } else if (kinds.size > 0 && [...kinds].every(kind => kind === "constitutional_interpretation")) {
      candidates = [...candidates.slice(0, 1), { label: "憲法法庭判決", question: `憲法法庭有哪些和${keyword}相關的判決？` }, ...candidates.slice(1)];
    } else if (kinds.size > 0 && [...kinds].every(kind => kind === "police_law_order")) {
      candidates = [...candidates.slice(0, 1), { label: "法規草案預告", question: `警政署有哪些和${keyword}相關的法規草案預告？` }, ...candidates.slice(1)];
    } else if (kinds.size > 0 && [...kinds].every(kind => kind === "police_law_draft")) {
      candidates = [...candidates.slice(0, 1), { label: "警政署法規命令", question: `警政署有哪些和${keyword}相關的法規命令？` }, ...candidates.slice(1)];
    }
  } else {
    const kinds = new Set();
    for (const record of data.records) {
      if (record !== null && typeof record === "object" && typeof record.kind === "string") kinds.add(record.kind);
    }
    if (![...kinds].some(kind => NATIONAL_FOLLOW_UP_KINDS.has(kind))) {
      if ([...kinds].some(kind => LY_KINDS.has(kind))) {
        candidates = LY_FOLLOW_UP_CANDIDATES;
      } else if ([...kinds].some(kind => PROCUREMENT_KINDS.has(kind))) {
        candidates = PROCUREMENT_FOLLOW_UP_CANDIDATES;
      } else if ([...kinds].some(kind => kind === "constitutional_judgment" || kind === "constitutional_interpretation")) {
        candidates = CONSTITUTIONAL_FOLLOW_UP_CANDIDATES;
      } else if ([...kinds].some(kind => kind === "cib_case_news")) {
        candidates = CIB_FOLLOW_UP_CANDIDATES;
      } else {
        return [];
      }
    } else {
      const lawCandidates = [...kinds].some(kind => LAW_KINDS.has(kind))
        ? LAW_FOLLOW_UP_CANDIDATES.filter(candidate => ![...candidate.kinds].some(kind => kinds.has(kind)))
        : [];
      candidates = [...lawCandidates, ...NATIONAL_FOLLOW_UP_CANDIDATES.filter(candidate => ![...kinds].every(kind => candidate.kinds.has(kind)))];
    }
  }
  const asked = new Set();
  if (typeof question === "string") asked.add(question.trim());
  if (typeof data.standalone_question === "string") asked.add(data.standalone_question.trim());
  const seen = new Set();
  const suggestions = [];
  for (const candidate of candidates) {
    if (asked.has(candidate.question) || seen.has(candidate.question)) continue;
    seen.add(candidate.question);
    suggestions.push({ label: candidate.label, question: candidate.question });
    if (suggestions.length === 3) break;
  }
  return suggestions;
}

export function chatEmptyRetrySuggestions(question, data) {
  if (!data || typeof data !== "object" || !Array.isArray(data.records) || data.records.length !== 0) return [];
  const kind = typeof data.filters?.kind === "string" ? data.filters.kind.trim() : "";
  const rawKeyword = typeof data.filters?.q === "string" ? data.filters.q.trim() : "";
  const keyword = rawKeyword.length >= 1 && rawKeyword.length <= 20 && !rawKeyword.includes("\0") ? rawKeyword : "";
  const rawJurisdiction = typeof data.filters?.jurisdiction === "string" ? data.filters.jurisdiction.trim().replace(/^台/, "臺") : "";
  const nonSixCouncil = COUNCIL_CITIES.includes(rawJurisdiction) && !SIX_COUNCIL_CITIES.has(rawJurisdiction) && (kind === "" || COUNCIL_KINDS.has(kind));
  const candidates = [];
  if (keyword === "") {
    const jurisdiction = typeof data.filters?.jurisdiction === "string" ? data.filters.jurisdiction.trim() : "";
    const from = typeof data.filters?.from === "string" ? data.filters.from.trim() : "";
    const to = typeof data.filters?.to === "string" ? data.filters.to.trim() : "";
    if (nonSixCouncil) {
      candidates.push({ label: "改查六都議會", question: "六都議會議員最近有哪些警察局質詢？" });
      candidates.push({ label: "警政署新聞稿", question: CHAT_STARTER_QUESTIONS.find(item => item.label === "警政署新聞稿").question });
    } else if ((from !== "" || to !== "") && COUNCIL_CITIES.includes(jurisdiction) && (kind === "" || COUNCIL_KINDS.has(kind))) {
      candidates.push({ label: "不限日期", question: `${jurisdiction}議會議員質詢過警察局哪些議題？` });
    } else if (COUNCIL_CITIES.includes(rawJurisdiction) && COUNCIL_KINDS.has(kind)) {
      candidates.push({ label: "不限資料類型", question: `${rawJurisdiction}議會議員質詢過警察局哪些議題？` });
    } else if (NATIONAL_ONLY_KINDS.has(kind)) {
      for (const candidate of [...(LAW_KINDS.has(kind) ? LAW_FOLLOW_UP_CANDIDATES : []), ...NATIONAL_FOLLOW_UP_CANDIDATES]) {
        if (!candidate.kinds.has(kind)) candidates.push({ label: candidate.label, question: candidate.question });
      }
    } else if (LY_KINDS.has(kind)) {
      for (const candidate of LY_FOLLOW_UP_CANDIDATES) candidates.push({ label: candidate.label, question: candidate.question });
    } else if (kind === "constitutional_judgment" || kind === "constitutional_interpretation") {
      for (const candidate of CONSTITUTIONAL_FOLLOW_UP_CANDIDATES) candidates.push({ label: candidate.label, question: candidate.question });
    } else {
      return [];
    }
  } else {
    const filtered = data.filters?.jurisdiction;
    const jurisdiction = typeof filtered === "string" && filtered !== "" ? filtered : "";
    const from = typeof data.filters?.from === "string" ? data.filters.from.trim() : "";
    const to = typeof data.filters?.to === "string" ? data.filters.to.trim() : "";
    if (LAW_KINDS.has(kind)) {
      const lawCandidate = LAW_FOLLOW_UP_CANDIDATES.find(item => item.kinds.has(kind));
      if (lawCandidate) candidates.push({ label: "不限關鍵字", question: lawCandidate.question });
    }
    if (kind === "constitutional_judgment") candidates.push({ label: "不限關鍵字", question: CONSTITUTIONAL_KEYWORDLESS_QUESTION });
    if (kind === "constitutional_interpretation") candidates.push({ label: "不限關鍵字", question: CONSTITUTIONAL_INTERPRETATION_KEYWORDLESS_QUESTION });
    if (kind === "constitutional_interpretation") candidates.push({ label: "憲法法庭判決", question: `憲法法庭有哪些和${keyword}相關的判決？` });
    if (kind === "cib_case_news") candidates.push({ label: "不限關鍵字", question: CIB_CASE_NEWS_KEYWORDLESS_QUESTION });
    const khhCatalog = jurisdiction === "高雄市" && (kind === "" || COUNCIL_KINDS.has(kind));
    if (khhCatalog) {
      candidates.push({ label: "最近一次質詢", question: "高雄市議會最近一次質詢是哪一天？有哪些議員列名？" });
    }
    if (nonSixCouncil) {
      candidates.push({ label: "改查六都議會", question: `六都議會議員有哪些${keyword}相關的警察局質詢？` });
    } else if (!khhCatalog && (from !== "" || to !== "") && (kind === "" || COUNCIL_KINDS.has(kind))) {
      if (COUNCIL_CITIES.includes(jurisdiction)) {
        candidates.push({ label: "不限日期", question: `${jurisdiction}議會議員有哪些${keyword}相關的警察局質詢？` });
      } else if (jurisdiction === "") {
        candidates.push({ label: "不限日期", question: `各縣市議會議員有哪些${keyword}相關的警察局質詢？` });
      }
    }
    if (COUNCIL_RETRY_KINDS.has(kind)) {
      candidates.push({ label: "改查議會質詢", question: `各縣市議會議員有哪些${keyword}相關的警察局質詢？` });
    }
    if (!nonSixCouncil && jurisdiction !== "" && jurisdiction !== "全國" && jurisdiction !== "立法院") {
      candidates.push({ label: "改查各縣市", question: `各縣市議會議員有哪些${keyword}相關的警察局質詢？` });
    }
    if (kind !== "ly_bill" && kind !== "ly_interp") {
      candidates.push({ label: "立法院議案", question: `立法院有哪些和${keyword}相關的議案？` });
    }
    if (kind !== "police_press_release") {
      candidates.push({ label: "警政署新聞稿", question: `警政署有哪些和${keyword}相關的新聞稿？` });
    }
  }
  const asked = new Set();
  if (typeof question === "string") asked.add(question.trim());
  if (typeof data.standalone_question === "string") asked.add(data.standalone_question.trim());
  const seen = new Set();
  const suggestions = [];
  for (const candidate of candidates) {
    if (asked.has(candidate.question) || seen.has(candidate.question)) continue;
    seen.add(candidate.question);
    suggestions.push({ label: candidate.label, question: candidate.question });
    if (suggestions.length === 3) break;
  }
  return suggestions;
}

export function chatShowsSuggestions(turns, index) {
  if (!Array.isArray(turns)) return false;
  if (!Number.isInteger(index) || index < 0 || index >= turns.length) return false;
  if (index !== turns.length - 1) return false;
  const turn = turns[index];
  if (turn === null || typeof turn !== "object" || turn.status !== "done") return false;
  return true;
}
