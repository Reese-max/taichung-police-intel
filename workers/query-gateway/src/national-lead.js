import { asksAboutReply } from "./national-reply-gap.js";
import { replyChangeLeadSentence } from "./national-reply-change-lead.js";
import { figuresLeadSentence, noFiguresLeadSentence } from "./national-figures-lead.js";

// Mirrors CHAT_INTENT_LEAD_PREFIXES in apps/web/lib/national-chat.js, in the same order.
export const INTENT_LEAD_PREFIXES = Object.freeze([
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

export function leadIntentSentence(sentences) {
  if (!Array.isArray(sentences) || sentences.length < 2) return sentences;
  const first = sentences[0]?.text;
  if (typeof first !== "string" || (!first.startsWith("共找到 ") && !first.startsWith("本頁列出 "))) return sentences;
  const second = sentences[1]?.text;
  if (typeof second === "string" && INTENT_LEAD_PREFIXES.some(prefix => second.startsWith(prefix))) {
    return [sentences[1], sentences[0], ...sentences.slice(2)];
  }
  return sentences;
}

export function asksHowPoliceAnswered(question) {
  return typeof question === "string" && asksAboutReply(question)
    && !/查不到|還沒|尚未|沒有?[答回]|未[答回]|不明確|沒有明確/.test(question.replace(/\s+/g, ""));
}

// Bill records carry only a review result in outcome, never the police bureau's explanation.
export function billReplyGapLeadSentence(records, question) {
  if (!asksHowPoliceAnswered(question) || !Array.isArray(records)) return null;
  if (records.some(row => row?.kind === "council_qa" && typeof row.outcome === "string" && row.outcome.trim())) return null;
  const eligible = records.filter(row => row !== null && typeof row === "object"
    && Number.isSafeInteger(row.id) && ["bill", "bill_gov", "bill_other"].includes(row.kind)
    && typeof row.outcome === "string" && row.outcome.trim());
  if (!eligible.length) return null;
  const dateOf = row => typeof row.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.event_date) ? row.event_date.slice(0, 10) : "";
  const record = [...eligible].sort((a, b) => dateOf(b).localeCompare(dateOf(a)))[0];
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const date = dateOf(record);
  const sentence = limit => {
    const title = cut(typeof record.title === "string" ? record.title : "", limit);
    const outcome = cut(record.outcome, limit);
    return `本頁 ${eligible.length} 筆議會議案紀錄只收審查結果，未收錄警察局對這些議案的說明或答復內容；最近一筆是 ${date || "日期未標示"}${title ? `「${title}」` : ""}，結果「${outcome}」。`;
  };
  const text = sentence(30);
  const full = sentence(120);
  return full === text ? { text, record_ids: [record.id] } : { text, source_text: full, record_ids: [record.id] };
}

// Lead with an actual record; totals and query adjustments are supporting context.
export function leadTemplateAnswer(sentences, records, caveats = [], filters = {}, question = "") {
  const list = records.filter(row => Number.isSafeInteger(row?.id));
  if (!list.length) return sentences;
  const qa = list.filter(row => row.kind === "council_qa");
  const bills = list.filter(row => ["bill", "bill_gov", "bill_other", "ly_bill"].includes(row.kind));
  const written = list.filter(row => row.kind === "council_written_interpellation");
  const names = [...new Set(qa.flatMap(row => typeof row.proposer === "string" ? row.proposer.split(/[、，,；;\s]+/) : [])
    .map(name => name.replace(/議員$/, "")).filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name)))];
  const short = (value, limit) => {
    const chars = Array.from((typeof value === "string" ? value : "").replace(/[「」\r\n。！？]/g, " ").replace(/\s+/g, " ").trim());
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const dates = qa.map(row => typeof row.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.event_date) ? row.event_date.slice(0, 10) : "").filter(Boolean).sort();
  const keyword = typeof filters?.q === "string" ? filters.q.trim() : "";
  const topic = keyword && Array.from(keyword).length <= 10 && !/[「」。！？\r\n]/.test(keyword) && qa.every(row => typeof row.title === "string" && row.title.includes(keyword)) ? `「${keyword}」` : "";
  const qaText = qa.length ? `本頁有 ${qa.length} 筆議會${topic}質詢問答${names.length ? `，至少 ${names.length} 位提問議員包括${names.slice(0, 3).join("、")}` : ""}${dates.length ? `，所列有日期紀錄最近為 ${dates.at(-1)}` : ""}` : "";
  const titles = [...new Set(bills.map(row => short(row.title, 24)).filter(Boolean))];
  const billText = bills.length ? `本頁有 ${bills.length} 筆議案${titles.length ? `，包括「${titles.slice(0, 2).join("」、「")}」` : ""}` : "";
  const writtenDate = row => typeof row.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.event_date) ? row.event_date.slice(0, 10) : "";
  const writtenNamesOf = row => typeof row.proposer === "string"
    ? row.proposer.split(/[、，,；;\s]+/).map(name => name.replace(/議員$/, "")).filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name))
    : [];
  const writtenNewest = [...written].sort((a, b) => writtenDate(b).localeCompare(writtenDate(a)))[0];
  const writtenFirst = typeof writtenNewest?.proposer === "string" ? (writtenNewest.proposer.split(/[、，,；;\s]+/)[0] || "").replace(/議員$/, "") : "";
  const writtenName = /^[\p{Script=Han}]{2,5}$/u.test(writtenFirst) ? writtenFirst : "";
  const writtenTitle = writtenNewest ? short(writtenNewest.title, 24) : "";
  const writtenCompact = typeof question === "string" ? question.replace(/\s+/g, "") : "";
  const writtenCouncilor = writtenCompact ? [...new Set(written.flatMap(writtenNamesOf))].find(name => writtenCompact.includes(name)) : "";
  const writtenScoped = writtenCouncilor ? written.filter(row => writtenNamesOf(row).includes(writtenCouncilor)) : [];
  let writtenText = "";
  if (!qa.length && !bills.length && written.length) {
    if (writtenScoped.length) {
      const scopedNewest = [...writtenScoped].sort((a, b) => writtenDate(b).localeCompare(writtenDate(a)))[0];
      const scopedTitle = short(scopedNewest.title, 24);
      writtenText = `本頁有 ${writtenScoped.length} 筆${writtenCouncilor}議員的書面質詢，最近一筆是 ${writtenDate(scopedNewest) || "日期未標示"}${scopedTitle ? `「${scopedTitle}」` : ""}`;
    } else {
      writtenText = `本頁有 ${written.length} 筆議員書面質詢，最近一筆是 ${writtenDate(writtenNewest) || "日期未標示"}${writtenName ? ` ${writtenName}議員` : ""}${writtenTitle ? `「${writtenTitle}」` : ""}`;
    }
  }
  const firstTitle = short(list.find(row => typeof row.title === "string" && row.title.trim())?.title, 39);
  let text = qaText && billText ? `${qaText}；另有 ${bills.length} 筆議案` : qaText || billText || writtenText || (firstTitle ? `相關紀錄包括「${firstTitle}」` : "相關紀錄未標示標題");
  if ((qaText || billText) && Array.from(text).length > 79) text = qaText && billText ? `本頁有 ${qa.length} 筆議會質詢問答及 ${bills.length} 筆議案${titles.length ? `，包括「${titles[0]}」` : ""}` : (qaText ? `本頁有 ${qa.length} 筆議會質詢問答${names.length ? `，至少 ${names.length} 位提問議員包括${names.slice(0, 3).join("、")}` : ""}` : `本頁有 ${bills.length} 筆議案${titles.length ? `，包括「${titles[0]}」` : ""}`);
  let lead = { text: text + "。", record_ids: writtenScoped.length && text === writtenText ? writtenScoped.map(row => row.id) : list.map(row => row.id) };
  let replyLead = null;
  let askedNote = null;
  if (asksHowPoliceAnswered(question)) {
    const dateOf = row => typeof row.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.event_date) ? row.event_date.slice(0, 10) : "";
    const replied = qa.filter(row => typeof row.outcome === "string" && row.outcome.trim());
    const namesOf = row => typeof row.proposer === "string"
      ? row.proposer.split(/[、，,；;\s]+/).map(name => name.replace(/議員$/, "")).filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name))
      : [];
    const compact = question.replace(/\s+/g, "");
    const councilor = replied.flatMap(namesOf).find(name => compact.includes(name));
    const askedName = qa.flatMap(namesOf).find(name => compact.includes(name));
    let pool = replied;
    if (councilor) {
      const scoped = replied.filter(row => namesOf(row).includes(councilor));
      if (scoped.length) pool = scoped;
    }
    const terms = keyword && Array.from(keyword).length <= 10 && !/[「」。！？\r\n]/.test(keyword)
      ? keyword.split(/\s+/).filter(Boolean)
      : [];
    if (terms.length) {
      const topical = pool.filter(row => typeof row.title === "string" && terms.every(term => row.title.includes(term)));
      if (topical.length) pool = topical;
    }
    const record = [...pool].sort((a, b) => dateOf(b).localeCompare(dateOf(a)))[0];
    if (record) {
      const cut = (value, limit) => {
        const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
        return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
      };
      const who = typeof record.authority === "string" && record.authority.trim() || "警察局";
      const date = dateOf(record) || "日期未標示";
      const name = cut(typeof record.proposer === "string" ? record.proposer.trim().replace(/議員$/, "") : "", 20);
      const sentence = (titleLimit, quoteLimit) => {
        const quote = cut(record.outcome, quoteLimit);
        const title = cut(typeof record.title === "string" ? record.title : "", titleLimit);
        return title ? `${who}最近一次答復在 ${date}，${name ? `${name}議員問` : "被問到"}「${title}」時答「${quote}」。`
          : `${who}最近一次答復在 ${date}，答「${quote}」。`;
      };
      text = sentence(20, 40);
      const full = sentence(60, 120);
      lead = full === text ? { text, record_ids: [record.id] } : { text, source_text: full, record_ids: [record.id] };
      replyLead = lead;
      if (askedName !== undefined && !replied.some(row => namesOf(row).includes(askedName))) {
        const asked = qa.filter(row => namesOf(row).includes(askedName));
        askedNote = {
          text: `${askedName}議員在本頁的 ${asked.length} 筆質詢問答都沒有警察局答復摘錄，以上答復來自其他議員的質詢。`,
          record_ids: asked.map(row => row.id).slice(0, 5),
        };
      }
    } else {
      const gap = billReplyGapLeadSentence(list, question);
      if (gap !== null) lead = gap;
    }
  }
  const figuresLead = figuresLeadSentence(list, question);
  if (figuresLead !== null) lead = figuresLead;
  else {
    const noFiguresLead = noFiguresLeadSentence(list, question);
    if (noFiguresLead !== null) lead = noFiguresLead;
  }
  const change = replyChangeLeadSentence(list, question, keyword);
  if (change !== null) lead = change;
  const content = sentences.findIndex(sentence => !caveats.includes(sentence) && sentence.record_ids?.length > 0
    && !/^(共找到 |本頁列出 |在 .*期間查不到|在 .*之後查不到|在 .*之前查不到|查詢條件：)/.test(sentence.text));
  sentences = sentences.map((sentence, index) => {
    if (index !== content && !sentence.text?.startsWith("質詢問答（")) return sentence;
    const text = sentence.text.replace(/「([^」]*)」/g, (quote, text) => {
        const chars = Array.from(text);
        return chars.length > 40 ? `「${chars.slice(0, 39).join("")}…」` : quote;
      });
    return text === sentence.text ? sentence : { ...sentence, text, source_text: sentence.text };
  });
  const note = askedNote !== null && lead === replyLead ? askedNote : null;
  if (content < 0) return note === null ? [lead, ...sentences] : [lead, note, ...sentences];
  const rest = [...sentences.slice(0, content), ...sentences.slice(content + 1)];
  return note === null ? [lead, sentences[content], ...rest] : [lead, note, sentences[content], ...rest];
}

// Earlier replies on the same topic, mirroring the reply-lead pool so sorted[0] is the lead's record.
function earlierReplies(records, question, filters = {}) {
  if (!Array.isArray(records) || !asksHowPoliceAnswered(question)) return null;
  const compact = question.replace(/\s+/g, "");
  if (/一致|前後|改口|變化|改變|數字|時程|進度/.test(compact)) return null;
  const replied = records.filter(record => record !== null && typeof record === "object"
    && Number.isSafeInteger(record.id) && record.kind === "council_qa"
    && typeof record.outcome === "string" && record.outcome.trim() !== "");
  const namesOf = row => typeof row.proposer === "string"
    ? row.proposer.split(/[、，,；;\s]+/).map(name => name.replace(/議員$/, "")).filter(name => /^[\p{Script=Han}]{2,5}$/u.test(name))
    : [];
  const councilor = replied.flatMap(namesOf).find(name => compact.includes(name));
  let pool = replied;
  if (councilor) {
    const scoped = replied.filter(row => namesOf(row).includes(councilor));
    if (scoped.length) pool = scoped;
  }
  const keyword = typeof filters?.q === "string" ? filters.q.trim() : "";
  const terms = keyword && Array.from(keyword).length <= 10 && !/[「」。！？\r\n]/.test(keyword)
    ? keyword.split(/\s+/).filter(Boolean)
    : [];
  if (terms.length) {
    const topical = pool.filter(row => typeof row.title === "string" && terms.every(term => row.title.includes(term)));
    if (topical.length) pool = topical;
  }
  const dateOf = row => typeof row.event_date === "string" && /^\d{4}-\d{2}-\d{2}/.test(row.event_date) ? row.event_date.slice(0, 10) : "";
  const sorted = [...pool].sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
  const leadRecord = sorted[0];
  if (!leadRecord) return null;
  const seen = new Set([leadRecord.outcome.trim()]);
  const picks = [];
  for (const row of sorted.slice(1)) {
    if (picks.length >= 2) break;
    if (seen.has(row.outcome.trim())) continue;
    seen.add(row.outcome.trim());
    picks.push(row);
  }
  if (!picks.length) return null;
  const cut = (value, limit) => {
    const chars = Array.from(value.trim().split(/[「」\r\n]/, 1)[0]);
    return chars.length > limit ? chars.slice(0, limit - 1).join("") + "…" : chars.join("");
  };
  const item = (row, titleLimit, quoteLimit) => {
    const date = dateOf(row) || "日期未標示";
    const name = cut(typeof row.proposer === "string" ? row.proposer.trim().replace(/議員$/, "") : "", 20);
    const title = cut(typeof row.title === "string" ? row.title : "", titleLimit);
    const quote = cut(row.outcome, quoteLimit);
    return title ? `${date} ${name ? `${name}議員問` : "被問到"}「${title}」時答「${quote}」` : `${date} 答「${quote}」`;
  };
  const text = "較早的答復還有：" + picks.map(row => item(row, 20, 40)).join("；") + "。";
  const full = "較早的答復還有：" + picks.map(row => item(row, 60, 120)).join("；") + "。";
  const record_ids = picks.map(row => row.id);
  return { sentence: full === text ? { text, record_ids } : { text, source_text: full, record_ids }, leadRecord };
}

export function earlierRepliesSentence(records, question, filters = {}) {
  return earlierReplies(records, question, filters)?.sentence ?? null;
}

export function applyEarlierReplies(sentences, records, question, filters = {}) {
  if (!Array.isArray(sentences)) return sentences;
  const result = earlierReplies(records, question, filters);
  if (result === null) return sentences;
  const index = sentences.findIndex(sentence => typeof sentence?.text === "string"
    && sentence.text.includes("最近一次答復在 ")
    && Array.isArray(sentence.record_ids) && sentence.record_ids.length === 1 && sentence.record_ids[0] === result.leadRecord.id);
  if (index < 0) return sentences;
  return [...sentences.slice(0, index + 1), result.sentence, ...sentences.slice(index + 1)];
}
