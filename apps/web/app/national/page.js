"use client";

import Link from "next/link";
import { Fragment, useEffect, useRef, useState } from "react";
import { buildSearchUrl, buildAskUrl, buildAskBody, standaloneQuestionNote, buildFeedUrl, buildNewsDashboardUrl, newsDashboardHome, validateNationalResponse, validateAskResponse, answerCitations, answerKindLabel, uncoveredSourceLinks, errorMessage, KIND_LABELS, JURISDICTIONS, filtersFromQuery, questionFromQuery, wantsQuestionFocus, askShareSearch, filtersShareSearch, emptyResultHint, buildChatPath } from "../../lib/national-search.js";
import { CHAT_ASK_TIMEOUT_MS, chatLeadFirstAnswer } from "../../lib/national-chat.js";
import { chatCityLawLinks } from "../../lib/national-chat.js";
import { addNationalWatch, loadNationalWatches, saveNationalWatches } from "../../lib/national-watches.js";
import { fetchPoliceNewsFeed, selectPoliceNews } from "../../lib/police-news-feed.js";
import { answerCopyText } from "../../lib/national-answer-copy.js";
import { resultTabKeyTarget } from "../../lib/national-result-tabs.js";
import "./national.css";

const GATEWAY = (process.env.NEXT_PUBLIC_QUERY_GATEWAY_URL || "").trim();
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
const EMPTY = { q: "", jurisdiction: "", kind: "", from: "", to: "", topic: "", sort: "" };
const EXAMPLE_QUESTIONS = [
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

export default function NationalPage() {
  const [draft, setDraft] = useState(EMPTY);
  const [question, setQuestion] = useState("");
  const [askHistory, setAskHistory] = useState([]);
  const [results, setResults] = useState(null);
  const [resultTab, setResultTab] = useState("official");
  const [state, setState] = useState("idle");
  const [error, setError] = useState("");
  const [datesOpen, setDatesOpen] = useState(false);
  const [watchNotice, setWatchNotice] = useState(null);
  const [alreadyTracked, setAlreadyTracked] = useState(false);
  const [newsFeed, setNewsFeed] = useState(null);
  const [copyNotice, setCopyNotice] = useState("");
  const sequence = useRef(0);
  const resetAt = useRef(0);
  const keyword = useRef(null);
  const questionInput = useRef(null);
  useEffect(() => () => { sequence.current += 1; }, []);

  useEffect(() => {
    let active = true;
    fetchPoliceNewsFeed().then(feed => { if (active) setNewsFeed(feed); });
    return () => { active = false; };
  }, []);

  const watchable = Boolean(results && ["q", "jurisdiction", "kind", "topic"].some(key => results.filters[key]?.trim()));
  useEffect(() => {
    setWatchNotice(null);
    if (!watchable) { setAlreadyTracked(false); return; }
    try {
      const current = loadNationalWatches(window.localStorage);
      setAlreadyTracked(addNationalWatch(current, results.filters, new Date(), []) === current);
    } catch {
      setAlreadyTracked(false);
    }
  }, [results, watchable]);

  useEffect(() => { setCopyNotice(""); }, [results]);

  useEffect(() => {
    const initialQuestion = questionFromQuery(window.location.search);
    if (initialQuestion) { setQuestion(initialQuestion); ask(initialQuestion); return; }
    if (wantsQuestionFocus(window.location.hash)) questionInput.current?.focus();
    const initial = filtersFromQuery(window.location.search);
    if (Object.values(initial).some(value => value !== "")) {
      setDraft(initial);
      if (initial.from || initial.to) setDatesOpen(true);
      search(null, initial);
    }
  }, []);

  useEffect(() => {
    const focusQuestion = () => { if (wantsQuestionFocus(window.location.hash)) questionInput.current?.focus(); };
    window.addEventListener("hashchange", focusQuestion);
    return () => window.removeEventListener("hashchange", focusQuestion);
  }, []);

  function syncAddress(searchPart) {
    try { window.history.replaceState(null, "", window.location.pathname + searchPart + window.location.hash); } catch { /* address sync is best effort */ }
  }

  async function search(cursor = null, filters = null) {
    if (!GATEWAY) return;
    const request = ++sequence.current;
    const submitted = cursor ? results.filters : { ...(filters ?? draft) };
    if (!cursor) syncAddress(filtersShareSearch(submitted));
    setState("loading");
    setError("");
    if (!cursor) { setResults(null); setResultTab("official"); }
    try {
      const url = buildSearchUrl(GATEWAY, cursor ? { ...submitted, ...(results.paging ?? {}) } : submitted, cursor);
      const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(12000) });
      let json;
      try { json = await response.json(); }
      catch {
        throw Object.assign(new Error(), { status: response.status, code: "INVALID_RESPONSE" });
      }
      if (!response.ok) throw Object.assign(new Error(), { status: response.status, code: json?.error });
      const data = validateNationalResponse(json);
      if (sequence.current !== request) return;
      setResults(previous => ({
        records: cursor ? [...new Map([...previous.records, ...data.records].map(row => [row.id, row])).values()] : data.records,
        next_cursor: data.next_cursor, filters: submitted,
        total: cursor ? previous.total : data.total, total_capped: cursor ? previous.total_capped : data.total_capped,
        answer: cursor ? previous.answer : null,
        paging: cursor ? previous.paging : undefined,
      }));
      setState("ready");
    } catch (reason) {
      if (sequence.current !== request) return;
      setError(errorMessage(reason.status, reason.name === "TimeoutError" ? "TIMEOUT" : reason.code || reason.name));
      setState("error");
    }
  }

  async function ask(text = question, previous = askHistory) {
    if (!GATEWAY || !text.trim()) return;
    syncAddress(askShareSearch(text));
    const request = ++sequence.current;
    const reset = resetAt.current;
    setState("loading"); setError(""); setResults(null); setResultTab("official");
    try {
      const response = await fetch(buildAskUrl(GATEWAY), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildAskBody(text, previous)), cache: "no-store", signal: AbortSignal.timeout(CHAT_ASK_TIMEOUT_MS),
      });
      let json;
      try { json = await response.json(); }
      catch { throw Object.assign(new Error(), { status: response.status, code: "INVALID_RESPONSE" }); }
      if (!response.ok) throw Object.assign(new Error(), { status: response.status, code: json?.error });
      const data = { ...validateAskResponse(json), question: text };
      if (sequence.current !== request) return;
      const filters = Object.fromEntries(Object.keys(EMPTY).map(key => [key, data.filters[key] || ""]));
      setDraft(filters);
      setResults({ ...data, filters });
      if (resetAt.current === reset) setAskHistory([...previous, data.standalone_question || text.trim()].slice(-3));
      setState("ready");
    } catch (reason) {
      if (sequence.current !== request) return;
      setError(errorMessage(reason.status, reason.name === "TimeoutError" ? "TIMEOUT" : reason.code || reason.name));
      setState("error");
    }
  }

  function askExample(text) {
    setQuestion(text);
    setAskHistory([]);
    ask(text, []);
  }

  function clear() {
    sequence.current += 1;
    setAskHistory([]);
    setDraft(EMPTY); setQuestion(""); setResults(null); setError(""); setState("idle");
    setResultTab("official");
    syncAddress("");
    keyword.current?.focus();
  }

  function onResultTabKey(event) {
    const next = resultTabKeyTarget(event.key, resultTab);
    if (next === null) return;
    event.preventDefault();
    setResultTab(next);
    document.getElementById(`national-tab-${next}`)?.focus();
  }

  function saveWatch() {
    if (!results || !watchable) return;
    try {
      const current = loadNationalWatches(window.localStorage);
      const next = addNationalWatch(current, results.filters, new Date(), results.records);
      if (next === current) {
        setAlreadyTracked(true);
        setWatchNotice({ text: "這個搜尋已在我的追蹤中。", error: false });
        return;
      }
      saveNationalWatches(next, window.localStorage);
      setAlreadyTracked(true);
      setWatchNotice({ text: "已加入我的追蹤。", error: false });
    } catch (failure) {
      setWatchNotice({ text: failure.message || "無法保存這筆追蹤。", error: true });
    }
  }

  const changed = results && Object.keys(EMPTY).some(key => draft[key] !== results.filters[key]);
  const searchConditions = results && [
    results.filters.q ? `關鍵字「${results.filters.q}」` : "關鍵字不限",
    `縣市／機關：${results.jurisdictions?.join("、") || results.filters.jurisdiction || "全部"}`,
    `類型：${KIND_LABELS[results.filters.kind] || "全部"}`,
    `主題：${results.filters.topic === "police" ? "警政相關" : "不限"}`,
    `排序：${results.filters.sort === "recent" ? "最新收錄" : "依日期"}`,
    results.filters.from || results.filters.to
      ? `日期：${results.filters.from || "不限"}～${results.filters.to || "不限"}`
      : "日期不限",
  ].join(" · ");
  const field = key => ({ value: draft[key], onChange: event => setDraft(previous => ({ ...previous, [key]: event.target.value })) });
  const status = !GATEWAY ? "全國資料查詢服務尚未設定，目前無法搜尋。"
    : state === "loading" ? "載入中，請稍候。"
      : state === "error" ? error
          : results ? (results.records.length ? `${results.total === undefined ? "" : `共 ${results.total_capped ? "超過 " : ""}${results.total.toLocaleString("zh-TW")} 筆，`}已載入 ${results.records.length} 筆資料。${results.next_cursor ? "可載入更多。" : "已顯示全部搜尋結果。"}` : emptyResultHint(results.filters))
          : "輸入條件後按搜尋；留白可瀏覽目前已收錄的來源資訊。";
  const kinds = [["", "全部"], ...Object.entries(KIND_LABELS)];
  let feedUrl = "";
  try { if (GATEWAY) feedUrl = buildFeedUrl(GATEWAY, draft); } catch { /* Invalid conditions cannot form a feed URL. */ }
  const fallbackReasons = {
    DISABLED: "AI 解析功能未啟用", KEY_MISSING: "AI 解析服務尚未設定",
    DAILY_BUDGET_EXCEEDED: "今日 AI 解析額度已用完，每天上午 8 點重新計算", PARSER_UNAVAILABLE: "AI 解析服務暫時無法使用",
    MODEL_NO_RESULTS: "AI 解析的條件查無結果", MODEL_TIMEOUT: "AI 解析逾時",
    MODEL_OUTPUT_INVALID: "AI 解析結果格式不正確", BUDGET_STORE_ERROR: "AI 額度紀錄暫時無法使用",
  };
  const newsUrl = results && state !== "loading" ? buildNewsDashboardUrl(results.filters.q) : "";
  const newsItems = newsUrl && newsFeed ? selectPoliceNews(newsFeed, results.filters.q) : [];
  const officialLinks = results?.answer ? [...uncoveredSourceLinks(results.answer.sentences), ...chatCityLawLinks(results.answer, results.filters)] : [];
  const leadAnswer = results?.answer ? chatLeadFirstAnswer(results.answer) : null;
  const chatPath = results?.answer ? buildChatPath(results.standalone_question || results.question) : "";

  return <main className="national-page" aria-labelledby="national-title">
    <header className="national-header">
      <h1 id="national-title">警察工作知識查詢</h1>
      <p>用一句話查議會質詢與答復、立法院議案、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、開放資料集、警政署法規命令、法規草案預告、憲法法庭判決與大法官解釋等官方公開資料；每筆結果都附官方原文連結，官方未提供日期者會註明。</p>
    </header>

    <form className="national-form" onSubmit={event => { event.preventDefault(); ask(); }}>
      <div className="pq-field">
        <label htmlFor="national-question">用一句話問</label>
        <input id="national-question" ref={questionInput} value={question} onChange={event => setQuestion(event.target.value)} placeholder="例如：臺中市議會議員最近質詢警察局哪些議題？" maxLength={200} required />
      </div>
      <button className="pq-btn-primary" type="submit" disabled={!GATEWAY || state === "loading" || !question.trim()}>提問</button>
    </form>

    {askHistory.length > 0 && <p className="national-followup">接著前 {askHistory.length} 個問題追問；要問不相關的事請按 <button type="button" onClick={() => { resetAt.current += 1; setAskHistory([]); }}>改問新問題</button></p>}
    <div className="national-examples" role="group" aria-label="常用問法">
      <span>常用問法</span>
      {EXAMPLE_QUESTIONS.map(item => <button key={item.label} type="button" title={item.question} disabled={!GATEWAY || state === "loading"} onClick={() => askExample(item.question)}>{item.label}</button>)}
    </div>

    <form className="national-form" onSubmit={event => { event.preventDefault(); search(); }}>
      <div className="national-primary-fields">
        <div className="pq-field national-keyword">
          <label htmlFor="national-q">關鍵字</label>
          <input id="national-q" ref={keyword} type="search" placeholder="關鍵字，例如：交通安全" maxLength={1000} aria-describedby="national-keyword-help" {...field("q")} />
          <small id="national-keyword-help">3 個字以上全文比對，1–2 個字比對標題</small>
        </div>
        <div className="pq-field national-jurisdiction">
          <label htmlFor="national-jurisdiction">縣市／機關</label>
          <div className="national-jurisdiction-control">
            <span aria-hidden="true">縣市／機關</span>
            <select id="national-jurisdiction" aria-describedby="national-jurisdiction-help" {...field("jurisdiction")}>
              <option value="">全部</option>
              {JURISDICTIONS.map(value => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
          <small id="national-jurisdiction-help" className="national-visually-hidden">未標示縣市／機關的資料，請選「全部」並用類型篩選。</small>
        </div>
        <div className="pq-field national-kind-select">
          <label className="national-visually-hidden" htmlFor="national-kind">類型</label>
          <select id="national-kind" {...field("kind")}>
            <option value="">類型　全部</option>
            {Object.entries(KIND_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div className="national-actions">
          <button className="pq-btn-primary national-search" type="submit" disabled={!GATEWAY || state === "loading"} aria-busy={state === "loading"}>搜尋</button>
          <button className="national-clear" type="button" onClick={clear}>清除</button>
        </div>
      </div>
      <div className="national-secondary-fields">
        <button className="national-date-toggle" type="button" aria-expanded={datesOpen} aria-controls="national-date-fields" onClick={() => setDatesOpen(open => !open)}>
          {draft.from || draft.to ? `日期 ${draft.from || "不限"}${draft.to ? `～${draft.to}` : "～"}` : "日期 不限"}
        </button>
        <div id="national-date-fields" className={`national-date-fields${datesOpen ? " is-open" : ""}`}>
          <div className="pq-field"><label htmlFor="national-from">日期起日</label><input id="national-from" type="date" max={draft.to || undefined} {...field("from")} /></div>
          <div className="pq-field"><label htmlFor="national-to">日期迄日</label><input id="national-to" type="date" min={draft.from || undefined} {...field("to")} /></div>
        </div>
        <div className="pq-field national-sort">
          <label htmlFor="national-sort">排序</label>
          <select id="national-sort" {...field("sort")}>
            <option value="">依日期</option>
            <option value="recent">最新收錄</option>
          </select>
        </div>
        <button className="national-clear-mobile" type="button" onClick={clear}>清除</button>
      </div>
      <div className="national-topic-filter">
        <label className="national-topic-check">
          <input type="checkbox" aria-describedby="national-topic-help" checked={draft.topic === "police"} onChange={event => setDraft(previous => ({ ...previous, topic: event.target.checked ? "police" : "" }))} />
          <span>只看警政相關</span>
        </label>
        <small id="national-topic-help">依標題關鍵詞判斷，可能漏列或誤列</small>
      </div>
      <div className="national-type-group" role="group" aria-label="類型">
        <span className="national-type-label">類型</span>
        {kinds.map(([value, label]) => <button key={value} type="button" aria-pressed={draft.kind === value} onClick={() => setDraft(previous => ({ ...previous, kind: value }))}>{draft.kind === value ? "✓ " : ""}{label}</button>)}
      </div>
    </form>

    <div className="national-status-row">
      <div className="national-status" role="status" aria-live="polite" aria-atomic="true">
        <p>{status}</p>
        {searchConditions && <p className="national-search-conditions">搜尋條件：{searchConditions}</p>}
        {feedUrl && <p><a href={feedUrl}>訂閱這個搜尋（RSS）</a></p>}
        {watchable && <p className="national-watch-save">
          <button type="button" onClick={saveWatch}>加入我的追蹤</button>
          {(watchNotice || alreadyTracked) && <span className={watchNotice?.error ? "national-watch-error" : undefined}>
            {watchNotice?.text || "這個搜尋已在我的追蹤中。"} <a href={`${BASE_PATH}/tracking/`}>查看我的追蹤</a>
          </span>}
        </p>}
        {results?.parser && <p>{results.parser.kind === "llm" ? `AI 解析（${results.parser.model ?? "模型"}）` : `規則解析${results.parser.fallback_reason ? `（${fallbackReasons[results.parser.fallback_reason] || "AI 解析暫時無法使用"}）` : ""}`}</p>}
        {results && standaloneQuestionNote(results.question, results.standalone_question) && <p className="national-standalone-question">{standaloneQuestionNote(results.question, results.standalone_question)}</p>}
        {results?.notice !== undefined && <p>{results.notice}</p>}
        {changed && <p>條件已修改，請重新搜尋；「載入更多」仍沿用上次搜尋條件。</p>}
        {state === "error" && results && <p>目前保留先前結果，可按「載入更多」重試。</p>}
      </div>
      <details className="national-notice">
        <summary><span>目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、警政署開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋</span><span>了解更多</span></summary>
        <p>每筆結果都附官方原文連結，官方未提供日期者會註明，請以官方原文為準；本站只顯示摘要與每段不超過 120 字的引文。高雄市議會只列目錄與官方連結。警政統計只收錄內政部警政署警政統計通報的標題、日期與摘要，數字請開啟官方原文查證；警政署新聞稿只列標題、日期與官方連結；打詐執行成效為警政署打詐儀錶板的每月數字，官方未提供發布日期；開放資料集只列內政部警政署在政府資料開放平臺的資料集名稱與連結；警政署法規命令與法規草案預告只列內政部警政署全球資訊網公告的標題、日期與官方連結，不含法規條文全文。法規條文與警政署函釋尚未收錄。資料每日更新。</p>
        <p>憲法法庭判決與大法官解釋只列司法院公布的字號、日期與案由，不含判決或解釋全文；刑事局破案快訊只列內政部警政署刑事警察局網站的標題、發布日期與官方連結，不含內文。</p>
      </details>
    </div>

    <section aria-labelledby="national-results-title" aria-busy={state === "loading"}>
      <h2 id="national-results-title" className="national-visually-hidden">搜尋結果</h2>
      {results && <div className="national-result-tabs" role="tablist" aria-label="結果分類">
        <button type="button" role="tab" id="national-tab-official" aria-controls="national-panel-official" aria-selected={resultTab === "official"} tabIndex={resultTab === "official" ? 0 : -1} onKeyDown={onResultTabKey} onClick={() => setResultTab("official")}>官方資料</button>
        <button type="button" role="tab" id="national-tab-news" aria-controls="national-panel-news" aria-selected={resultTab === "news"} tabIndex={resultTab === "news" ? 0 : -1} onKeyDown={onResultTabKey} onClick={() => setResultTab("news")}>新聞</button>
      </div>}
      <div id="national-panel-official" role="tabpanel" aria-labelledby="national-tab-official" hidden={resultTab !== "official"}>
      {results?.answer?.sentences?.length > 0 && <div className="national-answer" aria-label="一句話答案">
        <h3>一句話答案</h3>
        {answerKindLabel(results.answer.kind) && <p className="national-answer-kind">{answerKindLabel(results.answer.kind)}</p>}
        <ul>
          {leadAnswer.sentences.map((sentence, index) => <li key={index}>
            {sentence.text}
            {sentence.record_ids.length > 0 && <>
              {" 依據："}
              {answerCitations(sentence.record_ids, results.records).map((citation, i) => <Fragment key={citation.id}>{i > 0 && " "}<a href={`#national-record-${citation.id}`}>#{citation.id}</a>{citation.dateLabel && `（${citation.dateLabel}）`}</Fragment>)}
              {sentence.record_ids.length > 5 && ` 等 ${sentence.record_ids.length} 筆`}
            </>}
          </li>)}
        </ul>
        {officialLinks.length > 0 && <p className="national-answer-official-links">
          查官方網站：
          {officialLinks.map((link, index) => <Fragment key={link.url}>{index > 0 && "、"}<a href={link.url} target="_blank" rel="noreferrer">{link.label}</a></Fragment>)}
        </p>}
        {results.answer.as_of && <p>資料截至 {results.answer.as_of}</p>}
        <p className="national-answer-copy"><button type="button" onClick={copyAnswer}>複製答案與出處</button>{copyNotice && <span role="status">{copyNotice}</span>}</p>
        {chatPath && <p className="national-answer-chat"><Link href={chatPath}>到對話頁繼續追問</Link></p>}
        {newsItems.length > 0 && <div className="national-answer-news">
          <h4>相關新聞（媒體報導，不是官方資料）</h4>
          <ul>
            {newsItems.map(item => <li key={item.url}>
              <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>
              {` · ${item.publisher} · ${item.date || "日期未提供"}`}
            </li>)}
          </ul>
        </div>}
      </div>}
      <div className="national-list-head" aria-hidden="true"><span>類型</span><span>標題／縣市・機關範圍・機關・案號・授權</span><span>日期</span></div>
      <ul className="national-results">
        {(results?.records || []).map(row => {
          const kind = Object.hasOwn(KIND_LABELS, row.kind) ? KIND_LABELS[row.kind] : row.kind || "類型未提供";
          const details = [["縣市／機關範圍", row.jurisdiction], ["機關", row.authority], ["案號", row.case_number], ["授權", row.license]].filter(([, value]) => value);
          return <li key={row.id} id={`national-record-${row.id}`}>
            <article className="national-result">
              <div className="national-result-kind"><span className="national-kind">{kind}</span></div>
              <div className="national-result-main">
                <h3>{row.title || "標題未提供"}</h3>
                <dl className="national-result-meta">
                  {details.map(([label, value]) => <div key={label} className={label === "授權" ? "national-license" : undefined}><dt>{label}</dt><dd>{label === "案號" ? `案號 ${value}` : value}</dd></div>)}
                </dl>
                {row.official_url ? <a className="national-official" href={row.official_url} target="_blank" rel="noreferrer" aria-label={`開啟官方原頁（另開視窗）：${row.title || "標題未提供"}`}>查看官方來源</a> : <p className="national-unverified">官方連結無法驗證</p>}
              </div>
              {row.event_date
                ? <time className="national-result-date" dateTime={row.event_date} aria-label={`日期：${row.event_date}`}>{row.event_date}</time>
                : <span className="national-result-date">官方未提供日期</span>}
            </article>
          </li>;
        })}
      </ul>
      {results?.next_cursor && <div className="national-load-more"><button className="pq-btn-secondary" type="button" disabled={state === "loading"} onClick={() => search(results.next_cursor)}>載入更多</button></div>}
      </div>
      <div id="national-panel-news" role="tabpanel" aria-labelledby="national-tab-news" hidden={resultTab !== "news"}>
      {newsUrl && <p className="national-related-news">相關新聞：<a href={newsUrl} target="_blank" rel="noreferrer">在新聞儀表板查看「{results.filters.q.trim()}」的報導（另開視窗）</a>（媒體報導，不是官方資料）</p>}
      {newsItems.length > 0 && <ul className="national-related-news-list" aria-label="相關新聞（媒體報導，不是官方資料）">
        {newsItems.map(item => <li key={item.url}>
          <a href={item.url} target="_blank" rel="noreferrer">{item.title}</a>
          {` · ${item.publisher} · ${item.date || "日期未提供"}`}
        </li>)}
      </ul>}
      {results && state !== "loading" && newsItems.length === 0 && <p className="national-news-empty">{newsUrl ? "新聞來源目前沒有符合的報導，或新聞來源暫時無法使用。" : results.parser ? <>這個問題沒有可用來找新聞的關鍵字；請在問題中寫出主題（例如酒駕、詐騙）再問一次，或<a href={newsDashboardHome()} target="_blank" rel="noreferrer">開啟新聞儀表板（另開視窗）</a>。</> : "請輸入關鍵字搜尋，才能列出相關新聞。"}</p>}
      </div>
    </section>
  </main>;

  async function copyAnswer() {
    const text = answerCopyText(results?.question, leadAnswer, results?.records);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopyNotice("已複製答案與出處，可貼到備詢資料。");
    } catch {
      setCopyNotice("無法自動複製，請手動選取上方文字。");
    }
  }
}
