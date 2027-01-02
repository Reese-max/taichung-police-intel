import { extractGptLinks } from "./mechanical.mjs";

const SAME_FAMILY_JUDGE_PATTERN = /gpt|openai|codex|minimax|(^|[^a-z])o[134](-|$|[^a-z0-9])/i;
const OUTCOME_LIMIT = 120;

export function isSameFamilyJudgeModel(model) {
  return typeof model === "string" && SAME_FAMILY_JUDGE_PATTERN.test(model);
}

export function assertCrossFamilyJudge(model) {
  if (typeof model !== "string" || !model.trim()) throw new Error("JUDGE_MODEL_MISSING");
  if (isSameFamilyJudgeModel(model) && process.env.ASK_EVAL_ALLOW_SAME_FAMILY_JUDGE !== "1") {
    throw new Error("JUDGE_SAME_FAMILY: " + model);
  }
  return true;
}

export const KIND_LABELS = Object.freeze({
  bill: "議會議案", bill_gov: "議會市府提案", bill_other: "議會其他議案", ly_bill: "立法院議案", ly_interp: "立法院質詢",
  tender: "招標", award: "決標", police_law: "內政部警政類法規", dataset: "開放資料集", traffic_event: "即時路況事件",
  council_transcript: "議會質詢紀錄", council_written_interpellation: "議員書面質詢", council_qa: "議會質詢問答",
  stats_bulletin: "警政統計通報", police_press_release: "警政署新聞稿", fraud_statistic: "打詐執行成效",
  police_law_order: "警政署法規命令", police_law_draft: "警政署法規草案預告", constitutional_judgment: "憲法法庭判決",
  constitutional_interpretation: "大法官解釋", cib_case_news: "刑事局破案快訊",
  crime_statistic: "每週犯罪初步統計",
  missing_person_statistic: "失蹤人口統計",
});

export function siteRecordLines(records, { limit = 20 } = {}) {
  return (Array.isArray(records) ? records : []).slice(0, limit).map((r) => {
    const field = (name) => typeof r?.[name] === "string" ? r[name] : "-";
    let line = `[${String(r?.id)}] ${field("jurisdiction")} | ${field("case_number")} | ${field("event_date")} | ${field("title").slice(0, 120)} | ${field("official_url")}`;
    if (typeof r?.kind === "string" && r.kind.length > 0) {
      line += ` | 類型 ${Object.hasOwn(KIND_LABELS, r.kind) ? KIND_LABELS[r.kind] : r.kind.slice(0, 40)}`;
    }
    if (typeof r?.outcome === "string" && r.outcome.length > 0) {
      line += ` | 結果 ${Array.from(r.outcome).slice(0, OUTCOME_LIMIT).join("")}`;
    }
    return line;
  });
}

export function judgeRecords(records, sentences, limit = 20) {
  const list = Array.isArray(records) ? records : [];
  const head = list.slice(0, limit);
  const cited = new Set();
  for (const s of Array.isArray(sentences) ? sentences : []) {
    if (s === null || typeof s !== "object" || !Array.isArray(s.record_ids)) continue;
    for (const id of s.record_ids) if (Number.isSafeInteger(id)) cited.add(id);
  }
  const seen = new Set(head.map((r) => r?.id));
  const extra = [];
  for (const r of list.slice(limit)) {
    if (!cited.has(r?.id) || seen.has(r?.id)) continue;
    seen.add(r?.id);
    extra.push(r);
  }
  return [...head, ...extra];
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
  const gptHasNoLinks = typeof gptAnswer === "string" && gptAnswer.trim().length > 0 && extractGptLinks(gptAnswer).length === 0;
  return [
    `問題：${question}`,
    ...dateLine,
    ...windowLine,
    "【本站結果】",
    hitTotalLine,
    ...siteRecordLines(judgeRecords(records, sentences), { limit: Number.POSITIVE_INFINITY }),
    "【本站摘要】",
    ...answerLines,
    `機械檢查：date_check=${mechanical?.date_check ?? "-"} fabricated=${mechanical?.fabricated ?? "-"} out_of_window=${mechanical?.out_of_window ?? "-"} undated=${mechanical?.undated ?? "-"}`,
    ...(Number.isSafeInteger(mechanical?.undated) && mechanical.undated > 0
      ? ["機械檢查說明：undated 是本站列出但官方來源未提供日期的紀錄筆數，無法確認是否在日期範圍內，不代表在範圍外。"]
      : []),
    ...(Number.isSafeInteger(mechanical?.out_of_window) && mechanical.out_of_window > 0
      ? ["機械檢查說明：out_of_window 是本站列出、有日期但不在問題日期範圍內的紀錄筆數。"]
      : []),
    ...(mechanical?.gpt_links !== null && typeof mechanical?.gpt_links === "object" && !Array.isArray(mechanical.gpt_links)
      && Number.isSafeInteger(mechanical.gpt_links.total) && mechanical.gpt_links.total > 0
      ? [
          `GPT 引用連結檢查：共 ${mechanical.gpt_links.total} 個，可開啟 ${mechanical.gpt_links.ok} 個，打不開 ${mechanical.gpt_links.broken} 個，無法確認 ${mechanical.gpt_links.unknown} 個`,
          "GPT 回答中打不開的連結視為無法查證的引用。",
        ]
      : []),
    ...(gptHasNoLinks ? ["GPT 回答沒有附任何連結，其中的說法視為未引用、無法查證。"] : []),
    "【GPT 回答】",
    typeof gptAnswer === "string" && gptAnswer ? gptAnswer.slice(0, 4000) : "(GPT 無回答)",
    "【評分標準】",
    "答對：回答是否切題，所列內容是否符合問題指定的轄區、主題與日期範圍；與問題無關的紀錄或說法不算答對。",
    "完整度：是否給出命中總數或完整清單；只舉少數例子而沒有總數的回答，完整度較低。",
    "引用可點且正確：每項結論是否附可開啟的官方連結或案號；沒有連結或案號的說法視為未引用、無法查證。",
    "新鮮度：是否涵蓋問題要求日期範圍內的最新資料並標明資料截至日期；問題沒有日期要求時，看是否標明資料時間。",
    "兩邊在上述四項互有優劣、整體相當時判 tie。",
    '請以本站的角度評判（win = 本站較好；本站摘要每句綁定的紀錄 id 視為引用），並就四項評分標準各填 site（本站較好）、gpt（GPT 較好）或 tie，只回覆一個 JSON 物件：{"verdict":"win|tie|loss","correct":"site|gpt|tie","complete":"site|gpt|tie","cited":"site|gpt|tie","fresh":"site|gpt|tie","reason":"..."}',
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
        const criteria = {};
        for (const key of ["correct", "complete", "cited", "fresh"]) {
          const value = typeof object[key] === "string" ? object[key].trim().toLowerCase() : "";
          if (["site", "gpt", "tie"].includes(value)) criteria[key] = value;
        }
        if (Object.keys(criteria).length > 0) result.criteria = criteria;
      }
    } catch {
      // Ignore invalid objects and continue searching.
    }
  }
  if (!result) throw new Error("JUDGE_UNPARSEABLE");
  if (mechanical?.fabricated === true) return { ...result, verdict: "loss", overridden: "fabricated" };
  return result;
}
