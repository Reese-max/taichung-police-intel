# query gateway preview 上線核准清單

preview Worker 存在的唯一目的，是讓 ask-vs-gpt 評測能量到 AI 撰寫回答的實際表現。它與正式環境共用同一個 D1 資料庫與 `national_ask_budget` 每日額度（每天 200 次、每個 IP 150 次；線上現有的 preview Worker 要重新部署才會套用）。建立與部署它屬於對外發布行為，需 XISX 核准並由 XISX 本人執行；PM 與各代理迴圈不得代為部署。至於正式環境 Worker 是否開啟 `NATIONAL_ASK_LLM_ANSWER`，是另一個獨立決策，不在本清單範圍內。

## 設定內容

`workers/query-gateway/wrangler.jsonc` 的 `env.preview` 設定如下：

| 項目 | 值 |
| --- | --- |
| Worker 名稱 | `govintel-query-gateway-preview` |
| D1 資料庫 | `govintel-national`（與正式環境同一個） |
| `NATIONAL_ASK_LLM_ANSWER` | `"true"` |
| cron triggers | 無 |
| 其餘 vars | 與正式環境相同 |

## 上線前檢查

- [ ] `npm --prefix workers/query-gateway test` 全綠
- [ ] `node --test apps/web/tests/query-gateway-preview-launch-doc.test.mjs` 通過
- [ ] 確認 workers.dev 上第二個 Worker 仍可免費使用（不需要付費方案）

## 部署步驟（僅限 XISX 執行）

在 `workers/query-gateway` 目錄下執行：

1. 為 preview 環境設定 MiniMax 金鑰：`npx wrangler secret put MINIMAX_API_KEY --env preview`（由 XISX 親自輸入金鑰值；金鑰絕不寫進 repo）
2. 部署：`npx wrangler deploy --env preview`

## 上線驗收

- [ ] 對 `https://govintel-query-gateway-preview.irisx-tracker.workers.dev/national/ask` 送出一個問題的 POST 請求回 200，且回應 JSON 的 `answer.kind` 為 `llm` 或 `template`
- [ ] 正式環境 `https://govintel-query-gateway.irisx-tracker.workers.dev` 行為維持原狀
- [ ] 跑一次評測 `node eval/ask-vs-gpt/run.mjs --questions eval/ask-vs-gpt/questions.jsonl --out <json> --gpt-cache <json> --preview-endpoint https://govintel-query-gateway-preview.irisx-tracker.workers.dev`，產出的報告含 `preview` 區塊

上線條件：只有當 `preview.overall.fabricated` 為 0，且 `preview.overall_by_answer_kind` 中 llm 的 win+tie 比例不低於 template 的 win+tie 比例時，正式環境才可以開啟 `NATIONAL_ASK_LLM_ANSWER`。此判斷由 XISX 決定。

## 回退

- 由 XISX 執行 `npx wrangler delete --env preview` 刪除 preview Worker（僅限本人操作）。
- 正式環境 `govintel-query-gateway` 與 D1 資料庫不受影響。
- 已計入共用 `national_ask_budget` 的呼叫額度維持已計，不退還。
