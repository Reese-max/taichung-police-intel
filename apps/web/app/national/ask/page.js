"use client";

import { useEffect, useRef, useState } from "react";
import { buildAskUrl, buildAskBody, validateAskResponse, errorMessage } from "../../../lib/national-search.js";
import { CHAT_STARTER_QUESTIONS, shouldSubmitOnKey, chatQuestionFromQuery, chatHistory } from "../../../lib/national-chat.js";
import "../national.css";

const GATEWAY = (process.env.NEXT_PUBLIC_QUERY_GATEWAY_URL || "").trim();

export default function NationalAskPage() {
  const [turns, setTurns] = useState([]);
  const [draft, setDraft] = useState("");
  const inputRef = useRef(null);

  useEffect(() => {
    const initial = chatQuestionFromQuery(window.location.search);
    if (initial) ask(initial);
  }, []);

  async function ask(text) {
    if (!GATEWAY || !text.trim() || turns.some(turn => turn.status === "loading")) return;
    const history = chatHistory(turns);
    const id = Date.now();
    setTurns(previous => [...previous, { id, question: text.trim(), status: "loading", data: null, error: "" }]);
    setDraft("");
    try {
      const response = await fetch(buildAskUrl(GATEWAY), {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildAskBody(text, history)), cache: "no-store", signal: AbortSignal.timeout(12000),
      });
      let json;
      try { json = await response.json(); }
      catch { throw Object.assign(new Error(), { status: response.status, code: "INVALID_RESPONSE" }); }
      if (!response.ok) throw Object.assign(new Error(), { status: response.status, code: json?.error });
      const data = validateAskResponse(json);
      setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, status: "done", data } : turn));
    } catch (reason) {
      const message = errorMessage(reason.status, reason.name === "TimeoutError" ? "TIMEOUT" : reason.code || reason.name);
      setTurns(previous => previous.map(turn => turn.id === id ? { ...turn, status: "error", error: message } : turn));
    }
  }

  return <main className="national-chat" aria-labelledby="national-chat-title">
    <h1 id="national-chat-title">問一句</h1>
    <p>回答只依本站收錄的官方公開紀錄。</p>
    {!GATEWAY && <p role="status">全國資料查詢服務尚未設定，目前無法提問。</p>}

    {turns.length === 0 && <div className="national-chat-starters" role="group" aria-label="常用問法">
      {CHAT_STARTER_QUESTIONS.map(item => <button key={item.label} type="button" title={item.question} onClick={() => ask(item.question)}>{item.label}</button>)}
    </div>}

    <ol className="national-chat-thread" aria-live="polite">
      {turns.map(turn => <li key={turn.id}>
        <p className="national-chat-question">{turn.question}</p>
        <div className="national-chat-answer">
          {turn.status === "loading" && <p role="status">查詢中…</p>}
          {turn.status === "error" && <p role="alert">{turn.error}</p>}
          {turn.status === "done" && (turn.data?.answer
            ? turn.data.answer.sentences.map((sentence, index) => <p key={index}>{sentence.text}</p>)
            : <p>查不到可直接回答的官方紀錄，請換個關鍵字或指定縣市再問一次。</p>)}
        </div>
      </li>)}
    </ol>

    <form className="national-chat-composer" onSubmit={e => { e.preventDefault(); ask(draft); }}>
      <label htmlFor="national-chat-input">輸入問題</label>
      <textarea id="national-chat-input" ref={inputRef} rows={1} maxLength={200} value={draft}
        onChange={e => { setDraft(e.target.value); const el = e.target; el.style.height = "auto"; el.style.height = Math.min(el.scrollHeight, 160) + "px"; }}
        onKeyDown={e => { if (shouldSubmitOnKey({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, keyCode: e.keyCode })) { e.preventDefault(); ask(draft); } }} />
      <button className="pq-btn-primary" type="submit" disabled={!GATEWAY || !draft.trim() || turns.some(t => t.status === "loading")}>送出</button>
    </form>
  </main>;
}
