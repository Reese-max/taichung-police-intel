# police-knowledge 代理上線核准清單

`workers/police-knowledge/_worker.js` 是「警察工作知識查詢」單一網址代理的程式：它只轉發唯讀請求，本身不持有任何秘密（無 token、無 API key、無帳號資訊）。程式已合併並有測試覆蓋，但建立 Cloudflare Pages 專案與部署屬於對外發布行為，需 XISX 核准並由 XISX 本人執行；PM 與各代理迴圈不得代為部署。本清單供 XISX 照做、驗收與回退。

## 路由規則

代理 `routeRequest()` 實作的四條路由規則如下：

| 進站路徑 | 行為 | 目的地 |
| --- | --- | --- |
| `/`、`/taichung-police-intel` | 302 轉址，保留 query string | `/taichung-police-intel/` |
| `/taichung-police-intel/*` | 轉發，路徑不變 | `https://reese-max.github.io`（同路徑） |
| `/news`、`/news/` | 轉發到根路徑 | `https://taiwan-intel-dashboard.pages.dev/` |
| 其他所有路徑（例如 `/assets/*`、`/data/*`、`/api/*`） | 轉發，路徑不變 | `https://taiwan-intel-dashboard.pages.dev`（同路徑） |

轉發時不追隨上游轉址（`redirect: "manual"`），上游回什麼狀態碼就原樣回給使用者。

## 上線前檢查

- [ ] 代理測試全綠：`node --test apps/web/tests/police-knowledge-proxy.test.mjs`
- [ ] `workers/query-gateway/wrangler.jsonc` 的 `ALLOWED_ORIGINS` 已含 `https://police-knowledge.pages.dev`，且 query gateway 已帶著這個設定重新部署過
- [ ] 確認 `police-knowledge` 這個專案名稱在免費 Pages 方案下仍可使用（不需要付費方案）

## 部署步驟（僅限 XISX 執行）

`workers/police-knowledge` 目錄只含 `_worker.js` 一個檔案，走 Pages advanced mode（以 worker 直接處理請求，不是靜態檔案部署）。

1. 建立 Pages 專案：`npx wrangler pages project create police-knowledge`
2. 部署：`npx wrangler pages deploy workers/police-knowledge --project-name police-knowledge`

## 上線驗收

逐項以瀏覽器或 `curl` 檢查：

- [ ] `https://police-knowledge.pages.dev/` 回 302、轉到 `/taichung-police-intel/`
- [ ] `https://police-knowledge.pages.dev/taichung-police-intel/` 回 200
- [ ] `https://police-knowledge.pages.dev/taichung-police-intel/national/` 回 200，且瀏覽器主控台沒有任何 script/style 的 404
- [ ] 在該頁「用一句話問」輸入一個問題能拿到答案（代表 query gateway 的 CORS 放行生效）
- [ ] `https://police-knowledge.pages.dev/news` 回 200
- [ ] 舊網址 `https://reese-max.github.io/taichung-police-intel/` 與 `https://taiwan-intel-dashboard.pages.dev/` 維持原狀可用

觀察項：若 GitHub Pages 對沒有結尾斜線的路徑回 301/302，且 Location 指向 `reese-max.github.io`，使用者會被帶離代理網址；上線當下只記錄為 finding，不要在上線過程中修。

## 回退

- 由 XISX 刪除 `police-knowledge` Cloudflare Pages 專案（僅限本人操作）。
- 舊網址 `https://reese-max.github.io/taichung-police-intel/` 與 `https://taiwan-intel-dashboard.pages.dev/` 不受影響，繼續可用。
- 從 `ALLOWED_ORIGINS` 移除 `https://police-knowledge.pages.dev` 為選擇性步驟，不急著做。
