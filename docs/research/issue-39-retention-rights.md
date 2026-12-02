# #39 來源權利、保存期限與撤回執行

**建議：`RECOMMEND_BUILD`，限隔離環境的到期／撤回執行與查詢重建驗收。** 現有政策編譯、公開欄位與 dry-run 足以當基礎。先選一種有明確 TTL 的合成短時資料及一種合成議會文件，驗證到期後的所有副本和稽核收據。擁有者可另決定首個正式資源的條款、用途、期限與負責人。此文件沒有核准任何資料的保存、全文／片段重發、對外模型傳輸或正式資料刪除。

## 截至 2026-12-02 的範圍

Issue 仍開啟，基準為 `573ebf2bd4515df8ff73cd8de12f8658d6c03ece`。10/6–7 的 RIGHTS_BLOCKED、部署與覆核是當日收據。11/13 擁有者決定允許以 AI 擔任覆核者、調整來源 class，並由 PR #242 綁定核准快照。現行四個 active ID 是 S-004、S-006、S-007、S-009，#249 已移除 S-029 等四個不可用來源。當前政策承認 owner assertion，保留 `OWNER_DECISION_TERMS_NOT_VERIFIED` 區分權利出處。結論來自 checkout，匿名正式查詢及行政核准文件不在本次本機驗收之內。[Issue #39](https://github.com/Reese-max/taichung-police-intel/issues/39) · [#177](https://github.com/Reese-max/taichung-police-intel/pull/177) · [#237](https://github.com/Reese-max/taichung-police-intel/pull/237) · [#242](https://github.com/Reese-max/taichung-police-intel/pull/242) · [#249](https://github.com/Reese-max/taichung-police-intel/pull/249) · [#274](https://github.com/Reese-max/taichung-police-intel/pull/274)。

- #169 加強 source review hash，[#171](https://github.com/Reese-max/taichung-police-intel/pull/171)、[#173](https://github.com/Reese-max/taichung-police-intel/pull/173)、[#174](https://github.com/Reese-max/taichung-police-intel/pull/174)、[#176](https://github.com/Reese-max/taichung-police-intel/pull/176)、[#177](https://github.com/Reese-max/taichung-police-intel/pull/177) 逐批補來源清冊、私有原件檢查與 checkpoint，均屬既有技術證據。本次 GitHub Actions 查核中，#173、#174、#177 對應發布 run 均為 success；這是歷史部署資訊。 [#173 發布](https://github.com/Reese-max/taichung-police-intel/actions/runs/37593661461) · [#174 發布](https://github.com/Reese-max/taichung-police-intel/actions/runs/37597905115) · [#177 發布](https://github.com/Reese-max/taichung-police-intel/actions/runs/37615111747)。[#169](https://github.com/Reese-max/taichung-police-intel/pull/169)。
- [#211](https://github.com/Reese-max/taichung-police-intel/pull/211)（`2c68480`）已把 archive gate 接進 collector、LKG、Query Store 與 Worker。其早期版說明及 `README.md:201` 的「權利仍 UNKNOWN」應與最新編譯政策一起讀。當前 `docs/govintel/retention-rights-policy.v1.json:3` 內容是政策版本 4，`docs/govintel/source-policy.approved.json:2` 列目前核准 active 集。受治理的 metadata 查詢能力與獨立來源條款覆核分屬不同證據。

## 重查外部條款與平台邊界

以下於 2026-12-02 查閱。2026-10-06 的歷史捕捉有請求 URL、當時 hash 等欄位，證明當次頁面取得，後續應由覆核者把適用條款綁定到資源與用途。見 `docs/govintel/source-reviews/2026-10-06/source-review.pending.json:670` 起及 `docs/govintel/source-rights-review-packet-20261007.json:18`。

| 來源 | 對決策的意義 |
| --- | --- |
| [政府資料開放授權條款第 1 版](https://data.gov.tw/license) | 適用於依該條款提供的範圍，需顯名，並留意其他權利、第三人素材及個資。把具體 dataset ID、版本、適用授權 URL、條款定位及歸屬一起存入審查收據。網站可讀或有 API 只證明入口存在。 |
| [臺中市政府](https://www.taichung.gov.tw/10179/10185/13599) · [研考會](https://www.rdec.taichung.gov.tw/30103/30122/443962) · [交通局](https://www.traffic.taichung.gov.tw/content/index.asp?Parser=1,12,442) · [消防局](https://www.fire.taichung.gov.tw/content/index.asp?Parser=1,14,190) | 可重查主管機關網站的開放宣告。宣告涵蓋範圍有特別聲明素材及個資等例外。以各資源的來源與附註決定適用性。消防網站開放宣告本身不足以准入即時案件明細。 |
| [舊議會捕捉 URL](https://www.tccc.gov.tw/main.asp?cno=49&uno=59) · [議事錄查詢](https://yishi.tccc.gov.tw/minutes-search) · [議會影音規則](https://law.taichung.gov.tw/LawContent.aspx?id=GL000553) | 舊議會捕捉 URL 本次呈現議會首頁導航，議事錄查詢可辨認資源身分。議會影音規則涉及公開播出用途與會外人員轉錄申請，不能用同機關的 HTML 或 PDF 假定影音同樣可保存或送模型。四個 active 資源的條款／例外逐件審查仍待核。歷史包的 20 張逐來源覆核仍為候選證據，本次編譯的逐來源覆核數為 0。 |
| [著作權法第 9 條](https://law.moj.gov.tw/LawClass/LawSingle.aspx?flno=9&pcode=J0070017) · [個人資料保護法第 11 條](https://law.moj.gov.tw/LawClass/LawSingle.aspx?pcode=I0050021&flno=11) | 第 9 條列公文、單純為傳達事實的新聞語文著作等類型，附件來源、編排、影音和其他新聞內容需按個別作品及使用方式判定。保存期限、特定目的及更正／刪除需逐用途核對適用版本與例外。由權利聯絡人決定可否留必要識別、URL 或雜湊，因這些仍可能可連回當事人。 |
| [GitHub Actions artifact 生命週期](https://docs.github.com/en/actions/concepts/workflows-and-actions/workflow-artifacts) | artifact 有自己的 TTL。現行 `.github/workflows/pages.yml:285` 與 `candidate-source-observation.yml:105` 分別有 14／21 天設定。Git 已發布檔、Pages、索引、備份與瀏覽器快取的撤回要另外驗證。 |

## 驗收與五條回歸

| Issue 要求 | 現行結果與差距 |
| --- | --- |
| 版本 matrix、catalog 引用 rights／retention | `docs/govintel/retention-rights-policy.v1.json:152`、`:180`、`:207` 定義來源 class、儲存層和資料類型，`scripts/retention-policy.py:267` 編譯每個 catalog source，`docs/govintel/source-policy.approved.json:62` 起有核准引用。收據補齊實際資源、用途、例外與授權來源，與技術核准 hash 一起綁定。 |
| RSS／媒體 unknown → link-only，權利 unknown 不呈現為開放 | `docs/govintel/retention-rights-policy.v1.json:61`、`:218` 與 `scripts/retention-policy.py:558` 顯示媒體類型至 link-only、禁止全文／片段。當前影片 fixture 用 `OWNER_ASSERTED_PERMISSION`，試驗說明投影而非真實 unknown RSS feed 接線。TID 串接先用外部資源的 ID、URL、必要標題及權利狀態，未完成逐來源驗收的輸入停在 discovery。Taiwan Intel Dashboard checkout 3312f54 的 ``scripts/govintel-discovery.mjs:136`` 依 license 標籤產出 ``OPEN_DATA``／``REVIEW_REQUIRED``，``schemas/govintel-discovery.v1.schema.json:124`` 約束來源權利詞彙；GovIntel 仍須核對實際授權與用途。 |
| 官方撤下 → historical event／source unavailable | `scripts/retention-policy.py:558` 以明確 `source_available=false` 將官方紀錄標為 `SOURCE_NO_LONGER_AVAILABLE`，衍生項可 `RETRACTED`。既有 fixture 只是投影，仍需從實際撤回事由傳到已發布內容並區分暫時錯誤、下架、權利撤回及更正。 |
| 每層 TTL、敏感 fail closed、transient dry-run（保留 audit） | `docs/govintel/retention-rights-policy.v1.json:6`、`:180` 的短時類為七日，原始及正規化層禁止公開。其餘多個窗口為 `max_age_days=null`，planner 不會為該層自行建立數值到期。 `scripts/retention-policy.py:517`、`:676` 可拒敏感標記、缺稽核連結的到期條目，並給 dry-run；實際刪除／撤回尚無證據。 |
| 到期和 #36 重播／不復活 | `scripts/retention-policy.py:619` 投影過期原文時只保留允許欄位，`:676` 保存或明報重播限制。重建中的存檔前 gate 在 `scripts/query-store.py:181`，LKG／發布在 `online_collect.py:1978`，Worker 在 `workers/query-gateway/src/index.js:114`。完整重建仍需「撤回之後搬回舊 snapshot／LKG／備份」的真實隔離驗收。 |
| 正式 / Web / MCP | `scripts/source-governance.py:13`、`:99` 和 `workers/query-gateway/src/index.js:246` 有相符技術准入。歷史 15／20 來源完成度仍需各自簽收。正式驗收須正值與拒絕各一個，回查 catalog／policy／release ID，並與 #14、#25、#29、#48、#62、#161、#166 的真實狀態對照。 |

[離線腳本](issue-39-probe.py) 與 [原始 stdout](issue-39-probe.json) 可從 repo 根目錄以 `python -X utf8 -B docs/research/issue-39-probe.py` 重現。合成資料跑同一個 policy compiler、planner、projection 及 formal-admission 函式。以 S-031 做範例，七日後有 audit 標 `PURGE_RAW_KEEP_AUDIT`、無 audit 被擋，來源已下架的重播明標 `SOURCE_NO_LONGER_AVAILABLE_REPLAY_PARTIAL`。以 S-004 驗證無數值 TTL、下架保留核准 provenance；S-010 投影保留 link-only，過期 raw、禁止全文及範例的敏感資料沒有進投影。收據的 `dry_run=true` 可複核。核准快照的離線准入狀態為 `ADMITTED`，編譯逐來源覆核數為 0。另執行 `python -X utf8 -B -m unittest discover -s tests -p test_retention_policy.py`，56 項通過（exit 0）。此實驗使用 in-memory manifest；各實體後端連同備份的實際處置未驗。

## 最小可行範圍和交付證據

1. **權利聯絡人與擁有者先選資源。** 先以 S-004 的公開議程 metadata 為審查候選，S-031 用完全合成資料演練。資料台帳記資源 ID、URL／查閱時間／條款原始 bytes hash／定位、歸屬、政策版本與實際人員或受委託 agent 的決定。逐欄列 metadata/link、原文／片段、衍生內容、個資、raw／canonical TTL、影音、傳輸對象及撤除方式。每種用途獨立判定，沒有明確允許的 raw、第三方傳輸與新來源維持待審。同步 #25／#62、#166。若改從 S-032 開始，另完成 #14 的七日資格與明確來源切換。舊案列的 S-033 已退役。
2. **工程師在隔離環境演練一次。** 先用既有 dry-run 產生綁定來源／版本與不可變輸入清單。測試到期前、正好到期、到期後以及無稽核連結。以 approved allowlist 對 raw 檔、normalized、publication、索引、備份 restore staging、CDN／Pages 快取做可檢查的前／後狀態，輸出每層收據、重跑結果、還原測試及未完成項目。來源暫時 404 維持觀察，明確撤回或個資處置依審查結果執行。正式資料維持待批准；用去識別的 opaque reference 連結合法可留的稽核。
3. **以結果驗收。** 所有目標副本可從 active 讀路徑驗證移除或失效，時間戳以 UTC 或明確 offset 記錄。注入半途失敗後可續作、重跑不新增重複稽核結果。將舊 fixture 餵回 collector／LKG、Query Store 與 #36 replay，確認禁止本文和敏感欄位零復活，且可回查下架原因、政策 hash、來源版本與必要 provenance。備份若不能即時改寫，收據列最後可存取日／復原重套 gate 的證據與尚未解決之處。完成後由部署負責人另做已准入匿名成功及未准入明確拒絕錄證，可查當下 release、來源及政策，不把競賽部署結果當成此流程驗收。

Refs #39
