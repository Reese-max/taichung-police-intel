"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import V2DailyDashboard from "./V2DailyDashboard.js";
import PoliceNewsSection from "./PoliceNewsSection.js";
import { buildChatPath } from "../lib/national-search.js";
import { resolveNewsHref } from "../lib/unified-host.js";

const destinations = [
  ["/", "概覽"],
  ["/public-query/", "公開查詢"],
  ["/weekly/", "本週議題"],
  ["/national/", "全國資料"],
  ["/research/", "公開研究"],
  ["/tracking/", "我的追蹤"],
  ["/live/", "會議導航"],
  ["/sources/", "來源狀態"],
  ["/about/", "關於"],
];

const NEWS_DASHBOARD_URL = "https://taiwan-intel-dashboard.pages.dev/";
const sharedNav = [
  { href: "/national/", label: "查詢" },
  { href: "/national/ask/", label: "問一句" },
  { href: "/national/?kind=council_qa", label: "議會備詢" },
  { href: NEWS_DASHBOARD_URL, label: "新聞", external: true },
  { href: NEWS_DASHBOARD_URL, label: "地圖", external: true },
];

const HOME_COMMON_QUESTIONS = [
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

export default function GovIntelFrame({ children }) {
  const pathname = usePathname();
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
  const route = pathname?.startsWith(`${basePath}/`)
    ? pathname.slice(basePath.length)
    : pathname;
  const home = route === "/" || route === "";
  const normalized = route?.replace(/\/$/, "") || "/";
  const [newsHref, setNewsHref] = useState(NEWS_DASHBOARD_URL);
  useEffect(() => {
    setNewsHref(resolveNewsHref(NEWS_DASHBOARD_URL, window.location.hostname));
  }, []);
  // Keep the current page visible when the mobile nav row scrolls sideways.
  useEffect(() => {
    document.querySelector('.govintel-header nav [aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [normalized]);
  return (
    <>
      <a className="govintel-skip" href="#govintel-content">跳至主要內容</a>
      <header className={`govintel-header${normalized === "/national" ? " national-header" : ""}`}>
        <Link href="/" className="govintel-brand">
          <strong>警察工作知識查詢</strong>
          <span>給警察同仁的官方公開資料查詢</span>
        </Link>
        <nav aria-label="主要導覽">
          {sharedNav.map((item) => (
            item.external ? (
              <a key={item.label} href={item.href === NEWS_DASHBOARD_URL ? newsHref : item.href}>{item.label}</a>
            ) : (
              <Link key={item.label} href={item.href} aria-current={(item.label === "查詢" && normalized === "/national") || (item.href === "/national/ask/" && normalized === "/national/ask") ? "page" : undefined}>{item.label}</Link>
            )
          ))}
          {destinations.filter(([href]) => href !== "/national/").map(([href, label]) => (
            <Link key={href} href={href} aria-current={normalized === (href.replace(/\/$/, "") || "/") ? "page" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
      </header>
      <div id="govintel-content" tabIndex={-1}>
        {home ? (
          <>
            <section className="govintel-intro" aria-labelledby="govintel-intro-title">
              <h1 id="govintel-intro-title">警察工作知識，一次查到官方原文</h1>
              <p>給警察同仁的公開資料查詢：議員問過警察局什麼、警察局怎麼答、警政署新聞稿、刑事局破案快訊、打詐執行成效、憲法法庭判決、大法官解釋、開放資料集、警政署法規命令與法規草案預告、立法院議案、政府採購與警政署警政統計通報，用一句話就能查；每筆結果都附官方原文連結，官方未提供日期者會註明。追蹤條件只存在這台瀏覽器。</p>
              <form className="govintel-home-search" role="search" action={`${basePath}/national/`} method="get">
                <label htmlFor="govintel-home-q">查官方資料</label>
                <input id="govintel-home-q" name="q" type="search" required maxLength={1000} placeholder="例如：酒駕、詐騙、監視器" />
                <button type="submit">查詢</button>
              </form>
              <div className="govintel-home-questions" role="group" aria-label="常用問法">
                <span>常用問法</span>
                {HOME_COMMON_QUESTIONS.map((item) => <Link key={item.label} href={buildChatPath(item.question)} title={item.question}>{item.label}</Link>)}
              </div>
              <div><Link href="/national/">開始查詢</Link><Link href="/national/?topic=police">只看警政相關資料</Link><Link href="/tracking/">管理我的追蹤</Link><Link href="/about/">第一次使用？看三分鐘導覽</Link></div>
            </section>
            <PoliceNewsSection />
            <V2DailyDashboard />
            <details className="legacy-system-details">
              <summary>歷史議會原型、資料來源與影音證據</summary>
              <div className="legacy-system-content">{children}</div>
            </details>
          </>
        ) : children}
      </div>
    </>
  );
}
