"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { buildAskUrl, buildAskBody, validateAskResponse } from "../../../lib/national-search.js";
import { CHAT_STARTER_QUESTIONS, CHAT_ASK_TIMEOUT_MS, CHAT_QUESTION_LIMIT, chatDraftCount, chatDraftAfterSend, shouldSubmitOnKey, chatQuestionFromQuery, chatUrlWithoutQuery, chatShareUrl, chatHistory, chatAnswerSources, chatLeadFirstAnswer, chatSourceDetails, chatAnswerSections, chatAnswerFooter, chatCityLawLinks, chatErrorMessage, chatPendingStatus, chatPendingAnnouncement, retryTarget, regenerateTarget, editTarget, chatFollowUpSuggestions, chatEmptyRetrySuggestions, chatAnswerNotes, chatFocusTarget, chatSentenceRefs, chatComposerHeight, chatSearchPagePath, chatArrivalAnnouncement, chatDrawerTabTarget, chatTurnTimeLabel, chatNoAnswerMessage, chatShowsSuggestions, chatCopyButtonLabel, chatOtherRecords, chatPlainText } from "../../../lib/national-chat.js";
import { answerCopyText, withOfficialLinks } from "../../../lib/national-answer-copy.js";
import { chatConversationCopyText } from "../../../lib/national-chat-export.js";
import { chatScrollTarget, chatScrollBehavior } from "../../../lib/national-chat-scroll.js";
import { chatQueryAdjustments } from "../../../lib/national-chat-adjustments.js";
import { getChatStorage, loadConversations, saveConversations, upsertConversation, removeConversation, clearConversations, conversationTitle, conversationListItems, conversationDateLabel, conversationLimitNote, isChatStorageEvent, conversationFocusAfterDelete, filterConversations, chatDocumentTitle } from "../../../lib/national-chat-store.js";
import { fetchPoliceNewsFeed } from "../../../lib/police-news-feed.js";
import { chatRelatedNews } from "../../../lib/national-chat-news.js";
import "../national.css";

const GATEWAY = (process.env.NEXT_PUBLIC_QUERY_GATEWAY_URL || "").trim();

const CHAT_COVERAGE_TEXT = "目前能查：六都議會質詢與答復、立法院議案與質詢、政府採購、警政統計通報、警政署新聞稿、刑事局破案快訊、打詐執行成效、開放資料集、警政署法規命令、警政署法規草案預告、憲法法庭判決、大法官解釋";

let chatNewsFeedPromise = null;
function loadChatNewsFeed() {
  if (chatNewsFeedPromise === null) chatNewsFeedPromise = fetchPoliceNewsFeed();
  return chatNewsFeedPromise;
}

function ChatRelatedNews({ data }) {
  const [feed, setFeed] = useState(null);
  useEffect(() => {
    let active = true;
    loadChatNewsFeed().then(f => { if (active) setFeed(f); });
    return () => { active = false; };
  }, []);
  const { dashboardUrl, items } = chatRelatedNews(data, feed);
  if (dashboardUrl === "") return null;
  const keyword = data.filters.q.trim();
  return <div className="national-chat-news">
    <p>相關新聞（媒體報導，不是官方資料）：<a href={dashboardUrl} target="_blank" rel="noopener noreferrer">在新聞儀表板查看「{keyword}」的報導（另開視窗）</a></p>
    {items.length > 0 && <ul aria-label="相關新聞（媒體報導，不是官方資料）">
      {items.map(item => <li key={item.url}><a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`${item.title}（媒體報導，另開視窗）`}>{item.title}</a>{` · ${item.publisher} · ${item.date || "日期未提供"}`}</li>)}
    </ul>}
  </div>;
}

function ChatAnswer({ turn }) {
  const { sentences, sources } = chatAnswerSources(chatLeadFirstAnswer(turn.data.answer), turn.data.records);
  const { lead, more } = chatAnswerSections(sentences);
  const footer = chatAnswerFooter(turn.data.answer);
  const officialLinks = [...footer.officialLinks, ...chatCityLawLinks(turn.data.answer, turn.data.filters)];
  function renderSentence(sentence, index) {
    const { shown, hiddenCount } = chatSentenceRefs(sentence.refs);
    return <p key={index}>{chatPlainText(sentence.text)}
      {shown.map(n => <Fragment key={n}> <a className="national-chat-ref" href={`#chat-source-${turn.id}-${n}`} aria-label={`來源 ${n}`}>[{n}]</a></Fragment>)}
      {hiddenCount > 0 && <> <a href={`#chat-sources-${turn.id}`}>等 {sentence.refs.length} 筆來源</a></>}
    </p>;
  }
  return <>
    {lead.map(renderSentence)}
    {more.length > 0 && <details className="national-chat-more"><summary>顯示其餘 {more.length} 句說明</summary>{more.map((sentence, index) => renderSentence(sentence, lead.length + index))}</details>}
    {sources.length > 0 && <ol id={`chat-sources-${turn.id}`} className="national-chat-sources" aria-label="來源">
      {sources.map(source => {
        const details = chatSourceDetails(source, turn.data.records);
        return <li key={source.number} id={`chat-source-${turn.id}-${source.number}`}>
          [{source.number}] {details.kindLabel !== "" && `${details.kindLabel}｜`}{source.title}｜{source.authority}｜{source.dateLabel}{source.outcome && `｜${source.outcome}`}{" "}
          {source.url === null ? "官方連結無法驗證" : <a href={source.url} target="_blank" rel="noopener noreferrer" aria-label={details.linkLabel}>官方原文</a>}
          {source.excerpts?.map((excerpt, index) => <p key={index}>完整摘錄（來源 {excerpt.refs.map(n => `[${n}]`).join("、")}）：{excerpt.text}</p>)}
        </li>;
      })}
    </ol>}
    {officialLinks.length > 0 && <p className="national-chat-official-links">
      查官方網站：
      {officialLinks.map((link, index) => <Fragment key={link.url}>{index > 0 && "、"}<a href={link.url} target="_blank" rel="noopener noreferrer" aria-label={`${link.label}（另開視窗）`}>{link.label}</a></Fragment>)}
    </p>}
    {footer.asOf !== "" && <p className="national-chat-as-of">資料截至 {footer.asOf}</p>}
    <ChatRelatedNews data={turn.data} />
  </>;
}

export default function NationalAskPage() {
  const [historyOpen, setHistoryOpen] = useState(false);
  const [turns, setTurns] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [historyQuery, setHistoryQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [conversationId, setConversationId] = useState(String(Date.now()));
  const [saveFailed, setSaveFailed] = useState(false);
  const [clearFailed, setClearFailed] = useState(false);
  const [copyNotice, setCopyNotice] = useState({ id: null, text: "" });
  const [now, setNow] = useState(() => Date.now());
  const [arrivalNotice, setArrivalNotice] = useState("");
  const historyToggleRef = useRef(null);
  const historyCloseRef = useRef(null);
  const inputRef = useRef(null);
  const skipSaveRef = useRef(false);
  const initialTurnsRef = useRef(turns);
  const skippedTurnsRef = useRef(null);
  const abortRef = useRef(null);
  const stopButtonRef = useRef(null);
  const retryButtonRef = useRef(null);
  const focusAfterRef = useRef(null);
  const previousTurnsRef = useRef(turns);

  useEffect(() => {
    const saved = loadConversations(getChatStorage(window));
    setConversations(saved);
    const initial = chatQuestionFromQuery(window.location.search);
    if (initial) {
      try { const cleaned = chatUrlWithoutQuery(window.location.href); if (cleaned !== null) window.history.replaceState(null, "", cleaned); } catch { /* address cleanup is best effort */ }
      ask(initial, []);
      return;
    }
    const restored = saved[0];
    if (restored) {
      setConversationId(restored.id);
      skipSaveRef.current = true;
      skippedTurnsRef.current = restored.turns;
      setTurns(restored.turns);
    }
  }, []);

  useEffect(() => {
    function onStorage(event) {
      if (isChatStorageEvent(event)) setConversations(loadConversations(getChatStorage(window)));
    }
    if (typeof window.addEventListener !== "function") return;
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (skipSaveRef.current) {
      if (turns === initialTurnsRef.current) return;
      skipSaveRef.current = false;
      if (turns === skippedTurnsRef.current) return;
    }
    if (!turns.some(turn => turn.status === "done" || turn.status === "error")) return;
    const storage = getChatStorage(window);
    const conversation = { id: conversationId, title: conversationTitle(turns), updatedAt: Date.now(), turns };
    const next = upsertConversation(loadConversations(storage), conversation);
    setSaveFailed(!saveConversations(storage, next));
    setConversations(next);
  }, [turns, conversationId]);

  const pending = turns.some(turn => turn.status === "loading");
  const draftCount = chatDraftCount(draft);

  useEffect(() => {
    const target = chatFocusTarget(focusAfterRef.current, turns);
    if (target === null) return;
    focusAfterRef.current = null;
    const element = target === "retry" ? retryButtonRef.current : target === "stop" ? stopButtonRef.current : inputRef.current;
    element?.focus();
  }, [turns]);

  useEffect(() => {
    const target = chatScrollTarget(previousTurnsRef.current, turns);
    previousTurnsRef.current = turns;
    if (target === null) return;
    document.getElementById(`chat-turn-${target}`)?.scrollIntoView({
      block: "start",
      behavior: chatScrollBehavior(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true),
    });
  }, [turns]);

  useEffect(() => {
    document.title = chatDocumentTitle(turns);
  }, [turns]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    const height = chatComposerHeight(draft, el.scrollHeight);
    el.style.height = height === null ? "" : `${height}px`;
  }, [draft]);

  useEffect(() => {
    if (!pending) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [pending]);

  const visibleConversations = filterConversations(conversations, historyQuery);

  function closeHistory() {
    setHistoryOpen(false);
    historyToggleRef.current?.focus();
  }

  useEffect(() => {
    if (!historyOpen) return;
    historyCloseRef.current?.focus();
    function onKey(event) {
      if (event.key === "Escape") closeHistory();
      if (event.key === "Tab") {
        const drawer = document.getElementById("national-chat-history");
        if (drawer) {
          const focusables = Array.from(drawer.querySelectorAll("button:not([disabled]), a[href], input:not([disabled])"));
          const target = chatDrawerTabTarget({ key: event.key, shiftKey: event.shiftKey }, focusables.indexOf(document.activeElement), focusables.length);
          if (target !== null) {
            event.preventDefault();
            const element = target === "first" ? focusables[0] : focusables[focusables.length - 1];
            element?.focus();
          }
        }
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [historyOpen]);

  function selectConversation(id) {
    const entry = conversations.find(conversation => conversation.id === id);
    if (!entry || turns.some(turn => turn.status === "loading")) return;
    focusAfterRef.current = null;
    if (entry.id !== conversationId || entry.turns !== turns) {
      skipSaveRef.current = true;
      skippedTurnsRef.current = entry.turns;
    }
    setHistoryOpen(false);
    setConversationId(entry.id);
    setTurns(entry.turns);
    setDraft("");
    setCopyNotice({ id: null, text: "" });
    setArrivalNotice("");
    inputRef.current?.focus();
  }

  function startNewConversation() {
    focusAfterRef.current = null;
    setTurns([]);
    setConversationId(String(Date.now()));
    setDraft("");
    setSaveFailed(false);
    setCopyNotice({ id: null, text: "" });
    setArrivalNotice("");
    inputRef.current?.focus();
  }

  function deleteConversation(id) {
    if (turns.some(turn => turn.status === "loading")) return;
    if (!window.confirm("刪除這段對話紀錄？刪除後無法復原。")) return;
    const focusId = conversationFocusAfterDelete(visibleConversations, id);
    const storage = getChatStorage(window);
    const next = removeConversation(loadConversations(storage), id);
    const saved = saveConversations(storage, next);
    if (id === conversationId) startNewConversation();
    setConversations(next);
    setSaveFailed(!saved);
    if (focusId !== null) {
      Array.from(document.getElementById("national-chat-history")?.querySelectorAll("button[data-conversation-id]") ?? []).find(button => button.dataset.conversationId === focusId)?.focus();
    } else if (historyOpen) {
      historyCloseRef.current?.focus();
    } else {
      inputRef.current?.focus();
    }
  }

  function clearAllConversations() {
    if (turns.some(turn => turn.status === "loading")) return;
    if (!window.confirm("清除這個瀏覽器裡的全部對話紀錄？清除後無法復原。")) return;
    const cleared = clearConversations(getChatStorage(window));
    if (!cleared) { setClearFailed(true); return; }
    setClearFailed(false);
    setHistoryQuery("");
    setConversations([]);
    setHistoryOpen(false);
    startNewConversation();
  }

  function focusAfterAnswer() {
    if (focusAfterRef.current === null && stopButtonRef.current !== null && document.activeElement === stopButtonRef.current) focusAfterRef.current = "stop";
  }

  async function ask(text, baseTurns = turns) {
    if (!GATEWAY || !text.trim() || baseTurns.some(turn => turn.status === "loading")) return;
    if (focusAfterRef.current === null && typeof HTMLButtonElement === "function" && document.activeElement instanceof HTMLButtonElement) focusAfterRef.current = "stop";
    const history = chatHistory(baseTurns);
    const id = Date.now();
    const controller = new AbortController();
    abortRef.current = controller;
    setArrivalNotice("");
    setTurns(previous => [...previous, { id, question: text.trim(), status: "loading", data: null, error: "" }]);
    setDraft(current => chatDraftAfterSend(current, text));
    try {
      const response = await fetch(buildAskUrl(GATEWAY), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildAskBody(text, history)), cache: "no-store",
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(CHAT_ASK_TIMEOUT_MS)]),
      });
      let json;
      try { json = await response.json(); }
      catch { throw Object.assign(new Error(), { status: response.status, code: "INVALID_RESPONSE" }); }
      if (!response.ok) throw Object.assign(new Error(), { status: response.status, code: json?.error });
      const data = validateAskResponse(json);
      focusAfterAnswer();
      setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, status: "done", data } : turn));
      setArrivalNotice(chatArrivalAnnouncement(data));
    } catch (reason) {
      const message = chatErrorMessage(reason);
      focusAfterAnswer();
      setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, status: "error", error: message } : turn));
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function stopAsking() {
    focusAfterRef.current = "retry";
    abortRef.current?.abort();
  }

  function retry(id) {
    const target = retryTarget(turns, id);
    if (!target) return;
    focusAfterRef.current = "stop";
    setTurns(target.turns);
    ask(target.question, target.turns);
  }

  async function copyTurn(turn) {
    const text = withOfficialLinks(answerCopyText(turn.question, chatLeadFirstAnswer(turn.data?.answer), turn.data?.records), [...chatAnswerFooter(turn.data?.answer).officialLinks, ...chatCityLawLinks(turn.data?.answer, turn.data?.filters)]);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopyNotice({ id: turn.id, text: "已複製答案與出處。" });
    } catch {
      setCopyNotice({ id: turn.id, text: "無法自動複製，請手動選取回答文字。" });
    }
  }

  async function copyShareLink(turn) {
    const url = chatShareUrl(window.location.href, turn);
    if (!url) { setCopyNotice({ id: turn.id, text: "無法產生這題的連結。" }); return; }
    try {
      await navigator.clipboard.writeText(url);
      setCopyNotice({ id: turn.id, text: "已複製這題的連結，開啟後會自動重問這一題。" });
    } catch {
      setCopyNotice({ id: turn.id, text: `無法自動複製，請手動複製這個連結：${url}` });
    }
  }

  async function copyConversation() {
    const text = chatConversationCopyText(turns);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopyNotice({ id: "conversation", text: "已複製整段對話與出處。" });
    } catch {
      setCopyNotice({ id: "conversation", text: "無法自動複製，請手動選取回答文字。" });
    }
  }

  function regenerate(id) {
    const target = regenerateTarget(turns, id);
    if (!target) return;
    focusAfterRef.current = "stop";
    setCopyNotice({ id: null, text: "" });
    setTurns(target.turns);
    ask(target.question, target.turns);
  }

  function editQuestion(id) {
    const target = editTarget(turns, id);
    if (!target) return;
    focusAfterRef.current = null;
    setCopyNotice({ id: null, text: "" });
    setArrivalNotice("");
    setTurns(target.turns);
    setDraft(target.question);
    inputRef.current?.focus();
  }

  return <main className="national-chat" aria-labelledby="national-chat-title">
    <h1 id="national-chat-title">問一句</h1>
    <p>回答只依本站收錄的官方公開紀錄。</p>
    <p>對話紀錄只存在這個瀏覽器。</p>
    {!GATEWAY && <p role="status">全國資料查詢服務尚未設定，目前無法提問。</p>}
    {saveFailed && <p role="status">無法儲存對話紀錄，重新整理後對話會消失。</p>}

    {turns.length === 0 && <p className="national-chat-coverage">{CHAT_COVERAGE_TEXT}</p>}
    {turns.length === 0 && <div className="national-chat-starters" role="group" aria-label="常用問法">
      {CHAT_STARTER_QUESTIONS.map(item => <button key={item.label} type="button" className="national-chat-starter" onClick={() => ask(item.question)}><span className="national-chat-starter-label">{item.label}</span><span className="national-chat-starter-question">{item.question}</span></button>)}
    </div>}

    <button type="button" className="national-chat-tool" onClick={startNewConversation} disabled={turns.some(turn => turn.status === "loading")}>新對話</button>
    <button type="button" className="national-chat-tool" onClick={copyConversation} disabled={turns.some(turn => turn.status === "loading") || chatConversationCopyText(turns) === ""}>複製整段對話</button>
    {copyNotice.id === "conversation" && <p role="status">{copyNotice.text}</p>}
    <button type="button" className="national-chat-history-toggle" ref={historyToggleRef} aria-expanded={historyOpen} aria-controls="national-chat-history" onClick={() => setHistoryOpen(true)}>對話紀錄</button>
    <nav id="national-chat-history" className={historyOpen ? "national-chat-history is-open" : "national-chat-history"} aria-label="對話紀錄">
      <button type="button" className="national-chat-history-close" ref={historyCloseRef} onClick={closeHistory}>關閉對話紀錄</button>
      <h2>對話紀錄</h2>
      <p>只存在這個瀏覽器</p>
      {conversationLimitNote(conversations) && <p className="national-chat-history-limit">{conversationLimitNote(conversations)}</p>}
      {conversations.length > 0 && <>
        <label htmlFor='national-chat-history-search'>搜尋對話紀錄</label>
        <input id='national-chat-history-search' type='search' value={historyQuery} onChange={e => setHistoryQuery(e.target.value)} />
      </>}
      {conversations.length === 0 ? <p>還沒有對話紀錄。</p> : visibleConversations.length === 0 ? <p role='status'>沒有符合的對話。</p> : <ul>
        {conversationListItems(visibleConversations, conversationId).map(item => <li key={item.id}>
          <button type="button" aria-current={item.active ? "true" : undefined} data-conversation-id={item.id}
            onClick={() => selectConversation(item.id)} disabled={turns.some(turn => turn.status === "loading")}>{item.title}
            {conversationDateLabel(item.updatedAt) && <span className="national-chat-history-date">{conversationDateLabel(item.updatedAt)}</span>}</button>
          <button type="button" className="national-chat-history-delete" aria-label={`刪除對話「${item.title}」`} onClick={() => deleteConversation(item.id)} disabled={turns.some(turn => turn.status === "loading")}>刪除</button>
        </li>)}
      </ul>}
      {conversations.length > 0 && <button type="button" className="national-chat-history-clear" onClick={clearAllConversations} disabled={turns.some(turn => turn.status === "loading")}>清除全部對話紀錄</button>}
      {clearFailed && <p role="status">無法清除對話紀錄，請改用瀏覽器設定清除網站資料。</p>}
    </nav>
    {historyOpen && <div className="national-chat-history-backdrop" aria-hidden="true" onClick={closeHistory} />}
    <ol className="national-chat-thread" aria-label="對話內容">
      {turns.map((turn, index) => {
        const suggestible = chatShowsSuggestions(turns, index);
        const followUps = suggestible ? chatFollowUpSuggestions(turn.question, turn.data) : [];
        const retries = suggestible ? chatEmptyRetrySuggestions(turn.question, turn.data) : [];
        const notes = turn.status === "done" ? chatAnswerNotes(turn.question, turn.data) : { understood: "", kindLabel: "" };
        const adjustments = turn.status === "done" ? chatQueryAdjustments(turn.data?.notice) : [];
        const searchPath = turn.status === "done" ? chatSearchPagePath(turn.data) : "";
        const otherRecords = turn.status === "done" ? chatOtherRecords(turn.data?.answer, turn.data?.records) : { items: [], total: 0 };
        const timeLabel = chatTurnTimeLabel(turn);
        return <li key={turn.id} id={`chat-turn-${turn.id}`}>
        <p className="national-chat-question"><span className="national-visually-hidden">你問：</span>{turn.question}</p>
        {timeLabel !== "" && <p className="national-chat-question-time">{timeLabel}</p>}
        <div className="national-chat-answer">
          <h2 className="national-visually-hidden">{`第 ${index + 1} 題的回答`}</h2>
          {turn.status === "loading" && <p aria-hidden="true">{chatPendingStatus(now - turn.id)}</p>}
          {turn.status === "loading" && <p role="status" className="national-visually-hidden">{chatPendingAnnouncement(now - turn.id)}</p>}
          {turn.status === "loading" && <button type="button" ref={stopButtonRef} className="national-chat-action" onClick={stopAsking}>停止</button>}
          {turn.status === "error" && <p role="alert">{turn.error}</p>}
          {turn.status === "error" && index === turns.length - 1 && !turns.some(t => t.status === "loading")
            && <button type="button" ref={retryButtonRef} className="national-chat-action" onClick={() => retry(turn.id)}>重試</button>}
          {turn.status === "done" && (turn.data?.answer
            ? <>
              <ChatAnswer turn={turn} />
              {notes.kindLabel && <p className="national-chat-kind">{notes.kindLabel}</p>}
            </>
            : <p>{chatNoAnswerMessage(turn.data)}</p>)}
          {notes.understood && <p className="national-chat-understood">{notes.understood}</p>}
          {adjustments.length > 0 && <p className="national-chat-adjustments">查詢調整：{adjustments.join(" ")}</p>}
          {turn.status === "done" && otherRecords.total > 0 && <details className="national-chat-more national-chat-records"><summary>其他查到的紀錄（{otherRecords.total} 筆，回答未引用）</summary><ul>
            {otherRecords.items.map(item => <li key={item.id}>
              {item.kindLabel !== "" && `${item.kindLabel}｜`}{item.title}｜{item.authority}｜{item.dateLabel}{" "}
              {item.url === null ? "官方連結無法驗證" : <a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`開啟官方原文（另開視窗）：${item.title}`}>官方原文</a>}
            </li>)}
          </ul>
          {otherRecords.total > otherRecords.items.length && <p>只列出前 {otherRecords.items.length} 筆。</p>}
          </details>}
          {searchPath !== "" && <p className="national-chat-search-link"><Link href={searchPath}>到查詢頁看相同條件的所有紀錄</Link></p>}
          {turn.status === "done" && turn.data?.answer
            && <button type="button" aria-label={chatCopyButtonLabel(turn.question, index)} className="national-chat-action" onClick={() => copyTurn(turn)}>複製</button>}
          {turn.status === "done" && turn.data?.answer
            && <button type="button" aria-label={`複製第 ${index + 1} 題的連結`} className="national-chat-action" onClick={() => copyShareLink(turn)}>複製連結</button>}
          {turn.status === "done" && index === turns.length - 1 && !turns.some(t => t.status === "loading")
            && <button type="button" className="national-chat-action" onClick={() => regenerate(turn.id)}>重新產生</button>}
          {(turn.status === "done" || turn.status === "error") && index === turns.length - 1 && !turns.some(t => t.status === "loading")
            && <button type="button" className="national-chat-action" onClick={() => editQuestion(turn.id)}>修改問題</button>}
          {copyNotice.id === turn.id && <p role="status">{copyNotice.text}</p>}
          {followUps.length > 0 && <div className="national-chat-starters national-chat-followups" role="group" aria-label="追問建議">
            {followUps.map(item => <button key={item.question} type="button" onClick={() => ask(item.question)} disabled={turns.some(t => t.status === "loading")}>{item.question}</button>)}
          </div>}
          {retries.length > 0 && <div className="national-chat-starters national-chat-followups" role="group" aria-label="改問建議">
            <p>可以改問：</p>
            {retries.map(item => <button key={item.question} type="button" onClick={() => ask(item.question)} disabled={turns.some(t => t.status === "loading")}>{item.question}</button>)}
          </div>}
        </div>
      </li>;
      })}
    </ol>
    <p role="status" aria-live="polite" className="national-visually-hidden">{arrivalNotice}</p>

    <form className="national-chat-composer" onSubmit={e => { e.preventDefault(); ask(draft); }}>
      <label htmlFor="national-chat-input">輸入問題</label>
      <textarea id="national-chat-input" ref={inputRef} placeholder="輸入問題，Enter 送出" rows={1} maxLength={CHAT_QUESTION_LIMIT} value={draft} aria-describedby={draftCount !== "" ? "national-chat-count" : undefined}
        onChange={e => setDraft(e.target.value)}
        onKeyDown={e => { if (shouldSubmitOnKey({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode })) { e.preventDefault(); ask(draft); } }} />
      {draftCount !== "" && <span id="national-chat-count" className="national-chat-count">{draftCount}</span>}
      <button className="pq-btn-primary" type="submit" disabled={!GATEWAY || !draft.trim() || turns.some(t => t.status === "loading")}>送出</button>
    </form>
  </main>;
}
