# 台灣轉交（source relay）：S-001、S-028、CTX-POP

## 為什麼

S-001「臺中市政府警察局警政新聞」拒絕非台灣位址：2026-10-28 實測，台灣兩台主機（本機、實驗室電腦）抓列表頁都是 HTTP 200，OCI 日本與 GitHub-hosted runner 逾時，正式 schema-drift 因此持續 `LIVE_FETCH_CONNECTIONERROR`、overall `BLOCKED`。
反過來，S-007／S-009（臺中市議會 API）從台灣回 HTTP 500、從 GitHub runner 正常，所以整條管線不能搬到台灣，只有連不上的來源走轉交。

S-028（分局別刑事案件）與 CTX-POP（各區人口）2026-12-26 加入：兩者的清單在 `data.gov.tw`，檔案在 `newdatacenter.taichung.gov.tw`。這台下載主機自 2026-12-08 起從境外幾乎連不上（GitHub runner 720 次只成功 8 次；OCI 日本逾時；台灣兩台主機 HTTP 200），`data.gov.tw` 則照常（#1065）。`opendata.taichung.gov.tw` 從境外連得到，但 robots.txt 禁止抓 `/api/`，所以不用。

## 資料流

```
pages.yml（GitHub runner）── live 抓來源 ──✗ 無回應
        │
        └─ 匿名下載 raw.githubusercontent.com/Reese-max/govintel-source-relay/main/relay/<來源>.json（curl，每檔 30 秒、約 7MB 上限）
               ▲
relay host（OCI，常駐）── 排程 ── SSH（forced command）──► 台灣主機：capture-s001.ps1
        └─ check_relay.py 通過才 commit／push（deploy key 只能寫 relay repo）
```

- `scripts/source-relay/capture-s001.ps1`：台灣主機上由 SSH forced command 執行，只輸出一個 JSON。呼叫端送來的字串（`SSH_ORIGINAL_COMMAND`）必須正好是三個來源代號之一，其他一律拒絕。S-001 的 URL、標頭、fallback 規則同 `online_collect.get_news_listing`；S-028、CTX-POP 先讀 `data.gov.tw` 的資料集 API，再下載統計期最新的一份。主機上不放任何 GitHub 憑證。
- `scripts/source-relay/check_relay.py`：relay host 發佈前的檢查（僅標準函式庫），15 分鐘內、來源代號與要求相符的擷取才發佈。
- `scripts/source-relay/relay-s001.sh`：relay host 排程腳本，逐一擷取三個來源；單一來源失敗不影響其他來源，但該次以非零結束。
- 更新順序：先在 relay host 同時換 `relay-s001.sh` 與 `check_relay.py`，再換台灣主機的 `capture-s001.ps1`。反過來做，舊的排程腳本會被新的擷取腳本拒絕，S-001 會中斷。
- 下載主機會用 HTTP 200 回報自己的錯誤（`{"success": false, …}`）；`check_relay.py` 拒絕這種內容，保留上一份擷取。
- 兩支腳本的檔名沿用 S-001，因為 forced command 與 crontab 指向它們。
- `scripts/schema_drift.py --live --relay FILE`（可重複，一個來源一檔）：`load_relay` 先限檔案大小再讀，驗 schema、型別、catalog URL、HTTP 200、時間（13 小時內、不超前 5 分鐘）、內容雜湊；格式錯誤一律轉成拒絕原因，不中止 live probe。**只有整次 probe（含 fallback、redirect）都沒收到任何 HTTP 回應時**才以轉交代替；收到過回應（例如 503 後 fallback 逾時）就保留 live 證據。S-028、CTX-POP 只看下載那一步有沒有回應，而且轉交的網址必須列在本次 live 讀到的 `data.gov.tw` 清單上，否則以 `RELAY_RESOURCE_NOT_LISTED` 拒絕；清單本身讀不到時也不使用轉交。

擷取每 12 小時一次（09:50Z／21:50Z），pages.yml 排程設在擷取後 40 分鐘；實測 GitHub 延遲 6.5–10 小時才啟動排程，40 分鐘的設計落差形同虛設。時限因此定為 13 小時：涵蓋一個完整擷取間隔加上排程延遲，又短於兩個間隔（24 小時），漏掉一次擷取的轉交仍會被 `RELAY_STALE` 拒絕。

## 收據上的標示

轉交的觀察在 `schema-drift.json` 的來源列多出：

| 欄位 | 意義 |
|---|---|
| `observation_origin: "TAIWAN_RELAY"` | 這筆不是本次 build 親自抓到的 |
| `relay_captured_by` | 擷取主機標籤 |
| `live_error_reason` | 本次 live 失敗原因（例如 `LIVE_FETCH_CONNECTIONERROR`） |
| `observed_at` | 台灣主機擷取時間，不是 build 時間 |

轉交被拒時，來源維持 `SOURCE_UNAVAILABLE`，並多出 `relay_rejected`（例如 `RELAY_STALE`、`RELAY_BODY_HASH_MISMATCH`）。

這些標記也保留在 `state/schema-drift-state.json` 的 `current`／`last_known_good`／`history`、收據的 `review_inbox` 與 Review Inbox 證據。`system-health.json` 的 source_contracts 階段另有 `relayed_sources` 與 `evidence_observed_at`（最舊證據的擷取時間），與檢查完成時間 `ended_at` 分開。

## 範圍與限制

- S-028、CTX-POP 有新一期時，轉交最多晚 13 小時才換到新檔；這段期間檢查的是仍在清單上的前一期。
- 只涵蓋 schema-drift 觀察；S-001 的候選收集（candidate lane）仍是 live，不受影響。
- 台灣主機或 relay host 停機時，轉交過期，三個來源都回到 `SOURCE_UNAVAILABLE`（fail closed）。
- 台灣主機的管理員能偽造擷取內容；影響限於這三個來源的 schema-drift 判定，不進正式資料。
- 公開儀表板（`apps/web/components/V2DailyDashboard.js`）在來源檢查階段會顯示「台灣轉交：S-001（擷取於…，本次直連失敗：…）」，該階段的「最後觀測」用的是 `evidence_observed_at`（台灣主機擷取時間），不是檢查完成時間。轉交的擷取時間最舊可到 13 小時前。

## 候選觀察改在台灣 self-hosted runner 執行

`.github/workflows/candidate-source-observation.yml` 的 S-001 leg 自 2026-11-25 起改在台灣 self-hosted runner `[self-hosted, Windows, xisx-pc]` 執行（S-032／S-031 仍留在 `ubuntu-latest`），直接從台灣位址 live 觀察，不走本檔的轉交。該主機不是 24 小時開機：關機期間 S-001 leg 會留在佇列等待 runner，可能等到逾時被 GitHub 取消——這是預期行為，恢復開機後下一次執行即補上觀察。整個 job 帶有與 `national-sync-xisx.yml` 同型的防護：只在本 repo（`Reese-max/taichung-police-intel`）執行、絕不跑 `pull_request`。S-001 leg 的步驟一律用 cmd，做法同 `national-sync-xisx.yml`（該主機的 ExecutionPolicy 會擋 runner 的 `.ps1` 步驟腳本）。該主機的工作區會跨次保留，所以 S-001 leg 在 checkout 後會把來源政策以 `file_sha256` 綁定的兩個檔（`docs/govintel/retention-rights-policy.v1.json`、`intel_v2/freshness_policy.py`）重新取出成 LF；`.gitattributes` 也已把這兩個檔固定為 LF，否則 Windows 的 CRLF checkout 會讓 `policy/catalog binding mismatch`。另外，`actions/cache` 在該主機用的是 Git 附的 tar，需要同目錄的 gzip，所以 S-001 leg 會先把 `C:\Program Files\Git\usr\bin` 加進 PATH，上次觀測才存得進快取。
