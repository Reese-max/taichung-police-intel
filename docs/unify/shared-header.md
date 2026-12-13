# 共用頁首規格

本文件訂定「警察工作知識查詢」本站與新聞站共用的頁首（shared header）規格，讓使用者在兩站之間穿梭時看到的是同一個產品。本站先行發布此規格，新聞站迴圈據以套用自己的頁首。

## 站名

警察工作知識查詢

副標題固定為：

給警察同仁的官方公開資料查詢

## 導覽順序

導覽項目的順序固定為以下五項，項目之間以全形 `｜` 分隔：

查詢｜問一句｜議會備詢｜新聞｜地圖

## 連結

每個導覽項目對應的網址如下（Markdown 表格，一項一列）：

| 導覽項目 | 網址 | 備註 |
| --- | --- | --- |
| 查詢 | https://reese-max.github.io/taichung-police-intel/national/ | 本站 |
| 問一句 | https://reese-max.github.io/taichung-police-intel/national/ask/ | 本站對話頁 |
| 議會備詢 | https://reese-max.github.io/taichung-police-intel/national/?kind=council_qa | 本站 |
| 新聞 | https://taiwan-intel-dashboard.pages.dev/ | 新聞站 |
| 地圖 | https://taiwan-intel-dashboard.pages.dev/ | 新聞站迴圈若有自己的地圖路由，以該路由取代此網址 |

連到另一個站的連結一律在同一個分頁開啟（不使用 `target="_blank"`）；目前所在站對應的導覽項目加上 `aria-current="page"` 標示。

## 顏色 token

顏色 token 直接沿用 `apps/web/app/globals.css` 的 `:root` 區塊：

| token | 值 |
| --- | --- |
| `--bg` | `#0f1923` |
| `--surface-solid` | `#162334` |
| `--text` | `#e2e8f0` |
| `--text-muted` | `#8899aa` |
| `--accent` | `#3b82f6` |
| `--border` | `rgba(255, 255, 255, 0.08)` |

## 字級與尺寸

字級與尺寸沿用 `apps/web/app/govintel.css`：

| 部位 | 值 |
| --- | --- |
| 站名 | `1.2rem` |
| 副標題 | `.8rem` |
| 導覽連結 | `.9rem`（手機版 `.85rem`） |
| 導覽連結 padding | `10px 12px` |
| 圓角 | `8px` |
| 手機版導覽最小高度 | `44px` |

手機版的導覽是單一橫向可捲動的列（不換成兩列），被截斷的末項提示還有更多項目。

## 頁面標題

新聞站的頁面標題必須是 `警察工作知識查詢｜新聞`。

## 版權

共用頁首與新聞區塊中，媒體項目只顯示標題、媒體名稱、日期與原始連結，不顯示摘要或節錄內容。

## 跨站深連結

兩站互連的深連結規格如下；網址中的參數值一律先以 `encodeURIComponent` 編碼再拼接。

| 用途 | 網址形式 | 說明 |
| --- | --- | --- |
| 關鍵字搜尋 | `https://reese-max.github.io/taichung-police-intel/national/?q=<關鍵字>` | 關鍵字以 `encodeURIComponent` 編碼，最長 1000 字；進站即自動執行關鍵字搜尋，結果顯示在「官方資料｜新聞」分頁下。新聞站的「同時查官方資料」使用此連結。 |
| 一句話問答 | `https://reese-max.github.io/taichung-police-intel/national/?ask=<問題>` | 問題以 `encodeURIComponent` 編碼，最長 200 字；進站即自動帶入「用一句話問」輸入框並作答。 |
| 對話問答 | `https://reese-max.github.io/taichung-police-intel/national/ask/?q=<問題>` | 問題以 `encodeURIComponent` 編碼，最長 200 字；進入對話頁即自動送出該題。這是唯一的問答入口，新聞站的「問 AI」使用此連結。 |
| 回連新聞站 | `https://taiwan-intel-dashboard.pages.dev/#scope=domestic&q=<關鍵字>` | 本站相關新聞區塊回連新聞站國內範圍的對應關鍵字，關鍵字同樣以 `encodeURIComponent` 編碼。 |

- 新聞站的「問 AI」必須導向對話頁 `/national/ask/?q=<問題>`，不要用查詢頁的 `/national/?q=`（那是關鍵字搜尋，把整句問題當關鍵字送進去通常查不到結果）；舊的 `/national/?ask=` 仍可用，但新連結不要再用。
- 在統一網址 https://police-knowledge.pages.dev 下，改用相對路徑 `/taichung-police-intel/national/ask/?q=<問題>`。
- 超過長度上限或格式無效的參數值會被忽略，頁面以空白狀態開啟、不顯示錯誤。

## 分工

本 repo（taichung-police-intel）擁有這份規格；新聞站迴圈在自己的 repo 中套用此規格。兩個迴圈各自只修改自己的 repo，不編輯對方的檔案。
