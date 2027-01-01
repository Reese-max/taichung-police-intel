// Splits replies that contain commitment phrases into open commitments
// (future), already-delivered ones (done) and undecidable ones (unclear),
// so follow-up lists can keep only what the police still owe.

const DELIVERED_RE = /(?<!是否|如果|若)(?:已經|已|業已|業經)(?:有|都|全部|全數|先|陸續|再|正式)*(?:送(?!醫|辦|驗|鑑|法)|提供|交(?!通)|寄|函|回復|回覆|回報|答復|答覆|補送|報告)|(?<!是否|如果|若)(?:已經|已|業已)(?:將|把|在|於).{0,20}?(?:送(?!醫|辦|驗|鑑|法)|提供|交給|交付|寄|函)|(?<!沒|未|會|是否|能否|可否)有(?:再|先)?(?:送(?:到|給|過|件|交|達|去)|提供(?:給|過|到|議員|了)|交給|寄給)|(?:送|寄|交)(?:過去|出去|到|出)了/;
const COMPLETED_RE = /(?<!是否|如果|若)(?:已經|已|業已)(?:有|都|全部|全數|陸續|持續|積極|再|大幅)*(?:完成|辦理|辦結|改善|加強|改進|強化|增設|修復)/;
const FUTURE_RE = /會後(?!已|有)|(?<!已|已經|業已)將(?!近|軍)|(?<!不|議|委員|協|大)會(?:在|於|再|將|把|以|用|請|儘快|儘速)?(?:提供|補|送|給|寄|向|回復|回覆|答復|改善|加強|改進|強化|增設|持續|積極)|(?<!不|沒|已|有)再(?:提供|補|送|給|寄|向|以|用)|另行|另外|預計|馬上|儘速|儘快|盡速|盡快|送市府研究|研究辦理|(?<!已|已經)(?:持續(?:加強|強化|改善)|積極改善)/;

const SENTENCE_SPLIT = /[。！？；!?;]/;
const CLAUSE_SPLIT = /[，,]/;
const PENDING_RES = [
  /彙辦中/,
  /(?:俟|(?<![期招接對優等不交])待).{0,30}[後再即另].{0,12}(?:回復|回覆|答復|答覆|函復|函覆|提供|說明|報告)/,
  /(?:另案|另行|後續)再?(?:回復|回覆|答復|答覆|函復|函覆)/,
];

const INQUIRY_VERBS = "了解|瞭解|確認|查證|查明|研究|研議|評估|討論|會勘|彙整";
const REPORT_VERBS = "回報|回復|回覆|答復|答覆";
// 「再了解後回報」與「會再研議」兩族：查過或研議後欠議員一個答復。
// marker 候選以再/會/將起頭，套用會、再的名詞與否定擋字；
// inquiry 候選以查證動詞起頭，擋下「經了解」「據了解」這種敘述句。
const TRACKED_RES = [
  { source: `(?:再|會|將)(?:再|去|來|進一步)*(?:${INQUIRY_VERBS}).{0,15}?(?:${REPORT_VERBS})`, marker: true },
  { source: `(?:${INQUIRY_VERBS})(?:之後|以後|後|一下|清楚)再.{0,8}?(?:${REPORT_VERBS}|報告|說明|提供)`, inquiry: true },
  { source: "會後.{0,6}?回報", marker: true },
  { source: "(?:會|將|再)(?:向|跟|給|和)(?:議員|貴會|委員|您)回報", marker: true },
  { source: "(?:會|將|再)(?:再|來|持續|進一步|積極|審慎)*(?:研議|研究(?!所|生|員|報告)|規劃)", marker: true },
];
const GUARD_RE = /已|業經|曾|剛|不會|無法|沒有|未/;
const HUI_BLOCKERS = "不議員協大社機工公";

// A reply that is still being prepared (「彙辦中」「俟彙整後回復」「另案函復」)
// means the bureau still owes the councilor something; already-delivered
// clauses before it do not close it, a delivered clause after it does.
export function pendingReplyMatch(outcome) {
  if (typeof outcome !== "string") return null;
  const compact = outcome.replace(/\s+/g, "");
  if (compact === "") return null;
  for (const sentence of compact.split(SENTENCE_SPLIT)) {
    if (sentence === "") continue;
    const clauses = [];
    let pos = 0;
    for (const text of sentence.split(CLAUSE_SPLIT)) {
      clauses.push({ text, start: pos, end: pos + text.length });
      pos += text.length + 1;
    }
    const candidates = [];
    // 逐一位置掃描：被擋掉的候選仍讓出內部起點，後面的候選補得上。
    const collectMatches = (source, flags = {}) => {
      const re = new RegExp(source, "g");
      let match;
      while ((match = re.exec(sentence)) !== null) {
        candidates.push({ index: match.index, text: match[0], ...flags });
        re.lastIndex = match.index + 1;
      }
    };
    for (const re of PENDING_RES) collectMatches(re.source);
    for (const { source, marker = false, inquiry = false } of TRACKED_RES) {
      collectMatches(source, { marker, inquiry });
    }
    candidates.sort((a, b) => a.index - b.index);
    for (const candidate of candidates) {
      const index = clauses.findIndex(clause => candidate.index >= clause.start && candidate.index < clause.end);
      if (candidate.marker === true || candidate.inquiry === true) {
        const before = index === -1 ? "" : clauses[index].text.slice(0, candidate.index - clauses[index].start);
        const prev = candidate.index > 0 ? sentence[candidate.index - 1] : "";
        if (GUARD_RE.test(before) || GUARD_RE.test(candidate.text)) continue;
        if (candidate.marker === true
          && ((candidate.text[0] === "會" && prev !== "" && HUI_BLOCKERS.includes(prev))
            || (candidate.text[0] === "再" && (prev === "一" || prev === "不")))) continue;
        if (candidate.inquiry === true && (prev === "經" || prev === "據")) continue;
      } else if (/已|業經/.test(candidate.text)) continue;
      const delivered = index !== -1 && clauses.slice(index + 1).some(clause => DELIVERED_RE.test(clause.text));
      if (!delivered) return candidate.text;
    }
  }
  return null;
}

export function classifyTracked(outcome, phrases) {
  const base = classifyCommitment(outcome, phrases);
  const pending = pendingReplyMatch(outcome);
  if (pending === null) return base;
  if (base !== null && base.kind === "future") return { kind: "future", phrases: [...base.phrases, pending] };
  return { kind: "future", phrases: [pending] };
}

export function classifyCommitment(outcome, phrases) {
  if (typeof outcome !== "string" || !Array.isArray(phrases)) return null;
  const compact = outcome.replace(/\s+/g, "");
  if (compact === "") return null;
  const matched = phrases.filter(phrase => typeof phrase === "string" && phrase !== "" && compact.includes(phrase));
  if (matched.length === 0) return null;

  // Clauses keep absolute offsets in compact so phrase occurrences map to them;
  // prev/next only link clauses inside the same sentence.
  const clauses = [];
  let sentenceStart = 0;
  for (let i = 0; i <= compact.length; i++) {
    if (i < compact.length && !SENTENCE_SPLIT.test(compact[i])) continue;
    let clauseStart = sentenceStart;
    const local = compact.slice(sentenceStart, i).split(CLAUSE_SPLIT).map(text => {
      const clause = { text, start: clauseStart, end: clauseStart + text.length, prev: null, next: null };
      clauseStart = clause.end + 1;
      return clause;
    });
    for (let j = 0; j < local.length; j++) {
      local[j].prev = j === 0 ? null : local[j - 1];
      local[j].next = j === local.length - 1 ? null : local[j + 1];
    }
    clauses.push(...local);
    sentenceStart = i + 1;
  }
  for (const clause of clauses) {
    clause.delivered = DELIVERED_RE.test(clause.text);
    clause.done = clause.delivered || COMPLETED_RE.test(clause.text);
    clause.future = FUTURE_RE.test(clause.text);
  }
  const clauseAt = index => clauses.find(clause => index >= clause.start && index < clause.end) ?? null;
  const kindOf = clause => {
    if (clause.done) return clause.future ? "unclear" : "done";
    if (clause.future) {
      return clause.next !== null && clause.next.delivered && !clause.next.future ? "unclear" : "future";
    }
    return (clause.prev !== null && clause.prev.delivered && !clause.prev.future)
      || (clause.next !== null && clause.next.delivered && !clause.next.future)
      ? "done" : "unclear";
  };

  const kindsByPhrase = new Map();
  for (const phrase of matched) {
    const kinds = [];
    let index = compact.indexOf(phrase);
    while (index !== -1) {
      const clause = clauseAt(index);
      if (clause !== null) kinds.push(kindOf(clause));
      index = compact.indexOf(phrase, index + 1);
    }
    kindsByPhrase.set(phrase, kinds);
  }
  let future = false, unclear = false;
  for (const kinds of kindsByPhrase.values()) {
    for (const kind of kinds) {
      if (kind === "future") future = true;
      else if (kind === "unclear") unclear = true;
    }
  }
  const kind = future ? "future" : unclear ? "unclear" : "done";
  const kept = kind === "future"
    ? matched.filter(phrase => !kindsByPhrase.get(phrase).every(k => k === "done"))
    : matched;
  return { kind, phrases: kept };
}

export function excludedCommitmentNote(done, unclear) {
  const donePart = done > 0 ? `另有 ${done} 筆是已送出或已辦理的說明` : "";
  const unclearPart = unclear > 0 ? `${unclear} 筆無法判定是否為承諾` : "";
  if (donePart === "" && unclearPart === "") return "";
  if (donePart === "") return `另有 ${unclearPart}，未列入待追蹤。`;
  if (unclearPart === "") return `${donePart}，未列入待追蹤。`;
  return `${donePart}、${unclearPart}，未列入待追蹤。`;
}
