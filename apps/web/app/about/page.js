import Link from "next/link";
import { buildFeedUrl } from "../../lib/national-search.js";
import { optionalFeedUrl } from "../../lib/about-feed.js";
import "./about.css";

export const metadata = {
  title: "關於｜警察工作知識查詢",
  description: "三分鐘了解警察工作知識查詢能查什麼、怎麼試用、AI 使用範圍、限制與成效證據。",
};

const ASK_DISCLOSURE = {
  model: "Gemma 4 26B",
  dailyCalls: "200",
  ipDailyCalls: "150",
};
const GATEWAY = (process.env.NEXT_PUBLIC_QUERY_GATEWAY_URL || "").trim();

export default function AboutPage() {
  const feedUrl = optionalFeedUrl(GATEWAY, buildFeedUrl);

  return <main className="about-page" aria-labelledby="about-title">
    <header className="about-hero">
      <p className="about-eyebrow">給評審與第一次使用者的三分鐘導覽</p>
      <h1 id="about-title">關於警察工作知識查詢</h1>
      <p className="about-lede">警察工作知識查詢把警察工作常用的官方公開資料集中在一個地方查詢與追蹤：六都議會質詢與答復、立法院議案、政府採購、內政部警政署警政統計通報、警政署新聞稿、打詐執行成效、開放資料集、警政署法規命令與法規草案預告、憲法法庭判決與大法官解釋、刑事局破案快訊，不必分別打開每個機關網站。每一筆紀錄都連回官方原文，官方未提供日期者會註明。</p>
      <div className="about-actions">
        <Link className="about-primary-action" href="/national/">從一句話開始試用</Link>
        <a className="about-secondary-action" href="#ai-disclosure">看 AI 使用說明</a>
        <Link className="about-secondary-action" href="/weekly/">看本週警政議題</Link>
      </div>
    </header>

    <section className="about-section" aria-labelledby="about-try-title">
      <h2 id="about-try-title">三步驟試用</h2>
      <ol className="about-steps">
        <li>
          <Link href="/national/">用一句話問全國資料</Link>
          <span>例如「台北市有沒有警察局的採購案」。也可以到 <Link href="/national/ask/">問一句</Link> 用對話方式連續追問。</span>
        </li>
        <li>
          <Link href="/tracking/">把條件加入「我的追蹤」</Link>
          <span>重新開站後可看更新；{feedUrl ? <>也可以用 <a href={feedUrl}>RSS 資訊流</a> 訂閱。</> : <>RSS 資訊流可在 /national/ 頁面取得。</>}</span>
        </li>
        <li>
          <Link href="/sources/">檢查資料新鮮度</Link>
          <span>看每個官方來源最後取得、最後成功與涵蓋狀態。</span>
        </li>
      </ol>
      <p className="about-note">台中市的公開資料也可以在 <Link href="/public-query/">公開查詢</Link> 查閱。</p>
    </section>

    <section className="about-section" id="ai-disclosure" aria-labelledby="about-ai-title">
      <h2 id="about-ai-title">AI 怎麼用在這個網站</h2>
      <ul className="about-facts">
        <li><strong>一句話提問只做篩選。</strong>/national/ 的一句話查詢會把問題送到 Cloudflare Workers AI 上的 {ASK_DISCLOSURE.model}，只把句子轉成搜尋條件：關鍵字、縣市／機關和日期。模型不決定資料類型；類型由你在搜尋表單選擇。</li>
        <li><strong>每週警政摘要。</strong>每週一自動工作只使用當週新增警政相關紀錄的官方標題，請 MiniMax-M2.7 分組整理摘要；每個重點列出來源紀錄，標示「AI 草稿」供承辦人覆核，失敗時退回規則分組。<Link href="/weekly/">查看本週議題</Link>。</li>
        <li><strong>紀錄不是 AI 內容。</strong>搜尋結果來自官方來源，官方紀錄本身不會由 AI 生成或改寫；請由每筆紀錄的官方連結核對原文。</li>
        <li><strong>AI 不可用就退回規則。</strong>模型關閉、太慢、超過每日額度或找不到結果時，系統改用規則解析同一句問題，搜尋頁會標明這次用的是 AI 解析還是規則解析。</li>
        <li><strong>有每日上限。</strong>全站每日最多 {ASK_DISCLOSURE.dailyCalls} 次，每個 IP 每日最多 {ASK_DISCLOSURE.ipDailyCalls} 次，每天上午 8 點重新計算。</li>
        <li><strong>不要放個人資料。</strong>問題會送到模型服務解析，請勿輸入姓名、身分證字號、電話、地址或其他個人資料。</li>
        <li><strong>關閉中的功能不算上線。</strong>公開研究的模型功能目前關閉，因此本頁不把這些功能描述為可使用功能。</li>
      </ul>
    </section>

    <section className="about-section" aria-labelledby="about-built-title">
      <h2 id="about-built-title">這個網站怎麼做出來</h2>
      <p>網站程式由 AI 編碼工具 OpenAI Codex（GPT）、Devin、OpenCode（DeepSeek）撰寫，並由 Paperclip 任務系統派工；Claude Code（Anthropic）負責規劃任務、撰寫驗收測試與審查。每個變更合併前都要通過自動化測試（CI）。</p>
      <p><a href="https://github.com/Reese-max/taichung-police-intel" target="_blank" rel="noreferrer">開啟公開原始碼倉庫</a></p>
    </section>

    <section className="about-section" aria-labelledby="about-limits-title">
      <h2 id="about-limits-title">限制</h2>
      <ul className="about-plain-list">
        <li>資料新鮮度以各官方來源為準；請看 <Link href="/sources/">來源狀態</Link>。</li>
        <li>有些議會紀錄沒有可驗證日期，日期篩選可能找不到它們。</li>
        <li>關鍵字搜尋只比對用字，官方用不同說法時可能漏掉。</li>
        <li>AI 解析可能失敗；失敗時會退回規則解析，結果仍要人工核對。</li>
      </ul>
    </section>

    <section className="about-section" aria-labelledby="about-evidence-title">
      <h2 id="about-evidence-title">成效證據</h2>
      <div className="about-evidence-grid">
        <article className="about-evidence-card">
          <strong className="about-evidence-number">88%</strong>
          <h3>同一主題搜尋推估省下時間</h3>
          <p>2026-11-23 的量測用 Playwright 機器時間加上 KLM 鍵擊層級模型推估：在 /national/ 查一個主題，相較逐一查 5 個可量測網站，約省 88%。這是下限，不是人工碼表研究；臺北市議會和政府電子採購網因擋下自動化瀏覽器未列入。</p>
        </article>
        <article className="about-evidence-card">
          <strong className="about-evidence-number">96.7%</strong>
          <h3>AI 議題分類跨模型一致度</h3>
          <p>30 筆標題中，分類結果有 29 筆與另一家族的獨立模型相同，一致率 96.7%。這是模型一致度，不是人工標準答案；樣本 30 筆，95% 信賴區間約 83%～99%。</p>
        </article>
      </div>
      <p className="about-note">兩個數字引用自 docs/govintel/NEXT_STEPS_2026-11-20.md 的 2026-11-23 進度列，保留原文件的限制。</p>
      <ul className="about-plain-list">
        <li><Link href="/trial/">效益計時試用</Link>：同仁比較人工逐站查與用議政雷達的耗時，資料只存在瀏覽器。</li>
      </ul>
    </section>
  </main>;
}
