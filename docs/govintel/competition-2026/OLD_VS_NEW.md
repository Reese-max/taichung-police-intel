# GovIntel AI－既有作品與本次新增範圍

固定既有基準：2026-09-30 `562141e396c693e115b3fce10594c434c401a58e`；新增工程基準：2026-10-06 已合併、發布及匿名驗收的 `5e2298c8db12ec2631dbd8dac11c14599133dcc6`。下表對照兩個固定版本。[檔案差異](closure-20261006/old-new-file-delta.json)及[現況](CURRENT_STATUS.md)各有證據。官方創新比例、獲獎紀錄及必要權利人同意仍待確認。

| 項目 | 既有基準 | 本次新增及驗收邊界 |
|---|---|---|
| 使用者與入口 | 議會資訊、brief、health／gap 與官方影音導覽 | 民眾公開查詢與同瀏覽器條件追蹤頁已發布。正式資料權利尚未准入，受限拒答與正值成功分開。 |
| 查詢 | metadata／Gateway、版本及 evidence 技術基礎 | 可見地區、議題、路段、期間；日期／來源缺口與原文依據。正式核准原文成功路徑仍待 #161。 |
| 追蹤 | local-first handoff／Review Inbox | 保存、修改、重載、取消、清除通過正式 browser；合成延長、已讀與解除另有 22 項 CI UI。沒有背景推播／跨裝置或真人跨日成果。 |
| 研究與 AI | locatedfacts／規則、融合技術與 fixture | `/research/`、文件與 synthesis 路徑及聊天工具已合併；正式 provider 停用且在傳輸前 `RIGHTS_BLOCKED`。免費模型的 12 題合成診斷不能當正式增益。 |
| 背景資料 | 人口、法規、統計與機關清冊候選 | D1 固定 112Y12M 已取得，臺中 29 區及正式 UI 值通過；D2 原檔 403／CRS 未驗。沒有背景效益或管轄驗收。 |
| 來源 | 五個 legacy active 與影音導覽 | 四類候選維持未 promotion；交通／市政 7 有效日、消防 1 日、警政 0 日。完整性與人員權利覆核另驗。 |
| 發布與恢復 | protected-main 阻擋及早期失敗告警缺口 | publication-state 生命週期、匿名五檔 hash、Pages／Worker 綁定已正式運作；真實隔離 artifact 失敗／恢復通知送達 #20。實際 deploy 失敗／raw purge 仍待驗。 |
| 使用者回報 | 沒有此次資料更正入口 | 靜態資料問題表單入口已發布，不自動附帶私人條件。尚缺接案人員、處理時限與真實更正案例。 |
| 評測 | 既有技術評測與合成 fixtures | 同 cutoff、事件切分、A/B/C 與 semantic-off 協定、可重播工具；20 事件／60 原件與真人比較仍未跑。 |

[驗收包](closure-20261006/README.md)固定程式樹、資料、policy、CI、正式 browser 及告警收據；[依賴授權清單](closure-20261006/dependency-license-inventory.json)僅記已觀察的宣告授權，不自行授權無 LICENSE 的作品。舊競賽 deadline、Kiro credits 與舊影片保留在 [Historical](../historical/README.md)，不當目前功能或本次已核准資格。
