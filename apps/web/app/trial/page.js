"use client";

import { useEffect, useMemo, useState } from "react";
import {
  TRIAL_STORAGE_KEY,
  TRIAL_TASKS,
  addTrial,
  formatDuration,
  parseTrials,
  summarizeTrials,
  trialsToCsv,
} from "../../lib/trial-timer.js";
import "../national/national.css";
import "./trial.css";

const MODE_TEXT = { manual: "人工逐站查", system: "用議政雷達" };

function csvDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function TrialPage() {
  const [entries, setEntries] = useState([]);
  const [selectedTask, setSelectedTask] = useState(TRIAL_TASKS[0].id);
  const [mode, setMode] = useState("manual");
  const [running, setRunning] = useState(null);
  const [finished, setFinished] = useState(null);
  const [elapsed, setElapsed] = useState(0);
  const [note, setNote] = useState("");
  const [message, setMessage] = useState("");
  const [storageError, setStorageError] = useState("");
  const [clearArmed, setClearArmed] = useState(false);

  useEffect(() => {
    try {
      setEntries(parseTrials(window.localStorage.getItem(TRIAL_STORAGE_KEY)));
      setStorageError("");
    } catch {
      setStorageError("無法讀取瀏覽器本機儲存；請確認瀏覽器允許本機儲存。");
    }
  }, []);

  useEffect(() => {
    if (!running) return undefined;
    const update = () => setElapsed((Date.now() - running.startedAt) / 1000);
    update();
    const interval = window.setInterval(update, 250);
    return () => window.clearInterval(interval);
  }, [running]);

  const summary = useMemo(() => summarizeTrials(entries), [entries]);
  const newestFirst = useMemo(() => [...entries].reverse(), [entries]);
  const activeSeconds = running ? elapsed : finished ? finished.seconds : 0;
  const busy = Boolean(running || finished);

  function startTimer() {
    setFinished(null);
    setNote("");
    setMessage("");
    const startedAt = Date.now();
    setRunning({ task: selectedTask, mode, startedAt });
    setElapsed(0);
  }

  function stopTimer() {
    if (!running) return;
    const seconds = Math.max(1, Math.round((Date.now() - running.startedAt) / 1000));
    setFinished({ task: running.task, mode: running.mode, seconds });
    setRunning(null);
    setElapsed(seconds);
    setMessage("計時已停止；可加備註後儲存。");
  }

  function cancelTimer() {
    setRunning(null);
    setFinished(null);
    setElapsed(0);
    setNote("");
    setMessage("已取消這次計時，未儲存。");
  }

  function saveFinished() {
    if (!finished) return;
    try {
      const next = addTrial(entries, { ...finished, note }, new Date());
      window.localStorage.setItem(TRIAL_STORAGE_KEY, JSON.stringify(next));
      setEntries(next);
      setFinished(null);
      setElapsed(0);
      setNote("");
      setMessage("已儲存這筆計時。");
      setStorageError("");
    } catch (failure) {
      setStorageError(failure.message || "無法儲存這筆計時。");
    }
  }

  function exportCsv() {
    const url = URL.createObjectURL(new Blob([trialsToCsv(entries)], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `govintel-trial-${csvDate(new Date())}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setMessage("已匯出 CSV。");
  }

  function clearAll() {
    if (!clearArmed) {
      setClearArmed(true);
      setMessage("再按一次「確認清除全部」才會刪除這個瀏覽器中的計時。");
      return;
    }
    try {
      window.localStorage.removeItem(TRIAL_STORAGE_KEY);
      setEntries([]);
      setFinished(null);
      setRunning(null);
      setElapsed(0);
      setNote("");
      setMessage("已清除全部計時。");
      setStorageError("");
    } catch {
      setStorageError("無法清除瀏覽器本機儲存。");
    }
    setClearArmed(false);
  }

  return <main className="national-page trial-page" aria-labelledby="trial-title">
    <header className="national-header trial-header">
      <div>
        <p className="trial-eyebrow">本機量測工具</p>
        <h1 id="trial-title">效益計時試用</h1>
      </div>
      <p>用同一項查詢工作，各做一次人工逐站查與用議政雷達，比較兩種方式的中位數耗時。</p>
    </header>

    <p className="trial-privacy">計時資料只保存在這個瀏覽器，不會上傳；本頁不進行網路連線。</p>

    <section className="trial-panel" aria-labelledby="trial-clock-title">
      <h2 id="trial-clock-title">1. 選工作並計時</h2>
      <div className="trial-form-grid">
        <label className="trial-field" htmlFor="trial-task">
          <span>查詢工作</span>
          <select id="trial-task" value={selectedTask} onChange={event => setSelectedTask(event.target.value)} disabled={busy}>
            {TRIAL_TASKS.map(task => <option key={task.id} value={task.id}>{task.label}</option>)}
          </select>
        </label>
        <div className="trial-mode-picker" role="group" aria-label="計時方式">
          <span>計時方式</span>
          <div>
            <button type="button" aria-pressed={mode === "manual"} onClick={() => setMode("manual")} disabled={busy}>人工逐站查</button>
            <button type="button" aria-pressed={mode === "system"} onClick={() => setMode("system")} disabled={busy}>用議政雷達</button>
          </div>
        </div>
      </div>

      <div className="trial-clock" aria-live="polite" aria-atomic="true">
        <span>{running ? `${MODE_TEXT[running.mode]}進行中` : finished ? "本次停止時間" : "目前計時"}</span>
        <strong>{formatDuration(activeSeconds)}</strong>
      </div>

      <div className="trial-actions">
        {!running && !finished && <button type="button" className="trial-primary" onClick={startTimer}>開始計時</button>}
        {running && <button type="button" className="trial-primary" onClick={stopTimer}>停止計時</button>}
        {busy && <button type="button" className="trial-secondary" onClick={cancelTimer}>取消這次計時</button>}
      </div>

      {finished && <div className="trial-save-box">
        <label className="trial-field" htmlFor="trial-note">
          <span>備註（可留空，最多 200 字）</span>
          <input id="trial-note" value={note} maxLength={200} onChange={event => setNote(event.target.value)} placeholder="例如：某縣市、關鍵字或查詢限制" />
        </label>
        <button type="button" className="trial-primary" onClick={saveFinished}>儲存這筆計時</button>
      </div>}
      <div className="trial-messages" role="status" aria-live="polite">
        {message && <p>{message}</p>}
        {storageError && <p className="trial-error">錯誤：{storageError}</p>}
      </div>
    </section>

    <section className="trial-panel" aria-labelledby="trial-summary-title">
      <div className="trial-section-head">
        <h2 id="trial-summary-title">2. 比較中位數</h2>
        <div className="trial-actions">
          <button type="button" className="trial-secondary" onClick={exportCsv}>匯出 CSV</button>
          <button type="button" className="trial-danger" onClick={clearAll}>{clearArmed ? "確認清除全部" : "清除全部"}</button>
        </div>
      </div>
      {summary.length === 0 ? <p className="trial-empty">尚無計時；同一工作要有人工與系統各至少一筆，才會顯示節省比例。</p> : <div className="trial-summary-grid">
        {summary.map(row => <article key={row.task} className="trial-summary-card">
          <h3>{row.label}</h3>
          <dl>
            <div>
              <dt>人工逐站查</dt>
              <dd>{row.manual.count} 筆・中位數 {row.manual.median === null ? "—" : formatDuration(row.manual.median)}</dd>
            </div>
            <div>
              <dt>用議政雷達</dt>
              <dd>{row.system.count} 筆・中位數 {row.system.median === null ? "—" : formatDuration(row.system.median)}</dd>
            </div>
          </dl>
          <p className="trial-saved">{row.savedPercent === null ? "兩種方式都有紀錄後顯示節省比例" : `節省 ${row.savedPercent}%`}</p>
        </article>)}
      </div>}
    </section>

    <section className="trial-panel" aria-labelledby="trial-entries-title">
      <h2 id="trial-entries-title">3. 已存計時</h2>
      {newestFirst.length === 0 ? <p className="trial-empty">還沒有已存計時。</p> : <ul className="trial-entry-list">
        {newestFirst.map((entry, index) => {
          const task = TRIAL_TASKS.find(item => item.id === entry.task);
          return <li key={`${entry.at}-${entry.task}-${entry.mode}-${index}`}>
            <div>
              <strong>{task?.label || entry.task}</strong>
              <span>{MODE_TEXT[entry.mode]}</span>
            </div>
            <div>
              <span className="trial-duration">{formatDuration(entry.seconds)}</span>
              <time dateTime={entry.at}>{new Date(entry.at).toLocaleString("zh-TW", { hour12: false })}</time>
            </div>
            {entry.note && <p>備註：{entry.note}</p>}
          </li>;
        })}
      </ul>}
    </section>
  </main>;
}
