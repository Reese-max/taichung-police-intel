export const REPLY_GAP_PREFIX = "本頁議會目錄紀錄沒有答復內容：";
export const REPLY_GAP_NOTE = "本站只收這些紀錄的日期、議員與標題，未收錄其答復內容，查不到是否已答復；請以各紀錄官方連結查證原文。";
export const REPLY_GAP_KINDS = Object.freeze(["council_transcript", "council_written_interpellation"]);
export const TPE_REPLY_LINK_PREFIX = "臺北市書面質詢的官方答復連結：";
export const TPE_REPLY_LINK_NOTE = "未見答復連結不代表市府未答復，可能尚未刊登或本站未及同步；答復內容請以各紀錄官方連結查證原文。";
const TPE_GAZETTE_URL = "https://gaz.tcc.gov.tw/";
const TPE_REPLY_URL = TPE_GAZETTE_URL + "pdf/docReply.html?rid=";

const POLICE_STATEMENT_RE = /(?:警察局|警局|局長|警方|本局|分局長|警政署|署長)(?:(?!議員)[^，。？?！!]){0,20}?(?:說了|說過|講了|講過|怎麼講|如何講|表示|立場|態度)/;
const COUNCILOR_STATEMENT_RE = /議員[^，。？?！!]{0,20}?(?:說了|說過|講了|講過|表示)/;

export function asksAboutReply(question) {
  if (typeof question !== "string") return false;
  const text = question.replace(/\s+/g, "");
  if (/答復|答覆|回覆|回復|回應|回答|怎麼答|如何答|怎麼回(?!事)|如何回|(?:沒有?|未)[答回](?![來去家頭])|答詢|(?:怎麼|如何)說(?:明)?(?!服)/.test(text)) return true;
  if (COUNCILOR_STATEMENT_RE.test(text)) return false;
  return POLICE_STATEMENT_RE.test(text);
}

export function isTpeGazetteWrittenInterpellation(record) {
  if (record === null || typeof record !== "object") return false;
  return record.kind === "council_written_interpellation" && record.jurisdiction === "臺北市"
    && typeof record.official_url === "string" && record.official_url.startsWith(TPE_GAZETTE_URL);
}

export function councilCatalogReplyGapSentence(records, question) {
  if (!asksAboutReply(question) || !Array.isArray(records)) return null;
  const seen = new Set();
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    if (!Number.isSafeInteger(record.id) || !REPLY_GAP_KINDS.includes(record.kind) || seen.has(record.id)) continue;
    if (isTpeGazetteWrittenInterpellation(record)) continue;
    seen.add(record.id);
    eligible.push(record);
  }
  if (eligible.length === 0) return null;
  const groups = new Map();
  for (const record of eligible) {
    const name = typeof record.jurisdiction === "string" && record.jurisdiction.trim() ? record.jurisdiction.trim() : "未標示轄區";
    const group = groups.get(name) ?? { name, count: 0 };
    group.count++;
    groups.set(name, group);
  }
  const ordered = [...groups.values()].sort((a, b) => b.count - a.count);
  return {
    text: REPLY_GAP_PREFIX + ordered.map(group => `${group.name} ${group.count} 筆`).join("、") + `，共 ${eligible.length} 筆。` + REPLY_GAP_NOTE,
    record_ids: eligible.map(record => record.id),
  };
}

export function tpeDqReplyLinkSentence(records, question, options = {}) {
  if (!asksAboutReply(question) || !Array.isArray(records)) return null;
  const councilor = typeof options?.councilor === "string" ? options.councilor.trim() : "";
  const qaByUrl = new Map();
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    if (!Number.isSafeInteger(record.id) || record.kind !== "council_qa"
      || record.jurisdiction !== "臺北市" || typeof record.official_url !== "string"
      || !record.official_url.startsWith(TPE_REPLY_URL) || qaByUrl.has(record.official_url)) continue;
    qaByUrl.set(record.official_url, record.id);
  }
  const seen = new Set();
  let eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    if (!Number.isSafeInteger(record.id) || record.kind !== "council_written_interpellation"
      || record.jurisdiction !== "臺北市" || typeof record.official_url !== "string"
      || !record.official_url.startsWith(TPE_GAZETTE_URL) || seen.has(record.id)) continue;
    seen.add(record.id);
    eligible.push(record);
  }
  if (eligible.length === 0) return null;
  let scopeText = "";
  if (councilor !== "") {
    const own = eligible.filter(record => typeof record?.proposer === "string" && record.proposer.includes(councilor));
    if (own.length > 0) {
      eligible = own;
      scopeText = `只計${councilor}議員，`;
    }
  }
  const dated = [], undated = [];
  let withLink = 0, withExcerpt = 0;
  const excerptIds = [];
  for (const record of eligible) {
    if (record.official_url.startsWith(TPE_REPLY_URL)) {
      if (qaByUrl.has(record.official_url)) {
        withExcerpt++;
        const qaId = qaByUrl.get(record.official_url);
        if (!excerptIds.includes(qaId)) excerptIds.push(qaId);
      } else {
        withLink++;
      }
      continue;
    }
    (typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date) ? dated : undated).push(record);
  }
  const noLink = dated.length + undated.length;
  dated.sort((a, b) => {
    const da = a.event_date.slice(0, 10), db = b.event_date.slice(0, 10);
    return da === db ? 0 : da < db ? 1 : -1;
  });
  const items = [...dated, ...undated].slice(0, 3).map(record => {
    const date = typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date) ? record.event_date.slice(0, 10) : "日期未標示";
    const proposer = typeof record.proposer === "string" && record.proposer.trim() ? ` ${record.proposer.trim()}議員` : "";
    const title = typeof record.title === "string" ? record.title.trim() : "";
    const chars = Array.from(title);
    const label = title === "" ? "（無標題）" : chars.length > 120 ? chars.slice(0, 120).join("") + "…" : title;
    return `${date}${proposer}「${label}」`;
  });
  const recordIds = eligible.map(record => record.id);
  for (const qaId of excerptIds) {
    if (!recordIds.includes(qaId)) recordIds.push(qaId);
  }
  return {
    text: TPE_REPLY_LINK_PREFIX + scopeText + `本頁 ${eligible.length} 筆中，`
      + (withExcerpt > 0 ? `${withExcerpt} 筆本站已收錄警察局答復摘錄（見對應的質詢問答紀錄）、` : "")
      + `${withLink} 筆官方頁面已附答復連結（本站未收錄答復內容）、${noLink} 筆同步時官方頁面未見答復連結`
      + (noLink > 0 ? `，依日期由新到舊列前 ${items.length} 筆：` + items.join("；") : "") + "。" + TPE_REPLY_LINK_NOTE,
    record_ids: recordIds,
  };
}

export function replyStatusLabel(record) {
  if (record === null || typeof record !== "object" || Array.isArray(record)) return "";
  if (record.kind === "council_written_interpellation" && record.jurisdiction === "臺北市"
    && typeof record.official_url === "string" && record.official_url.startsWith(TPE_REPLY_URL)) {
    return "官方頁面已附答復連結（本站未收錄答復內容）";
  }
  if (record.kind === "council_written_interpellation" && record.jurisdiction === "臺北市"
    && typeof record.official_url === "string" && record.official_url.startsWith(TPE_GAZETTE_URL)) {
    return "同步時官方頁面未見答復連結（不代表市府未答復）";
  }
  if (REPLY_GAP_KINDS.includes(record.kind)) return "本站未收錄答復內容";
  return "";
}

export function asksPendingReply(question) {
  if (typeof question !== "string") return false;
  const text = question.replace(/\s+/g, "");
  return asksAboutReply(question) && /查不到|找不到|沒有|尚未|還沒|未見|未答|未回/.test(text);
}

export function promoteReplyGapSentences(sentences, question) {
  if (!Array.isArray(sentences) || sentences.length <= 1 || !asksPendingReply(question)) return sentences;
  let linkIndex = -1, gapIndex = -1;
  for (let i = 1; i < sentences.length; i++) {
    const sentence = sentences[i];
    if (sentence === null || typeof sentence !== "object" || typeof sentence.text !== "string") continue;
    if (linkIndex === -1 && sentence.text.startsWith(TPE_REPLY_LINK_PREFIX)) linkIndex = i;
    else if (gapIndex === -1 && sentence.text.startsWith(REPLY_GAP_PREFIX)) gapIndex = i;
  }
  if (linkIndex === -1 && gapIndex === -1) return sentences;
  const out = [sentences[0]];
  if (linkIndex !== -1) out.push(sentences[linkIndex]);
  if (gapIndex !== -1) out.push(sentences[gapIndex]);
  for (let i = 1; i < sentences.length; i++) {
    if (i !== linkIndex && i !== gapIndex) out.push(sentences[i]);
  }
  return out;
}

export function pendingReplyLeadSentence(records, question) {
  if (!asksPendingReply(question) || !Array.isArray(records)) return null;
  const seen = new Set();
  const eligible = [];
  for (const record of records) {
    if (!isTpeGazetteWrittenInterpellation(record) || !Number.isSafeInteger(record.id) || seen.has(record.id)) continue;
    seen.add(record.id);
    eligible.push(record);
  }
  if (eligible.length === 0) return null;
  const pending = eligible.filter(record => !record.official_url.startsWith(TPE_REPLY_URL));
  if (pending.length === 0) {
    return {
      text: `本頁 ${eligible.length} 筆臺北市書面質詢都已在官方頁面附答復連結（本站未收錄答復內容）。`,
      record_ids: eligible.map(record => record.id),
    };
  }
  const date = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : "";
  const shown = [...pending].sort((a, b) => date(b).localeCompare(date(a))).slice(0, 3);
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const who = record => {
    const raw = typeof record.proposer === "string" ? record.proposer.trim() : "";
    const name = raw.endsWith("議員") ? raw.slice(0, -2) : raw;
    return name === "" ? "" : ` ${Array.from(name).slice(0, 20).join("")}議員`;
  };
  const item = (record, limit) => {
    const title = cut(typeof record.title === "string" ? record.title : "", limit);
    return `${date(record) || "日期未標示"}${who(record)}「${title === "" ? "（無標題）" : title}」`;
  };
  const build = limit => `本頁 ${eligible.length} 筆臺北市書面質詢中，有 ${pending.length} 筆同步時官方頁面未見答復連結，最新的是：${shown.map(record => item(record, limit)).join("；")}。`;
  const text = build(30);
  const full = build(120);
  const record_ids = shown.map(record => record.id);
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function pendingQaReplyLeadSentence(records, question) {
  if (!asksPendingReply(question) || !Array.isArray(records)) return null;
  const seen = new Set();
  const eligible = [];
  for (const record of records) {
    if (record === null || typeof record !== "object") continue;
    if (!Number.isSafeInteger(record.id) || record.kind !== "council_qa" || seen.has(record.id)) continue;
    seen.add(record.id);
    eligible.push(record);
  }
  if (eligible.length === 0) return null;
  const namesOf = record => {
    if (typeof record.proposer !== "string") return [];
    return record.proposer.split(/[、，,；;\s]+/)
      .map(part => part.endsWith("議員") ? part.slice(0, -2) : part)
      .filter(part => /^[\p{Script=Han}]{2,5}$/u.test(part));
  };
  const compact = question.replace(/\s+/g, "");
  let councilor = "";
  for (const record of eligible) {
    const found = namesOf(record).find(name => compact.includes(name));
    if (found !== undefined) {
      councilor = found;
      break;
    }
  }
  const pool = councilor === "" ? eligible : eligible.filter(record => namesOf(record).includes(councilor));
  const head = councilor === ""
    ? `本頁 ${pool.length} 筆議會質詢問答`
    : `${councilor}議員在本頁的 ${pool.length} 筆議會質詢問答`;
  const pending = pool.filter(record => typeof record.outcome !== "string" || record.outcome.trim() === "");
  if (pending.length === 0) {
    return {
      text: `${head}都已收錄警察局答復摘錄。`,
      record_ids: pool.slice(0, 5).map(record => record.id),
    };
  }
  const date = record => typeof record.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(record.event_date)
    ? record.event_date.slice(0, 10) : "";
  const shown = [...pending].sort((a, b) => date(b).localeCompare(date(a))).slice(0, 3);
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const who = record => {
    const raw = typeof record.proposer === "string" ? record.proposer.trim() : "";
    const name = raw.endsWith("議員") ? raw.slice(0, -2) : raw;
    return name === "" ? "" : ` ${Array.from(name).slice(0, 20).join("")}議員`;
  };
  const item = (record, limit) => {
    const title = cut(typeof record.title === "string" ? record.title : "", limit);
    return `${date(record) || "日期未標示"}${who(record)}「${title === "" ? "（無標題）" : title}」`;
  };
  const build = limit => `${head}中，有 ${pending.length} 筆本站查不到警察局答復摘錄（不代表警察局未答復），最新的是：${shown.map(record => item(record, limit)).join("；")}。`;
  const text = build(30);
  const full = build(120);
  const record_ids = shown.map(record => record.id);
  return full === text ? { text, record_ids } : { text, source_text: full, record_ids };
}

export function applyPendingReplyLead(sentences, records, question) {
  if (!Array.isArray(sentences)) return sentences;
  const lead = pendingReplyLeadSentence(records, question) ?? pendingQaReplyLeadSentence(records, question);
  if (lead === null) return sentences;
  const first = sentences[0]?.text;
  if (typeof first === "string" && (first.startsWith("本頁有 ") || first.startsWith("相關紀錄"))) {
    return [lead, ...sentences.slice(1)];
  }
  return [lead, ...sentences];
}
