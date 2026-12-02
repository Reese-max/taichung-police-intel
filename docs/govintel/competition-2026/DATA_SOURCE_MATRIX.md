# GovIntel AI－資料來源與取得狀態

**2026-11-17 退役：** 擁有者決定移除 S-019、S-029、S-033、S-034：前兩者憑證 hostname mismatch 且只剩公告頁，S-033 回傳公告 HTML 而非 RSS，S-034 網域 NXDOMAIN、替代網域同路徑 502。現行 active 為 S-004／S-006／S-007／S-009；候選觀察為 S-001／S-032／S-031，Pages 候選為 S-001／S-032。這次只重建現行發布投影，保留原收集時間；下列日期化歷史收據不改寫，未重新連網收集、未部署驗證。

文件更新 2026-11-17（退役更新；下列 production 收據保留原日期）。active 來源以[核准 policy](../source-policy.approved.json)為準，catalog、入口可取得與 fixture 不代表正式啟用。最新具日期的 production 觀察見[CURRENT_STATUS](CURRENT_STATUS.md)。

## 已核准基線

| ID | 官方入口／用途 | 目前邊界 |
|---|---|---|
| S-004 | [臺中市議會議事日程](https://www.tccc.gov.tw/wb_download13.asp?uno=&cno=49) | `PRODUCTION_ACTIVE`；health、日期窗口與 freshness 分開。 |
| S-006 | [臺中市議會質詢順序](https://www.tccc.gov.tw/wb_download13.asp?uno=&cno=50) | `PRODUCTION_ACTIVE`；單源結果不能代表所有公共公告。 |
| S-007 | [議事錄 API](https://yishi.tccc.gov.tw/api/ProceedingsBackWeb/FrontList) | `PRODUCTION_ACTIVE`；這是需參數的 API endpoint，直接無參數 GET 回 400，不是可點開的文件；參數化 collector receipt 為`STALE`，不因 HTTP 成功改成新鮮。 |
| S-009 | [各項提案 API](https://yishi.tccc.gov.tw/api/Proposal/FrontList) | `PRODUCTION_ACTIVE`；這是需參數的 API endpoint，直接無參數 GET 回 400；保留缺日期、窗口與查詢範圍限制。 |
| S-029 | 市府議會專案報告 | 2026-11-17 退役；憑證 hostname mismatch，入口只剩公告頁。10/7 固定回讀僅為歷史證據。 |
| S-010 | [市議會官方影音](https://www.tccc.gov.tw/) | 既有 evidence navigation，transcript 只作導航；未列入定期 collector 的 active 集合。 |

2026-10-05 01:13 Asia/Taipei 的歷史五來源 publication 為 `PARTIAL`，對應 generation `CR-DEMO-20261004-EVENING-SCHEDULE`，generated `2026-10-04T23:26:28+08:00`。較新的公開資料與來源狀態請依[現況](CURRENT_STATUS.md)所列日期化證據解讀。

2026-10-05 22:18 Asia/Taipei 的只讀連結核對：上述議會首頁／日程／順序與兩個 data.gov.tw dataset 入口為 HTTP 200；S-029 官方報告 index 為 503，故保留 `FAILED`／LKG 缺口，不移除其原始官方 URL 或換來源冒充恢復。API 無參數 400 不等於 collector 已失效；需依其正確請求與資料 receipt 分別判斷。

## v6 首期四類候選

| ID／類別 | 證據 | 狀態與獨立驗收要求 |
|---|---|---|
| S-001 警政 | [catalog](../source-catalog.v2.json)、[observation workflow](../../../.github/workflows/candidate-source-observation.yml) | `CANDIDATE_CANARY`；列表／詳細內容、日期、完整性、失敗與權利。 |
| S-032 交通 | 同上 | `CANDIDATE_CANARY`；路段、日期、例外與更正依原機關公告。 |
| S-033 市政 | 2026-11-17 退役 | RSS 入口回傳公告 HTML，已移出現行候選與 promotion plan。 |
| S-031 消防 | 同上 | `CANDIDATE_CANARY`；短生命週期 snapshot 附觀測時間／涵蓋；消失不等於解除，列數不等於完整事件數。 |

歷史 `main@562141e` 的獨立 workflow 漏了 S-019；當時已合併補入並要求五個計畫來源各有有效觀察日，避免漏驗。這沒有製造七日證據，也沒有把 v6 首期四類改成五類。[10/6 原始窗口驗算](../source-reviews/2026-10-06/candidate-window-actual.json)：S-032／33 各 7 有效日、S-031 1 日、S-001／19 為 0。2026-11-17 退役後 workflow 僅觀察 S-001／S-032／S-031；完整性、權利／敏感內容、版本、核准 promotion 與公開 readback 另需通過，沒有每日新增 100–200 筆的證據。

## v6 指定背景資料

| 資料 | 送件／現況 | 驗收與限制 |
|---|---|---|
| D1 [SEGIS](https://segis.moi.gov.tw/STATCloud/Index)112 年 12 月鄉鎮市區人口／戶數 | 固定樣本與正式 UI 已驗；送件時未下載，本輪已取得固定 CSV、[驗證樣本](segis-112Y12M-taichung.verified.json)及[正式 browser](closure-20261006/production-browser.json) | 全國 368 記錄／臺中 29 區，代碼、人口／戶數、合計與 hash 已核對；`production_active=false`。不是目前人口、人潮或影響人數，真人用途效益未測。 |
| D2 [dataset5958](https://data.gov.tw/dataset/5958)警察機關地址名錄 | `PARTIAL`；[新版取件收據](d2-resource-observation-2026-12-03.json)保留 TGOS ZIP、1,688 列及七欄的結構稽核 | 地址抽查有門牌差異；CRS、期別、完整性與正式用途仍待驗。尚未啟用機關查詢或距離計算。 |
| S-026／S-028／其他 reference | catalog 與既有 canary／fixture | 各來源另需驗收，不因列名而變 production，背景資料不作即時事件。 |
| Taiwan Intel 媒體 | [discovery replay](../../../scripts/discovery-adapter.py)、[設計](../issue-27-discovery-adapter.md) | 固定 fixture 可重播；正式 live 與 14 日 shadow 尚需證據。72 小時、200 項、256KB 為交換上限，非每日新增。 |
| Twinkle | [混合策略](../TWINKLE_HYBRID_SOURCES.md)、[overlay](../twinkle-source-overlay.v1.json) | `DESIGN_ONLY`；與 direct-official 是取得路徑，不算兩個原始佐證。不是 v6 首期必備 runtime。 |

每筆結果保留官方 URL、文件版本／hash、發布／觀測／適用時間與未知欄位。健康、過期、部分涵蓋、來源失敗與有效零筆各自呈現；資料取得限制不得被高 fixture 分數掩蓋。

D1 由官方固定期別頁的原生 CSV 下載流程取得；同頁 JSON open service 回傳的是 **114Y12M**，不是 112Y12M，未用它覆寫歷史樣本。原始 CSV SHA256 `95500e06310098d4c194a26e4aeba00e7142d5c9e441a62fe18f71250d65496b`；變更聲明與授權／來源均在樣本。其他人口 dataset 也不能替代本期。D2 的舊版 403 保留於[歷史收據](background-source-observations-2026-10-05.json)；新版使用官方目錄當前所列的下載連結。兩個 Twinkle 既有連線需重新認證。

## 2026-10-06 晚間更新

[真實手動晚間蒐集](closure-20261006/evening-collection.json)已取得 S-029 原 WWW 資源，source health PASS／COMPLETE_ZERO；官方日期仍 2026-07-24／STALE，不把取得時間冒成更新。較早 FAILED／LKG receipt 不改寫。S-019 的 schema probe HTTP 200／NO_DRIFT 只算一次實際連線；有效 canary 日數仍依另存原始 observation 驗算。S-001 未恢復。Gateway 初次 503／workflow failure 與後來完整匿名回讀 PASS 分別留證，不以 HTTP 200 取代版本／hash。

10/6 22:06 Asia/Taipei 的[新一輪真實 canary](closure-20261006/current-candidate-observation.json)已獨立留證：S-019 有第一個有效當地日；S-031 仍只有同一天的 1 日，重跑不增加日數。當時 S-032／33 仍需權利及獨立完整性，S-001 失敗；全部未 promotion。較早七日窗口及其失敗不改寫；2026-11-17 退役後不再要求 S-019／S-033 累積觀察日。

## 2026-10-07 有界取得進度

[PR #177 五檔及日期回讀](closure-20261007-pr177/production-bytes.json)保留未知首次發布日期與陳舊限制；[15 項目標](../source-acquisition-targets.v1.json)區分列表、詳頁／附件、粒度、權利與業務完整性。[S028／人口結構對帳](../reference-grain-reconciliation-v2-20261007.json)只核對候選 schema 鍵與值字串，不允許自行加總／去重。S034／D2 的拒絕路徑不繞行，candidate 仍未 promotion。
