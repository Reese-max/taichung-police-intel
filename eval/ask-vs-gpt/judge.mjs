export function assertCrossFamilyJudge(model) {
  if (typeof model !== "string" || !model.trim()) throw new Error("JUDGE_MODEL_MISSING");
  if (/gpt|openai|codex|minimax|(^|[^a-z])o[134](-|$|[^a-z0-9])/i.test(model)) {
    throw new Error("JUDGE_SAME_FAMILY: " + model);
  }
  return true;
}

export function siteRecordLines(records, { limit = 20 } = {}) {
  return (Array.isArray(records) ? records : []).slice(0, limit).map((r) => {
    const field = (name) => typeof r?.[name] === "string" ? r[name] : "-";
    return `[${String(r?.id)}] ${field("jurisdiction")} | ${field("case_number")} | ${field("event_date")} | ${field("title").slice(0, 120)} | ${field("official_url")}`;
  });
}

export function buildJudgePrompt({ question, site, gptAnswer, mechanical, today, dateWindow }) {
  const records = Array.isArray(site?.records) ? site.records : [];
  const sentences = Array.isArray(site?.answer?.sentences) ? site.answer.sentences : [];
  const answerLines = sentences.length > 0
    ? [
        ...sentences.map(s => `- ${s?.text}（紀錄 ${Array.isArray(s?.record_ids) && s.record_ids.length > 0 ? s.record_ids.join(",") : "-"}）`),
        `資料截至：${site.answer.as_of ?? "-"}`,
      ]
    : ["(本站無摘要)"];
  const hitTotalLine = Number.isSafeInteger(site?.total)
    ? `命中總數：${site.total}${site.total_capped === true ? "+" : ""}`
    : site?.has_next === true
      ? `命中總數：至少 ${records.length}（另有更多結果，總數未計算）`
      : `命中總數：${records.length}`;
  const isoDate = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
  const dateLine = isoDate(today) ? [`今天日期（臺北時間）：${today}`] : [];
  const windowLine = dateWindow !== null && typeof dateWindow === "object" && !Array.isArray(dateWindow)
    && isoDate(dateWindow.from) && isoDate(dateWindow.to)
    ? [`問題要求的日期範圍：${dateWindow.from} 至 ${dateWindow.to}`]
    : [];
  return [
    `問題：${question}`,
    ...dateLine,
    ...windowLine,
    "【本站結果】",
    hitTotalLine,
    ...siteRecordLines(records),
    "【本站摘要】",
    ...answerLines,
    `機械檢查：date_check=${mechanical?.date_check ?? "-"} fabricated=${mechanical?.fabricated ?? "-"} out_of_window=${mechanical?.out_of_window ?? "-"} undated=${mechanical?.undated ?? "-"}`,
    "【GPT 回答】",
    typeof gptAnswer === "string" && gptAnswer ? gptAnswer.slice(0, 4000) : "(GPT 無回答)",
    "【評分標準】",
    "答對",
    "完整度",
    "引用可點且正確",
    "新鮮度",
    '請以本站的角度評判（win = 本站較好；本站摘要每句綁定的紀錄 id 視為引用），只回覆一個 JSON 物件：{"verdict":"win|tie|loss","reason":"..."}',
  ].join("\n");
}

export function parseJudgeVerdict(text, mechanical) {
  if (typeof text !== "string") throw new Error("JUDGE_UNPARSEABLE");
  let result;
  for (const match of text.match(/\{[^{}]*\}/g) ?? []) {
    try {
      const object = JSON.parse(match);
      const verdict = typeof object.verdict === "string" ? object.verdict.trim().toLowerCase() : "";
      if (["win", "tie", "loss"].includes(verdict)) {
        result = { verdict, reason: typeof object.reason === "string" ? object.reason.slice(0, 300) : "", overridden: null };
      }
    } catch {
      // Ignore invalid objects and continue searching.
    }
  }
  if (!result) throw new Error("JUDGE_UNPARSEABLE");
  if (mechanical?.fabricated === true) return { ...result, verdict: "loss", overridden: "fabricated" };
  return result;
}
