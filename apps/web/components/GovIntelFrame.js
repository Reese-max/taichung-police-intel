"use client";

import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import V2DailyDashboard from "./V2DailyDashboard.js";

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

export default function GovIntelFrame({ children }) {
  const pathname = usePathname();
  const basePath = process.env.NEXT_PUBLIC_BASE_PATH || "";
  const route = pathname?.startsWith(`${basePath}/`)
    ? pathname.slice(basePath.length)
    : pathname;
  const home = route === "/" || route === "";
  const normalized = route?.replace(/\/$/, "") || "/";
  // Keep the current page visible when the mobile nav row scrolls sideways.
  useEffect(() => {
    document.querySelector('.govintel-header nav [aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [normalized]);
  return (
    <>
      <a className="govintel-skip" href="#govintel-content">跳至主要內容</a>
      <header className={`govintel-header${normalized === "/national" ? " national-header" : ""}`}>
        <Link href="/" className="govintel-brand">
          <strong>議政雷達</strong>
          <span>議會、立法院與採購官方資訊查詢與追蹤</span>
        </Link>
        <nav aria-label="主要導覽">
          {destinations.map(([href, label]) => (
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
              <h1 id="govintel-intro-title">全國資料，一次查找</h1>
              <p>一次查找 8 個地方議會、立法院與政府採購資料，再回到官方來源核對原文與時間。追蹤條件保存在這台瀏覽器，重新開站後可看更新。</p>
              <div><Link href="/national/">搜尋全國資料</Link><Link href="/tracking/">管理我的追蹤</Link><Link href="/about/">第一次使用？看三分鐘導覽</Link></div>
            </section>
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
