// Splits replies that contain commitment phrases into open commitments
// (future), already-delivered ones (done) and undecidable ones (unclear),
// so follow-up lists can keep only what the police still owe.

const DELIVERED_RE = /(?<!是否|如果|若)(?:已經|已|業已|業經)(?:有|都|全部|全數|先|陸續|再|正式)*(?:送(?!醫|辦|驗|鑑|法)|提供|交(?!通)|寄|函|回復|回覆|答復|答覆|補送|報告)|(?<!是否|如果|若)(?:已經|已|業已)(?:將|把|在|於).{0,20}?(?:送(?!醫|辦|驗|鑑|法)|提供|交給|交付|寄|函)|(?<!沒|未|會|是否|能否|可否)有(?:再|先)?(?:送(?:到|給|過|件|交|達|去)|提供(?:給|過|到|議員|了)|交給|寄給)|(?:送|寄|交)(?:過去|出去|到|出)了/;
const COMPLETED_RE = /(?<!是否|如果|若)(?:已經|已|業已)(?:有|都|全部|全數|陸續|持續|積極|再|大幅)*(?:完成|辦理|辦結|改善|加強|改進|強化|增設|修復)/;
const FUTURE_RE = /會後(?!已|有)|(?<!已|已經|業已)將(?!近|軍)|(?<!不|議|委員|協|大)會(?:在|於|再|將|把|以|用|請|儘快|儘速)?(?:提供|補|送|給|寄|向|回復|回覆|答復|改善|加強|改進|強化|增設|持續|積極)|(?<!不|沒|已|有)再(?:提供|補|送|給|寄|向|以|用)|另行|另外|預計|馬上|儘速|儘快|盡速|盡快|送市府研究|研究辦理|(?<!已|已經)(?:持續(?:加強|強化|改善)|積極改善)/;

const SENTENCE_SPLIT = /[。！？；!?;]/;
const CLAUSE_SPLIT = /[，,]/;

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
