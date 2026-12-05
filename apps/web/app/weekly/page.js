"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { buildBriefUrl, validateBriefResponse } from "../../lib/national-brief.js";
import "../national/national.css";

const GATEWAY = (process.env.NEXT_PUBLIC_QUERY_GATEWAY_URL || "").trim();

export default function WeeklyPage() {
  const [state, setState] = useState({ status: "loading", brief: null });
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch(buildBriefUrl(GATEWAY), { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Request failed");
        const { brief } = validateBriefResponse(await response.json());
        if (!controller.signal.aborted) setState({ status: "ready", brief });
      } catch {
        if (!controller.signal.aborted) setState({ status: "error", brief: null });
      }
    }
    load();
    return () => controller.abort();
  }, []);
  const { status, brief } = state;
  return <main className="national-page" aria-labelledby="weekly-title">
    <header className="national-header"><h1 id="weekly-title">本週警政議題</h1></header>
    <div className="national-status" role="status" aria-live="polite">
      {status === "loading" && <p>載入中，請稍候。</p>}
      {status === "error" && <p>暫時無法取得本週摘要</p>}
      {status === "ready" && !brief && <p>第一份週報尚未產生，請稍後再來</p>}
    </div>
    {brief && <>
      <header>
        <h2>{brief.week} 起的一週</h2>
        <p>{brief.ai ? <>AI 草稿{brief.model ? `・${brief.model}` : ""}・請承辦人覆核後使用</> : "規則分組（未使用 AI）"}</p>
        <p>{brief.notice}</p>
      </header>
      {brief.items.map((item, index) => <section key={index} aria-labelledby={`weekly-item-${index}`}>
        <h2 id={`weekly-item-${index}`}>{item.heading}</h2>
        <p>{item.summary}</p>
        <ul className="national-results">
          {item.records.map(record => <li key={record.id}>
            <strong>{record.title}</strong><br />
            <small>{record.jurisdiction}</small><br />
            {record.official_url ? <a className="national-official" href={record.official_url} target="_blank" rel="noreferrer" aria-label={`查看官方來源（另開視窗）：${record.title}`}>查看官方來源</a> : <span className="national-unverified">官方連結無法驗證</span>}
          </li>)}
        </ul>
      </section>)}
    </>}
    <p><Link className="national-official" href="/national/?topic=police">只看警政相關</Link></p>
    <p>想知道能省多少時間？<Link href="/trial/">效益計時試用</Link>，比較人工逐站查與用議政雷達的耗時。</p>
  </main>;
}
