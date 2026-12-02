"use client";

import { useEffect, useState } from "react";
import { buildFeedUrl, errorMessage, KIND_LABELS } from "../lib/national-search.js";
import {
  NATIONAL_WATCH_STORAGE_KEY,
  emptyNationalWatches,
  loadNationalWatches,
  markNationalWatchSeen,
  nationalWatchLabel,
  removeNationalWatch,
  saveNationalWatches,
} from "../lib/national-watches.js";
import { fetchAllUnseenNationalRecords } from "../lib/national-watch-fetch.js";

const GATEWAY = (process.env.NEXT_PUBLIC_QUERY_GATEWAY_URL || "").trim();
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";

export default function NationalWatchesPanel() {
  const [watchState, setWatchState] = useState(null);
  const [entries, setEntries] = useState({});
  const [storageError, setStorageError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const load = () => {
      try {
        setWatchState(loadNationalWatches(window.localStorage));
        setStorageError("");
      } catch (failure) {
        setWatchState(null);
        setStorageError(failure.message || "全國追蹤資料格式不正確，無法讀取。");
      }
    };
    load();
    const onStorage = event => {
      if (event.key === NATIONAL_WATCH_STORAGE_KEY || event.key === null) load();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useEffect(() => {
    if (!watchState || !GATEWAY) return;
    const watches = watchState.watches;
    const controller = new AbortController();
    let cancelled = false;
    setEntries(Object.fromEntries(watches.map(watch => [watch.id, { status: "loading", records: [], error: "" }])));
    for (const watch of watches) {
      fetchAllUnseenNationalRecords(watch, GATEWAY, { signal: controller.signal })
        .then(result => {
          if (!cancelled) setEntries(previous => previous[watch.id] ? { ...previous, [watch.id]: { status: "ready", ...result, error: "" } } : previous);
        })
        .catch(reason => {
          if (cancelled || reason.name === "AbortError") return;
          const code = reason.name === "TimeoutError" ? "TIMEOUT" : reason.code || reason.name;
          setEntries(previous => previous[watch.id] ? { ...previous, [watch.id]: { status: "error", records: [], error: errorMessage(reason.status, code) } } : previous);
        });
    }
    return () => { cancelled = true; controller.abort(); };
  }, [watchState]);

  const persist = (change, success) => {
    try {
      const next = change(loadNationalWatches(window.localStorage));
      saveNationalWatches(next, window.localStorage);
      setWatchState(next);
      setNotice(success);
      setStorageError("");
      return true;
    } catch (failure) {
      setStorageError(failure.message || "尚未保存全國追蹤資料。");
      return false;
    }
  };

  const markRead = watch => {
    const entry = entries[watch.id];
    if (!entry || entry.status !== "ready" || !entry.records.length) return;
    persist(latest => markNationalWatchSeen(latest, watch.id, entry.records, new Date()), "已把這筆追蹤目前顯示的新資料標為已讀。");
  };

  const clearCorrupt = () => {
    try {
      window.localStorage.removeItem(NATIONAL_WATCH_STORAGE_KEY);
      setWatchState(emptyNationalWatches());
      setEntries({});
      setStorageError("");
      setNotice("已清除全國追蹤資料。");
    } catch (failure) {
      setStorageError(failure.message || "無法清除全國追蹤資料。");
    }
  };

  const watches = watchState?.watches || [];
  return <section className="nw-panel" aria-labelledby="national-watches-title">
    <header>
      <p className="v2-eyebrow">免登入 · 保存在此瀏覽器</p>
      <h2 id="national-watches-title">全國資料追蹤</h2>
      <p>從全國資料搜尋加入條件後，這裡會比對上次查看後新收錄的官方資料；資料不會上傳。</p>
    </header>
    {notice && <p role="status">{notice}</p>}
    {storageError && <div className="lc-warning error" role="alert">
      <p>{storageError}</p>
      <button type="button" onClick={clearCorrupt}>清除全國追蹤</button>
    </div>}
    {!storageError && !GATEWAY && <p className="lc-warning error" role="alert">全國資料查詢服務尚未設定，無法檢查新資料。</p>}
    {!storageError && watchState && watches.length === 0 && <p className="nw-empty">尚未追蹤全國搜尋。<a href={`${BASE_PATH}/national/`}>到全國資料搜尋</a>，搜尋後加入我的追蹤。</p>}
    {!storageError && watches.map(watch => {
      const entry = entries[watch.id] || { status: "loading", records: [], error: "" };
      const count = entry.records.length;
      let feedUrl = "";
      try { if (GATEWAY) feedUrl = buildFeedUrl(GATEWAY, watch.filters); } catch { feedUrl = ""; }
      return <article className="nw-watch" key={watch.id}>
        <div className="nw-watch-head">
          <div>
            <h3>{nationalWatchLabel(watch)}</h3>
            <small>加入時間：{new Date(watch.created_at).toLocaleString("zh-TW", { timeZone: "Asia/Taipei", hour12: false })}</small>
          </div>
          {feedUrl && <a className="nw-rss" href={feedUrl}>訂閱 RSS</a>}
        </div>
        {entry.status === "loading" && <p role="status">正在檢查新資料…</p>}
        {entry.status === "error" && <p className="nw-error" role="alert">{entry.error}</p>}
        {entry.status === "ready" && <>
          <p className="nw-new-count">{count} 筆新資料</p>
          {count > 0 && <ul className="nw-record-list">
            {entry.records.map(row => <li key={row.id}>
              <div className="nw-record-main">
                <strong>{row.title || "標題未提供"}</strong>
                <span>{row.jurisdiction || "全國"} · {KIND_LABELS[row.kind] || row.kind || "類型未提供"}</span>
              </div>
              {row.official_url ? <a href={row.official_url} target="_blank" rel="noreferrer">官方來源</a> : <span className="nw-unverified">官方連結無法驗證</span>}
            </li>)}
          </ul>}
        </>}
        <div className="nw-actions">
          <button className="nw-primary" type="button" disabled={entry.status !== "ready" || count === 0} onClick={() => markRead(watch)}>標為已讀</button>
          <button type="button" onClick={() => persist(latest => removeNationalWatch(latest, watch.id), "已移除這筆全國追蹤。")}>移除</button>
        </div>
      </article>;
    })}
  </section>;
}
