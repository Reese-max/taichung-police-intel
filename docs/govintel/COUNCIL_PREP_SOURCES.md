# 議會備詢資料來源調查（六都，2026-12-07）

> 由研究代理以唯讀 GET 實際開啟頁面整理；標「未確認」者未開啟或未取得內容。呈現原則（XISX 2026-12-07 決定）：站內只顯示摘要加一小段引文並附原文連結，不轉存或對外散布全文；高雄只存目錄資料與連結。

## 一、臺中市議會（重點）

### 1. 質詢紀錄：議事錄全文 API，含警察局長逐字答詢　**已確認**

臺中市議會**沒有獨立的「質詢案」資料庫**，也不公開書面質詢。不過議事錄系統 `yishi.tccc.gov.tw` 的「議事錄」模組，會依會議類型收錄**逐字發言段落**，每段都標出發言人。會議類型含「市政總質詢」「業務質詢」「各委員會審查議案」「大會」等。

- 會議類型清單：`GET https://yishi.tccc.gov.tw/api/Common/GetMeetingType`（已確認）
  - 市政總質詢 `b2c3d4e5-f6a7-8901-b2c3-d4e5f6a78901`
  - 業務質詢 `c2d3e4f5-a6b7-8901-c2d3-e4f5a6b78901`
  - 各委員會審查議案 `77e03255-b69f-4e6a-b584-e50b46589abd`
  - 大會 `e48e0e3f-d500-444b-a798-678c2536b238`
- 列表／搜尋：`GET https://yishi.tccc.gov.tw/api/ProceedingsBackWeb/FrontList?keywordList=…&meetingTypeId=…&dateStart=YYYY-MM-DD&dateEnd=YYYY-MM-DD&pageNumber=1&pageSize=N`
  - 參數名稱取自前端 `assets/index-D1BCO7a6.js`：`term`、`subTerm`、`sessionType`、`meetingTypeId`、`keywordList`、`dateStart`、`dateEnd`。`term` 要傳 GUID（取自 `/api/Common/GetAppointedDates`），傳數字 `4` 會回「驗證失敗」（已確認）。
  - 每列回傳：`proceedingsId, term, subTerm, sessionDisplay, meetingTypeName, name, content(片段), date(ISO), speaker`。
  - 實測（關鍵字「警察局長」）：共 1,223 段，最新一段為 2026-08-31 業務質詢「警消環衛部分」，發言人「吳議員佩芸」。
- 單場全文：`GET https://yishi.tccc.gov.tw/api/ProceedingsBackWeb/FrontDetail?id=e16e3e7e-1b8e-43a7-b523-823f40467450`（已確認，約 398 KB JSON）
  - 欄位：`date`（民國字串「中華民國115年08月31日星期一」）、`name`（警消環衛部分）、`meetingTypeName`（業務質詢）、`record`（紀錄人）。`proceedingContents[]` 內每段有 `seq, speaker.name, content, isProofread, isDeleted`。
  - 此場共 1,233 段，發言人統計含「警察局吳局長敬田」59 段，另有議員與主席。**議員問、局長答是一問一答輪替，可直接配對成「質詢—答復」。**
- 單場 PDF：`GET https://yishi.tccc.gov.tw/api/ProceedingsBackWeb/FrontDownload?proceedingsId=313c74e4-5d7d-4334-a489-70187e54fac2`，回 `application/pdf`，960 KB（已確認），內容為 114-12-01「各委員會審查議案－警消環衛委員會」。
- 前端詳情頁：`https://yishi.tccc.gov.tw/meeting-records/{proceedingsId}`（SPA，資料就是上面的 API）。
- 涵蓋年份：最早段落為 2011-12-30（第1屆第2次定期會大會）（已確認）。關鍵字「警察局」逐期筆數：
  - 「市政總質詢」類型：2011–2014 年 1,647 段；2015–2018 年 866 段；2019–2022 年 1,141 段；全期 5,999 段。
  - 「業務質詢」類型：2011–2014 年 43 段；2015–2018 年 15 段；2019–2022 年 0 段；全期 4,356 段，幾乎都在第 4 屆。推論舊屆的業務質詢多歸在「大會」類型，未逐場核對。
- 格式：JSON（非正式公開文件的前端 API）＋單場 PDF。
- 是否含答復：**含口頭答復逐字稿**；**不含書面答復**（見第 7 點）。
- 現況：專案的 `scripts/national-transcript-index.py` 已抓段落（只存 speaker／content），`online_collect.py` 也以 `keywordList=警察局` 抓 S-007。**缺的是「質詢—答復」配對與依質詢議員彙整**，不是資料來源。

其他質詢相關頁面：
- 市政總質詢及業務質詢順序表（doc／pdf，依會期）：`https://www.tccc.gov.tw/wb_download13.asp?uno=&cno=50`（已確認）。例：第4屆第8次定期會「警消環衛委員會業務質詢順序表」`https://www.tccc.gov.tw/pic/DocCouncil/17851627092858(2).pdf`。站內已在同步。
- 議員個人質詢 VOD：`https://vod.tccc.gov.tw/index.asp`（只確認首頁有連結，內容**未確認**）。YouTube 頻道「臺中市議會-k4p」有逐場影片，標題含日期，例 `https://www.youtube.com/watch?v=ALLcgco5E9Y`「第4屆第8次定期會(業務質詢：警消環衛部分) 115年08月31日」（只看到搜尋摘要，**未確認**）。
- 歷次議程 `https://agenda-vod.tccc.gov.tw/v2_index.asp`：用 curl 取回只有外框，內容由前端載入，**未確認**。

### 2. 會議紀錄／公報　**已確認**

- 會議紀錄（大會與各委員會，doc＋pdf）：`https://www.tccc.gov.tw/wb_download12.asp`（由 `main.asp?uno=58` 內嵌的 iframe 載入），有會議類別、屆次、會期篩選，例：
  - 第4屆第8次定期會第9次會議紀錄 `https://www.tccc.gov.tw/pic/DocCouncil/17924846982893(2).pdf`
  - PDF 有文字層，`pdftotext` 可直接抽出。內容含「時間：中華民國 115 年 9 月 4 日」、列席名單（含「警察局局長 吳敬田」）、宣讀議案交付審查、決議。屬**決議式紀錄**，沒有問答逐字稿。
  - 分頁：`wb_download12.asp?cno=38&ano=0&zno=0&PageNo=N`。第一屆起都有。
- 臺中市議會沒有「議會公報」產品。逐字內容就是上面第 1 點的「議事錄」。
- 警察局問答在哪裡：在議事錄的業務質詢、市政總質詢、各委員會審查議案場次（已確認），不在會議紀錄 PDF。

### 3. 議案日期　**已確認（可推得）**

- `GET /api/Proposal/FrontDetail?id=7bbd2bb0-20da-48e8-9a01-08dee6e33192`（已確認）只回傳 `billNumber, committee, sponsor, jointSignatory, proposalRationale, explanation, approach, review, resolution, term, subTerm, sessionDisplay`，**沒有任何日期欄位**。FrontList 也一樣沒有。
- 取得日期的三條路：
  1. **審查日**（最準）：用議案案由的關鍵詞查議事錄的「各委員會審查議案」場次。實測：「建請重新整建臺中市政府警察局霧峰分局案」（議警字第021號，第4屆第8次定期會），以 `keywordList=霧峰分局&dateStart=2026-07-01&dateEnd=2026-12-31` 查得 4 段，都在 **2026-08-06** 的「各委員會審查議案／警消環衛委員會」，其中 2 段是「警察局吳局長敬田」的口頭說明（已確認）。三讀日同理，查「大會」場次。
  2. **會期起訖**：議事日程表（doc／pdf，每會期一份）`https://www.tccc.gov.tw/wb_download13.asp?uno=&cno=49`（已確認），例 `https://www.tccc.gov.tw/pic/DocCouncil/17909488402892(2).pdf`：「臺中市議會第 4 屆第 8 次定期會議事日程表 115.10.2 變更」，逐日列出「7/27 一 第1次會議 …宣讀議案交付審查…」。PDF 有文字層。第4屆之前的屆次可在頁面選單切換。
  3. **免解析的備案**：拿議事錄 FrontList 每個 `sessionDisplay` 的最小與最大 `date` 當作會期區間（由第 1 點 API 推得，未逐期驗證）。
- `/api/Common/GetSessions` 與 `/api/Common/GetSittings`（含 term GUID）都回空陣列（已確認），不能當日曆用。

### 4. 議員與委員會　**已確認**

- 議員各委員會名單（年度 PDF）：`https://www.tccc.gov.tw/wb_download13.asp?uno=&cno=51`，例「115年度各委員會委員名單(115.02.03修正)」`https://www.tccc.gov.tw/pic/DocCouncil/17701308342806(2).pdf`。有文字層，但版面是多欄直排，解析難度中等。治安相關是「警消環衛委員會」。
- API：`/api/Common/GetCommitteeList`（委員會 GUID 與名稱，已確認）。`/api/Common/GetAllCouncilMemberName` 存在於前端 JS，**未呼叫**。議員一覽 `main.asp?uno=16` 由 `wb_introduction01.asp` 載入，**未展開**。
- 議案的委員會分組可直接用：`committee` 欄已細到「警消環衛委員會-警察」。

### 5. 開放資料 API

- `opendata.taichung.gov.tw`：**沒找到**議會質詢或議案資料集（只看到搜尋摘要）。robots.txt 已確認：`User-agent: *` / `Disallow: /api/` / `Crawl-delay: 5`。
- 議會本身沒有開放資料宣告。yishi 的 `/api/*Front*` 是前端用的公開 JSON，沒有文件，也沒有授權宣告。

### 6. 存取限制

- robots.txt：`www.tccc.gov.tw`、`vod.tccc.gov.tw`、`agenda-vod.tccc.gov.tw` 都回 404（沒有 robots，即沒有限制）。`yishi.tccc.gov.tw/robots.txt` 回 200，但內容只有一個 CRLF（2 bytes），等同沒有規則（已確認）。
- 版權文字：tccc 頁尾「Copyright © 2024 臺中市議會 All rights reserved.」；agenda-vod「本網站之所有版權屬臺中市議會所有，未經授權不得轉載。」（已確認）
- 登入：`/api/Common/GetConference` 回 401「未登入」（已確認）。所有 `ProceedingsBackWeb/Create|Update|Review…` 等後台端點不得呼叫。前台 Front* 端點不需登入，也沒遇到 CAPTCHA。前端有 `/api/Captcha/SetCaptcha`，只用於登入。
- 速率：未見限流標頭。本次間隔約 1 秒、共數十次請求，都正常。建議每秒 ≤1 次；FrontDetail 單次約 400 KB。
- 法律判斷（**未確認**，供決策用）：議事錄屬依法製作的會議紀錄，可能適用著作權法第 9 條第 1 項第 1 款（公文）而不受保護，但網站仍宣稱保留權利。對外散布全文前，建議函詢議會或只呈現摘要並附原連結。

### 7. 臺中市政府警察局的答復與施政報告

- **書面答復不公開**（已確認法源）：`https://law.taichung.gov.tw/LawContent.aspx?id=GL002340`「臺中市政府及所屬機關辦理議員質詢事項登錄及回復作業原則」（115-10-13 修正）規定：
  - 第三點：口頭質詢中允諾的事項，要在 3 個工作日內登錄「臺中市政府專案暨計畫管考平台」；
  - 第四點：書面答復要在 7 個工作日內函復，書面質詢要在「公文整合資訊系統」登錄取號；
  - 第八點：正本給議員，副本給議會、研考會等。

  上述都是**府內系統**，沒有對外查詢。對備詢工具而言，警察局自己的「議員質詢列管清單」只能從內部取得（需另案授權），公開網路沒有。
- 議會專案報告（研考會，依會期，PDF）：`https://www.rdec.taichung.gov.tw/12047/12142/12145`（已確認），第2屆起每會期一頁，例第4屆第8次定期會 `https://www.rdec.taichung.gov.tw/3329431/Lpsimplelist`，有 19 份 PDF，其中警察局相關 2 份：
  - `/media/1443292/1150731-4-臺中市科技執法設置應以-危險路口改善為優先-執法為輔-之理念推動…專案報告-警察-交通.pdf`
  - `/media/1443294/1150803-2-菸品與依托咪酯進入校園…各類毒品查緝績效專案報告-衛生-教育-警察.pdf`

  檔名有日期前綴（1150731＝115-07-31）。
- 研考會網站授權：`https://www.rdec.taichung.gov.tw/443962/post`「政府網站資料開放宣告」，原文「以無償、非專屬，得再授權之方式提供公眾使用…應註明出處」（已確認）。robots：`user-agent: *` / `disallow:`（空，即全開）（已確認）。
- 市長施政總報告（每會期一份大型 PDF，含警政章節）：例 `https://www.taichung.gov.tw/3096194/post`「臺中市議會第四屆第六次定期會施政報告.pdf 74398 KB」（只看到搜尋摘要，**未確認**）。`www.taichung.gov.tw` robots 全開（已確認）。
- 市政會議專案報告（警察局，非議會）：例 `https://www.rdec.taichung.gov.tw/12047/12142/132336/3337796`「第727次市政會議專案報告（115年8月4日）警察局…」（只看到搜尋摘要，**未確認**）。
- 警察局官網 `www.police.taichung.gov.tw`：只找到「施政計畫」清單（`/ch/home.jsp?id=42…`，只看到搜尋摘要，**未確認**），沒找到「議會答復」或「業務報告」專區。robots.txt 會被導回首頁 HTML，即沒有 robots 檔。

### 臺中第2屆議事錄探測結果

- 探測日：2026-12-31；本節數字以 8 次唯讀 GET 驗證（間隔 ≥3 秒），只用 `FrontList`／`FrontDetail`。
- 採用的 30 天清單窗口：`FrontList?dateStart=2015-11-01&dateEnd=2015-11-30&keywordList=警察局&pageNumber=1&pageSize=1000` 回 200、`totalCount=602` 列（row 為段落層級）；去重後 20 場，其中 **10 場市政總質詢**（2015-11-17、18、19、20、23、24、25、26、27、30）。同窗口不帶關鍵字第 1 頁回 `totalCount=24,189`、`totalPages=25`。
- 從上述同一清單開啟的兩場市政總質詢：
  - 2015-11-26，第2屆第2次定期會，`https://yishi.tccc.gov.tw/meeting-records/063871db-87ae-452a-8725-36e08d6dda72`，1,088 段，`pair_police_exchanges` 得 **0** 筆；未見警察局 speaker 標籤。
  - 2015-11-27，第2屆第2次定期會，`https://yishi.tccc.gov.tw/meeting-records/32588586-c910-48a7-9a5e-94a504d09cbb`，915 段，`pair_police_exchanges` 得 **4** 筆；警察 speaker 標籤 `警察局蔡局長義猛`。
- 議員 speaker 標籤形式 `X議員YYY`（例 `張廖議員乃綸`、`吳議員瓊華`、`曾議員朝榮`），`councilor_name` 接受；另見破損字形形式 `張議員?分`（2015-11-26、27 兩場皆見）與 `段議員緯?`（2015-11-26），`?` 取代原字。`councilor_name` 原本拒收，已擴充接受 `?`／`？` 字元。`主席(陳議員成添)`、`主席（尤議員碧鈴）` 等主席標籤仍歸 non-councilor。
- 補充：另以 `keywordList=警察局` 探 2015-06-01..2015-06-30，回 `totalCount=90`、去重後 7 場全為市政總質詢（06-01、02、03、04、05、08、09）；抽查 2015-06-08（1,627 段）與 2015-06-09（957 段，第2屆第1次定期會）皆無警察局 speaker 標籤，`pair_police_exchanges` 各得 0 筆。

### 臺中第1屆議事錄探測結果

- 探測日：2026-12-31；本節數字以 4 次唯讀 GET 驗證（間隔 ≥3 秒），只用 `FrontList`／`FrontDetail`。
- 採用的 30 天清單窗口：`FrontList?dateStart=2013-11-01&dateEnd=2013-11-30&keywordList=警察局&pageNumber=1&pageSize=1000` 回 200、`totalCount=159` 列（row 為段落層級）；去重後 11 場，其中 **10 場市政總質詢**（2013-11-07、08、11、12、13、14、15、18、19、20）與 1 場都發建設水利業務質詢。先探的 2013-05-01..2013-05-30 窗口回 `totalCount=36`、去重後 10 場皆為業務質詢或大會，無市政總質詢。
- 從上述同一清單開啟的兩場市政總質詢（皆第1屆第6次定期會）：
  - 2013-11-08，`https://yishi.tccc.gov.tw/meeting-records/4da4360a-c251-439f-8a66-32b79ebe0039`，801 段，`pair_police_exchanges` 得 **1** 筆；警察 speaker 標籤 `警察局刁局長建生`。
  - 2013-11-13，`https://yishi.tccc.gov.tw/meeting-records/1f5585f2-2630-40d4-a629-099ffb0d2edd`，954 段，`pair_police_exchanges` 得 **3** 筆；警察 speaker 標籤同為 `警察局刁局長建生`。
- 議員 speaker 標籤形式 `X議員YYY`（例 `曾議員朝榮`、`李議員天生`、`賴議員義鍠`），`councilor_name` 接受，這兩場未見破損字形；`主席（邱議員素貞）`、`主席（何議員敏誠）` 等主席標籤（全形括號）仍歸 non-councilor。第1屆所見標籤不需要 `councilor_name` 或 `is_police` 擴充。

### 臺中大會場次警察答詢探測結果

- 探測日：2026-12-31；本節數字以 12 次唯讀 GET 驗證（間隔 ≥3 秒），只用 `FrontList`／`FrontDetail`（另有 1 次 robots.txt HEAD 連線檢查）。
- 清單窗口與所見 `meetingTypeName`（去重場次數＝row 依 proceedingsId 去重）：
  - `FrontList?dateStart=2026-07-31&dateEnd=2026-08-03&keywordList=警察局&pageNumber=1&pageSize=1000`：`totalCount=56` 列、2 場，全為 **大會**（2026-07-31、2026-08-03，第4屆第8次定期會）。
  - `dateStart=2021-05-01&dateEnd=2021-05-30`：`totalCount=15`、5 場：大會 1、民政業務質詢 3、財政經濟業務質詢 1。
  - `dateStart=2017-11-01&dateEnd=2017-11-30`：`totalCount=158`、12 場：警消環衛業務質詢 3、交通地政業務質詢 3、財政經濟業務質詢 3、都發建設水利業務質詢 2、教育文化業務質詢 1，無大會。
  - 補探 `dateStart=2017-05-01&dateEnd=2017-05-30`：`totalCount=195`、13 場：業務質詢＋警消環衛／交通地政／教育文化／民政／財政經濟業務質詢，無大會。
  - 補探 `dateStart=2021-10-25&dateEnd=2021-11-23`：`totalCount=653`、16 場：大會 2（2021-10-28、2021-11-23）＋六種「X業務質詢」。
  - 補探 `dateStart=2017-10-16&dateEnd=2017-11-14`：`totalCount=34`、11 場：大會 1（2017-10-16，第2屆第6次定期會開議日）＋五種「X業務質詢」。
- 以 `FrontDetail` 開啟的 6 場大會：
  - 2026-08-03，第4屆第8次定期會，`https://yishi.tccc.gov.tw/meeting-records/3e59defd-dba4-4067-a42d-0f1017f12f13`，619 段，警察 speaker 標籤 `警察局吳局長敬田`，`pair_police_exchanges` 得 **5** 筆。
  - 2026-07-31，第4屆第8次定期會，`https://yishi.tccc.gov.tw/meeting-records/ec8ef263-3932-433d-a7d0-bedf054f830f`，499 段，無警察局 speaker 標籤，得 0 筆（日期與 115-07-31 科技執法專案報告相符，屬專案報告型大會）。
  - 2021-10-28，第3屆第6次定期會，`https://yishi.tccc.gov.tw/meeting-records/69d409e4-7c7c-448a-81f8-3ef22f5dd2ac`，84 段，警察 speaker 標籤 `警察局蔡局長蒼柏`，`pair_police_exchanges` 得 **2** 筆。
  - 2021-11-23，第3屆第6次定期會，`https://yishi.tccc.gov.tw/meeting-records/6c61a479-7055-4f53-888b-f0a576fb4330`，964 段，無警察局 speaker 標籤，得 0 筆。
  - 2021-05-11，第3屆第5次定期會，`https://yishi.tccc.gov.tw/meeting-records/54a6a0ab-fe6e-4c02-8862-e4d1c679aa9b`，77 段，無警察局 speaker 標籤，得 0 筆。
  - 2017-10-16，第2屆第6次定期會，`https://yishi.tccc.gov.tw/meeting-records/d40070a2-90e2-495a-b8a7-ede2a270454b`，251 段，無警察局 speaker 標籤，得 0 筆。
- 結論：大會場次確實含有議員問警察局的配對答詢（6 場中 2 場合計 7 筆），`PLENARY_TYPES` 採 `("大會",)`。各窗口未見 `專案報告` 類型名稱；其餘出現的「X業務質詢」類型本次未開啟查驗，是否另含警察局答詢留待後續。

### 臺中警消環衛業務質詢探測結果

- 探測日：2027-01-01；本節數字以 4 次唯讀 GET 驗證（間隔 ≥3 秒），只用 `FrontList`／`FrontDetail`（另有 1 次 robots.txt HEAD 連線檢查）。
- 清單窗口（沿用 `keywordList=警察局`；row 為段落層級，場次數依 proceedingsId 去重）：
  - `FrontList?dateStart=2017-11-01&dateEnd=2017-11-30&keywordList=警察局&pageNumber=1&pageSize=1000`：`totalCount=158` 列、12 場，其中**警消環衛業務質詢 3 場**（2017-11-14、2017-11-15、2017-11-16）。
  - `dateStart=2021-10-25&dateEnd=2021-11-23`：`totalCount=653` 列、16 場，其中**警消環衛業務質詢 3 場**（2021-11-16、2021-11-17、2021-11-18）。
- 以 `FrontDetail` 各開啟 1 場警消環衛業務質詢；兩場皆有警察局 speaker 標籤，未加開第二場：
  - 2017-11-14，第2屆第6次定期會，`https://yishi.tccc.gov.tw/meeting-records/6a8a753e-fed3-41f6-ae48-28a814ccf5b8`，1,159 段，警察 speaker 標籤 `警察局楊局長源明`，`pair_police_exchanges` 得 **2** 筆。
  - 2021-11-16，第3屆第6次定期會，`https://yishi.tccc.gov.tw/meeting-records/a08cc19b-aa24-4663-b19d-e9b58681d85d`，1,665 段，警察 speaker 標籤 `警察局蔡局長蒼柏`、`警察局交通大隊陳松寅大隊長`、`警察局刑事警察大隊林明佐大隊長`，`pair_police_exchanges` 得 **19** 筆。
- 結論：警消環衛業務質詢確實含議員問警察局的配對答詢（2 場合計 21 筆），是第2、3屆議員問警察局最主要的場次；其餘五個委員會的「X業務質詢」仍不開啟，以節省每日請求數。

---

## 二、高雄市議會（cissearch.kcc.gov.tw）

- **質詢答復譯文稿（最有價值）**　已確認：`https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx?councilorfullname=…&meetcode=…`
  - 列出每場「質詢答復譯文稿」PDF，含日期、類別（市政總質詢及答復／各部門業務質詢及答復／市長施政報告質詢及答復）、場次名稱、質詢議員清單。
  - 例：115/09/23「第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢」，PDF 為 `/Common/FileDownload.ashx?path=/Upload/Attachment/BulletinDraft/7941/&filename=092d3a3c-….pdf…`。
- 市政總質詢一覽　已確認：`https://cissearch.kcc.gov.tw/system/municipalquestion/default.aspx`，依日期、時段列議員，連到 `DealData.aspx?councilorfullname=…`（已確認）。可看到該議員歷次總質詢的日期、時段、影音 mp4（`ivod.kcc.gov.tw/cms/public/api/getConvertVideojs/…`）與公報連結，最早到第三屆（111 年）以前。
- 議員質詢書面答覆　部分確認：`https://cissearch.kcc.gov.tw/System/InterpellationReply/Default.aspx`。表單欄位已確認：質詢別（含「市政總質詢」）、類別（含 `07`＝「警消衛環」）、質詢日期、議員、關鍵字；結果欄為「序號／質詢別／類別／質詢日期／議員姓名／質詢事項／辦理機關／附件」。兩次唯讀查詢（第4屆＋警消衛環；第4屆第7次定期大會＋警消衛環）都回「尚無任何資料!」。可能是 ASP.NET UpdatePanel 需要額外欄位，也可能真的沒有資料，**未確認**。
- robots.txt：404，沒有限制（已確認）。版權：頁尾「高雄市議會©版權所有」（已確認）；舊文件記載「僅供個人、非商業用途，不可重製、改作、散布」（本次沒抓到聲明全文，**未確認**）。**授權是六都中最嚴格的。**

### 高雄質詢答復譯文稿目錄探測結果

- 探測日期：2026-12-09
- 請求次數：5（總質詢一覽頁×1、DealData 頁×2、BulletinDraft 頁×2；未下載任何 PDF）
- 總質詢一覽頁 DealData 連結數：0（list_councilor_pages；頁面原始 HTML 實有數十個 DealData 連結）
- DealData 頁 BulletinDraft 連結數：0（list_draft_pages；取樣議員頁為李順進 DealData，原始 HTML 實有 32 列含 meetcode 的連結）
- BulletinDraft 頁取樣網址：https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx?councilorfullname=%e6%9d%8e%e9%a0%86%e9%80%b2&meetcode=4E9B0C480332068E9B0F0EE99E540AAE
- 譯文稿列數：4（含側欄與搜尋表單 2 列誤中；實際資料列 2）
- 現有解析器結果：2（list_bulletin_drafts；兩列資料列都取到 FileDownload PDF 連結）
- 實際連結格式：①總質詢一覽頁寫同目錄相對 href `DealData.aspx?councilorfullname=…&periodcode=…&sessioncode=…&meetingcode=…`；②DealData 列寫絕對路徑 `/System/BulletinDraft/Default.aspx?councilorfullname=…&meetcode=<32碼十六進位>`；③BulletinDraft 資料列 PDF 為同 `<tr>` 內相對 href `/Common/FileDownload.ashx?path=/Upload/Attachment/BulletinDraft/<id>/&filename=<uuid>.pdf&filerename=…`
- 斷點：總質詢一覽頁——DealData 為相對 href，urljoin 對到站根得 `/DealData.aspx`，過不了 `/system/municipalquestion/dealdata.aspx` 結尾檢查；次斷點在 DealData 頁，meetcode 為 32 碼超過 MEETCODE_RE 的 {1,20}
- 建議下一步：list_councilor_pages 改用頁面網址（/system/municipalquestion/）解析相對 href，或放寬為比對檔名 dealdata.aspx＋必要 query 鍵；list_draft_pages 把 MEETCODE_RE 放寬至接受 32 碼十六進位 meetcode

### 高雄目錄修正後複測結果

- 探測日期：2026-12-09
- 請求次數：3（總質詢一覽頁×1、DealData 頁×1、BulletinDraft 頁×1；未下載任何 PDF）
- 總質詢一覽頁 DealData 連結數：60（list_councilor_pages；NIN-397 修正相對 href 後可解析）
- 不重複議員數：60（每位議員恰一筆 DealData 連結）
- 前 80 筆涵蓋議員數：60（連結總數未達 MAX_COUNCILOR_PAGES=80 上限）
- 同一議員 DealData 頁比對：不適用（每位議員僅一筆 DealData 連結，無第二頁可比；第一頁 32 筆、第二頁不適用；取樣李順進頁 draft_page_dates 全數有日期）
- BulletinDraft 頁取樣網址：https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx?councilorfullname=%e6%9d%8e%e9%a0%86%e9%80%b2&meetcode=4E9B0C480332068E9B0F0EE99E540AAE（列日期 2026-09-30，為該頁最新）
- 現有解析器結果：2（bulletin_draft_records；類別：警消衛環、市政總質詢）
- 建議下一步：暫維持現狀，目前 60 筆連結對應 60 位議員、未達 80 上限；若日後同一議員出現多組 periodcode/sessioncode/meetingcode 連結，再改 list_councilor_pages 先按議員去重才截 80 筆。

## 三、臺北市議會

- 書面質詢　已確認：`https://gaz.tcc.gov.tw/search/dq/deptID/警政衛生/result.html?sort=desc&sortField=date`
  - 「警政衛生」部門共 4,266 筆，全部門約 2.5 萬筆。
  - 每筆有質詢日期、部門、屆會次、標題、議員、內文摘要，例：115-10-13 徐立信「關於民眾反映萬華分局於搜索西門町同志場所時…」。
  - 詳情為 `/pdf/index/doc_viewer.html?dataIndex=N&fromPage=1`，看起來是依查詢結果編號、不是固定 ID，穩定連結**未確認**。
  - 答復：公報有「質詢及答覆」熱門詞，搜尋類別另有「會議記錄」「速記錄」「市府書面報告」。書面答復是否逐筆附上**未確認**。
- 公報全文：`https://gaz.tcc.gov.tw/search/gaz/result.html`、7–9 屆舊公報 `/search/gaz_old/…`（只看到連結名稱，**未確認**）。
- 速記錄、會議紀錄、市府報告：`https://www.tcc.gov.tw/MeetingMinutes.aspx?n=13535&kind=3`（速記錄）、`kind=2`（會議紀錄）、`kind=1`（市府報告）（只取得連結，**未確認**）。
- 委員會：`https://www.tcc.gov.tw/Grouping2.aspx?n=13518`「委員會分屬表」（只取得連結，**未確認**）。
- robots：`www.tcc.gov.tw`、`gaz.tcc.gov.tw`、`ifddoc2.tcc.gov.tw` 都是 404，沒有限制（已確認）。gaz 有「登入」入口，但查詢不需登入。

### 臺北書面質詢探測結果

- 探測日期：2026-12-08
- 請求次數：7
- 清單頁是否為伺服器端 HTML：是，10 筆結果列（含 doc_viewer 連結、日期、議員）直接寫在初始 HTML，未見 XHR 取數。
- 每筆欄位：序號（.num 與 checkbox value）、質詢日期（民國年，.date）、部門與屆會次（.dept 兩段）、標題（a@title 與 .taghover）、內文摘要（.readset p）、議員（.starpage）；無穩定文件 id 屬性，僅位置序 dataIndex。
- 分頁方式：query 參數 currentPage=N（前端 doPage() 跳轉 result.html），pageSize=10/20/30/40；「警政衛生」共 4,266 筆、427 頁。
- 詳情穩定連結：doc_viewer.html?dataIndex=N&fromPage=1 依 session（JSESSIONID）解析結果、無 cookie 只回「請重新整理」殼頁，非穩定連結；session 內該頁提供穩定的 /pdf/viewer.html?id=<hex>（質詢 PDF，檔名 AQ######.pdf，經 PDF.js 讀 /s/file/…）與 /pdf/docReply.html?rid=N，兩者無 cookie 皆可直開。
- 是否附答復：是，doc_viewer 頁列「市府答覆文」及文號並提供 doReply('rid')；/pdf/docReply.html?rid=N 無 cookie 即回覆函全文 HTML，附件在 /doc-reply/file.html?id=<num>&name=<uuid>.pdf。
- 建議下一步：adapter 以同一 session 依序取 result.html?…&currentPage=N 各列的 doc_viewer?dataIndex=N，抽出書面質詢稿編號（AQ…）、rid 與 viewer id，改存 /pdf/docReply.html?rid= 與 /pdf/viewer.html?id= 作為穩定連結。

### 臺北書面質詢答復頁探測結果

- 探測日期：2026-12-09
- 請求次數：3（清單頁×1、doc_viewer 頁×1、docReply 頁×1）
- 答復頁網址：https://gaz.tcc.gov.tw/pdf/docReply.html?rid=26058（無 cookie 可直開，UTF-8）
- 書面質詢稿編號：AQ14102367
- 答復正文位置：section.cp 內 div#htitle 函首與 div.cptable 表格內文
- 是否含答復正文：是，主旨與說明一至六點全文在 HTML，本頁無附件連結
- 答復機關標示：函首「臺北市政府」＋府授衛健字號
- 答復日期標示：函首起首「民國115年06月02日…號函答覆」
- 正文字數：1106（主旨＋說明一至六點，不含函首）
- 建議下一步：解析器取 section.cp 內文、去「主旨：」「說明：」標頭截取前 120 字作答復摘錄，由 div#htitle 函首解析答復日期與發文字號；本例為府授衛健，警察局函格式待驗

### 臺北口頭質詢速記錄探測結果

- 探測日期：2027-01-01
- 請求次數：14（經台灣端橋接 tw-get.mjs 唯讀 GET，間隔 ≥3 秒：robots.txt×2、速記錄清單頁×3、著作權聲明頁×1、速記錄明細頁×4、速記錄 PDF×4）
- robots.txt：`www.tcc.gov.tw/robots.txt` 與 `obasfront.tcc.gov.tw/robots.txt` 皆回 HTTP 404（無 robots 檔＝無爬蟲限制）
- 清單頁網址：`https://www.tcc.gov.tw/MeetingMinutes.aspx?n=13535&kind=3`（速記錄）；分頁 `?page=N&PageSize=10`（PageSize 可用 100）；篩選 `&subkind=<hex>`（警政衛生委員會=110FE92DEFB72F7D213EAB3EB667F990ADE9EF74C96805C4、大會=816652133AE2F06E）；列含屆次會別、類別、名稱、日期 y/m/d；明細頁 `MeetingMinutesDetail.aspx?n=13535&GrpKind=3&FileGrpKindSN=<32hex>`，檔案為 obasfront.tcc.gov.tw 的 doc 與 pdf
- 檢查會期：第14屆第8次定期大會、第14屆第6次定期大會、第14屆第4次定期大會、第14屆第2次定期大會（各會期皆有「警政衛生部門質詢第NN組」速記錄，市政總質詢另見於大會類別）
- 抽查紀錄1：第14屆第8次定期大會警政衛生部門質詢第13組，2026-08-14，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14108%e8%ad%a6%e9%83%a8%e9%96%8013-1.pdf&FilePath=pdf/&FileGrpKind=3，160139 bytes，文字層：有，警察局答詢：有，警察發言：10 段
- 抽查紀錄2：第14屆第6次定期大會警政衛生部門質詢第13組，2025-11-25，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14106%e8%ad%a6%e9%83%a8%e9%96%8013-1.pdf&FilePath=pdf/&FileGrpKind=3，180185 bytes，文字層：有，警察局答詢：有，警察發言：54 段
- 抽查紀錄3：第14屆第4次定期大會警政衛生部門質詢第15組，2024-10-24，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14104%e8%ad%a6%e9%83%a8%e9%96%8015-1.pdf&FilePath=pdf/&FileGrpKind=3，155986 bytes，文字層：有，警察局答詢：有，警察發言：18 段
- 抽查紀錄4：第14屆第2次定期大會警政衛生部門質詢第14組，2023-11-07，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14102%e8%ad%a6%e9%83%a8%e9%96%8014-1.pdf&FilePath=pdf/&FileGrpKind=3，178037 bytes，文字層：有，警察局答詢：有，警察發言：56 段
- 發言標示格式：議員「<姓>議員<名>：」例「張議員志豪：」；警察局官員首見帶機關「警察局<官銜><名>：」例「警察局李局長西河：」，其後省略機關作「李局長西河：」，下屬同式（「警察局文山第一分局洪分局長漢周：」後作「洪分局長漢周：」）；主席作「主席(<姓>議員<名>)：」
- 日期標示格式：速記錄首頁標題下一行「質詢日期：中華民國 <y>年<m>月<d>日」，質詢議員行後另有「－<y>年<m>月<d>日－  速記：<名>」
- 授權：頁尾「Copyright ©2021 Taipei City Council」＋著作權聲明頁 `cp.aspx?n=13900`：刊載內容除著作權法第9條不得為標的者外均受保護，得依著作權法為合理使用、引用請註明出處
- 判定：臺北有文字版口頭警察局答詢——4 份警政衛生部門質詢速記錄 PDF 皆有文字層，且皆見議員問後警察局局長與所屬官員逐段答復（2023 張局長榮興、2024–2025 李局長西河、2026 林局長炎田，及分局長、大隊長、科長）
- 建議下一步：清單頁（警政衛生 subkind）逐頁取 `MeetingMinutesDetail.aspx?n=13535&GrpKind=3&FileGrpKindSN=<32hex>`，下載其 `https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=1410N警部門GG-P.pdf&FilePath=pdf/&FileGrpKind=3`；以「<姓>議員<名>：」切質詢、「警察局…：」首見加其後裸銜「<姓>局長<名>：」等官銜標記切答復；每定期大會約 15–17 組×2 檔，第14屆第2–8次定期大會（2023–2026）預計約 240 份檔、警察局答詢 2,000 段以上；市政總質詢速記錄在大會 subkind 可依同法補抓

### 臺北第13屆口頭質詢速記錄探測結果

- 探測日期：2027-01-01
- 請求次數：12（經台灣端橋接 tw-get.mjs 唯讀 GET，間隔 ≥3 秒：警政衛生 subkind 預設清單頁×1、MeetExpire GET 篩選嘗試×1、OBAS_Api/OBAS_MeetingMinutes.ashx GET×3、_qry=全部 清單頁×3（page=1、page=8、PageSize=2000 全頁）、明細頁×2、速記錄 PDF×2）
- 清單範圍關鍵發現：`MeetingMinutes.aspx?n=13535&kind=3&subkind=<警政衛生>` 預設「查詢條件：第14屆大會」共 235 筆、3 頁，最舊列 112/04/18，**第13屆列不在預設範圍內**；帶 GET 參數 `_qry=018587f0-6c2e-42e9-b5c8-93b1f2e4a650` 後查詢條件變「全部」共 1,060 筆（日期正序），第13屆列在第 7–9 頁（PageSize=100）出現。表單屆次下拉（13 可選）走 POST `MeetingMinSearch_MeetExpire`，GET 帶同名參數無效；`OBAS_Api/OBAS_MeetingMinutes.ashx?method=session` 對 GET 一律回 `[]`
- 命中列數：**170 列**（日期 2019-05-10–2022-08-12，名稱皆含警政衛生＋質詢：第13屆第01–08次定期大會各 22、22、22、22、20、21、21、20 組；第13屆最早列在範圍內，無 2018 年列）
- 抽查紀錄1：第13屆第01次定期大會警政衛生部門質詢第01組，2019-05-10，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=13101%E8%AD%A6%E9%83%A8%E9%96%8001-1.pdf&FilePath=pdf/&FileGrpKind=3，147788 bytes，文字層：有，警察發言標示：警察局姜大隊長祖培（裸銜姜大隊長祖培由警察局前綴引入），oral_qa_records 產出 2 筆
- 抽查紀錄2：第13屆第08次定期大會警政衛生部門質詢第18組，2022-08-12，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=13108%E8%AD%A6%E9%83%A8%E9%96%8018.pdf&FilePath=pdf/&FileGrpKind=3，196135 bytes，文字層：有，警察發言標示：警察局楊局長源明，oral_qa_records 產出 1 筆
- 判定：第13屆警政衛生部門質詢速記錄有文字層、發言標示與第14屆同式（議員「<姓>議員<名>：」、警察局「警察局<官銜><名>：」首見後裸銜），LABEL_RE 與 oral_qa_records 無需擴充即可解析
- 清單覆蓋註記：adapter 預設清單走訪僅第14屆範圍；`older_terms` 每日同步另走 `_qry` 全部範圍清單（日期正序，≤12 頁，遇全頁 ≥2022-12-25 即停）取第13屆列

### 臺北市政總質詢速記錄探測結果

- 探測日期：2027-01-01
- 請求次數：11（經台灣端橋接 tw-get.mjs 唯讀 GET，間隔 ≥3 秒：大會清單頁×3、明細頁×4、速記錄 PDF×4）
- 清單頁網址：`https://www.tcc.gov.tw/MeetingMinutes.aspx?n=13535&kind=3&subkind=816652133AE2F06E`（大會類別；分頁、明細頁與 PDF 連結格式同警政衛生 subkind）
- 2022-12-25 起質詢列：134 筆（第14屆第1–8次定期大會，全為「市政總質詢第NN組」、含「第NN-M組」變體，無警政衛生列；同一 FileGrpKindSN 可涵蓋多組，明細頁 PDF 檔名為 `141NN市政GG-P.pdf`，單明細頁 1–7 份）
- 抽查紀錄1：第14屆第8次定期大會市政總質詢第13組，2026-09-11，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14108%E5%B8%82%E6%94%BF13.pdf&FilePath=pdf/&FileGrpKind=3，189264 bytes，警察發言：18 段（警察局林局長炎田），oral_qa_records 產出 1 筆
- 抽查紀錄2：第14屆第6次定期大會市政總質詢第1組（之1），2025-11-27，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14106%E5%B8%82%E6%94%BF01-1.pdf&FilePath=pdf/&FileGrpKind=3，192858 bytes，警察發言：0 段，oral_qa_records 產出 0 筆
- 抽查紀錄3：第14屆第4次定期大會市政總質詢第1組（之1），2024-11-22，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14104%E5%B8%82%E6%94%BF01-1.pdf&FilePath=pdf/&FileGrpKind=3，210906 bytes，警察發言：15 段（警察局李局長西河），oral_qa_records 產出 1 筆
- 抽查紀錄4：第14屆第2次定期大會市政總質詢第1組（之1），2023-11-23，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=14102%E5%B8%82%E6%94%BF01-1.pdf&FilePath=pdf/&FileGrpKind=3，177355 bytes，警察發言：0 段，oral_qa_records 產出 0 筆
- 判定：市政總質詢速記錄格式與警政衛生相同——首頁「質詢日期：中華民國 <y>年<m>月<d>日」（含無空格寫法）、質詢對象為「蔣市長萬安」、主席作「主席（戴議長錫欽）：」、發言標示同式；警察局長僅在議員問及警察業務時列席答詢，抽查 4 份中 2 份有警察局答詢、各產出 1 筆；市長及其他局處答復依警察舉證規則不入庫
- 估計新增記錄：134 場市政總質詢會議、每場 1–7 份速記錄，抽查命中率約一半、每份約 1 筆，粗估新增 100 筆以上

- 探測日期：2027-01-01（全部屆次 _qry 大會清單）
- 請求次數：11（經台灣端橋接 tw-get.mjs 唯讀 GET，間隔 ≥3 秒：_qry 大會清單頁×5（page=1、13、14、15、16）、_qry 警政衛生清單頁×1、明細頁×2、速記錄 PDF×3）
- 清單頁網址：`https://www.tcc.gov.tw/MeetingMinutes.aspx?n=13535&kind=3&subkind=816652133AE2F06E&_qry=018587f0-6c2e-42e9-b5c8-93b1f2e4a650&page=1&PageSize=100`（與警政衛生相同的「全部」查詢 id；查詢結果：共 1,785 筆、每頁 100 → 18 頁）
- 排序與範圍：日期正序、最舊在前——第 1 頁為第09屆第05次定期大會（094/04/08 起）；第13屆市政總質詢列在第 13–15 頁共 147 列（第04–08次定期大會），第 16 頁起過渡到第13屆臨時大會與第14屆
- 抽查紀錄1：第13屆第04次定期大會市政總質詢第04組，2020-11-06，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=13104%E5%B8%82%E6%94%BF04-1.pdf&FilePath=pdf/&FileGrpKind=3，181206 bytes，文字層：有，全文 0 處「警察局」，oral_qa_records 產出 0 筆
- 抽查紀錄2：第13屆第04次定期大會市政總質詢第07組，2020-11-09，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=13104%E5%B8%82%E6%94%BF07-1.pdf&FilePath=pdf/&FileGrpKind=3，227225 bytes，oral_qa_records 產出 0 筆；同場另一檔 13104市政07-2.pdf（187454 bytes）有「警察局陳局長嘉昌」「警察局中山分局楊分局長哲昌」標示，產出 1 筆（潘懷宗→警察局楊分局長哲昌）
- FileGrpKindSN 格式註記：第09–12屆列（_qry 兩份清單的第 1 頁起）用 16 碼十六進位 SN，第13屆起（大會清單第 13 頁起實測）為 32 碼；list_meetings 的 32 碼檢查會把整頁 16 碼列全部略過，解析結果為 0 列
- 判定：13 屆市政總質詢速記錄有文字層、格式同第14屆；警察局答詢約半數會議有（抽查 3 份中 1 份出 1 筆）；147 列×每會議 1–7 份，粗估可增數十筆以上

### 臺北第12屆口頭質詢速記錄探測結果

- 探測日期：2027-01-01
- 請求次數：11（經台灣端橋接 tw-get.mjs 唯讀 GET，間隔 ≥3 秒：_qry 警政衛生清單頁×2（page=4、5）、_qry 大會清單頁×1（page=11）、明細頁×4、速記錄 PDF×4）
- 清單範圍：`_qry` 警政衛生清單 page=5 共 100 列全為第12屆（104/05/05–106/04/14），其中名稱含警政衛生＋質詢者 85 列；page=4 為第11屆 98 列＋第12屆 2 列（該清單最早的第12屆列 104/04/21、104/04/23 在 page=4 末）；`_qry` 大會清單 page=11 共 100 列全為第12屆，其中市政總質詢 59 列
- FileGrpKindSN 格式更正：第12屆列實測**全為 32 碼**十六進位 SN（警政衛生 page=5、大會 page=11 各 100/100）；16 碼集中於第11屆及更早（警政衛生 page=4 有 23 列 16 碼、全屬第11屆）——前節「第09–12屆用 16 碼」應修正為「第11屆及更早混用 16/32 碼，第12屆起 32 碼」。_SN_RE 放寬收 16 碼仍需保留：放寬後早屆列可解析、再由日期下限（第12屆起點 2014-12-25）排除
- 抽查紀錄1：第12屆第01次定期大會警政衛生部門質詢第01組，2015-05-14，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=12101%E8%AD%A6%E9%83%A8%E9%96%8001.pdf&FilePath=pdf/&FileGrpKind=3，200562 bytes，文字層：有，警察發言標示：警察局邱局長豐光，oral_qa_records 產出 5 筆
- 抽查紀錄2：第12屆第03次定期大會警政衛生部門質詢第01組，2016-04-28，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=12103%E8%AD%A6%E9%83%A8%E9%96%8001.pdf&FilePath=pdf/&FileGrpKind=3，210061 bytes，文字層：有，警察發言標示：警察局邱局長豐光，oral_qa_records 產出 3 筆
- 抽查紀錄3：第12屆第05次定期大會警政衛生部門質詢第06組，2017-04-14，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=12105%E8%AD%A6%E9%83%A8%E9%96%8006.pdf&FilePath=pdf/&FileGrpKind=3，145246 bytes，文字層：有，警察發言標示：警察局邱局長豐光，oral_qa_records 產出 1 筆
- 抽查紀錄4：第12屆第06次定期大會市政總質詢第01組，2017-11-03，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=12106%E5%B8%82%E6%94%BF01-1.pdf&FilePath=pdf/&FileGrpKind=3，143123 bytes，文字層：有，該份 0 處警察局發言（同明細頁另有 12106市政01-2～01-6 共 6 份），oral_qa_records 產出 0 筆
- PDF 檔名規律：`121NN警部門GG[-P].pdf`、`121NN市政GG-P.pdf`（121=第12屆、NN=定期大會次數、GG=組別、P=分件），各會議間檔名不重複，part key 不需另補唯一碼
- 判定：第12屆警政衛生與市政總質詢速記錄皆有文字層、格式同第13/14層（「<姓>議員<名>：」議員標示、「警察局邱局長豐光：」首見帶機關後裸銜、首頁「質詢日期：中華民國 <y>年<m>月<d>日」），list_pdf_links 與 LABEL_RE 無需擴充；4 份明細頁的 DownloadFile 連結皆 .pdf（同頁另有 .doc 連結，list_pdf_links 只取 .pdf）

### 臺北第12、13屆警政衛生委員會速記錄探測結果

- 探測日期：2027-01-02
- 請求次數：7（經台灣端橋接 tw-get.mjs 唯讀，間隔 ≥3 秒：_qry 警政衛生清單頁 HEAD×1 與 GET×2（page=5、page=8）、明細頁×2、速記錄 PDF×2）
- 清單頁無質詢列數：page=5 全為第12屆（2015-05-05–2017-04-14）100 列中 **15 列**名稱無質詢；page=8 全為第13屆（2020-06-30–2022-08-12）100 列中 **24 列**名稱無質詢
- 名稱模式：警政衛生部門工作報告&lt;yymmdd&gt;（第12屆 12 列、第13屆 17 列）、警政衛生專案報告&lt;yymmdd&gt;（各 1 列）、警政衛生分組審查&lt;yymmdd&gt;（第13屆 6 列）；另見非委員會列 衛生局暨聯合醫院…×1、環保局工作報告…×1（皆在第12屆頁）。通過委員會名稱測試（名稱含警政衛生或專案小組調查、且無質詢亦無考察）：page=5 共 13 列、page=8 共 24 列
- 抽查紀錄1：第12屆第01次定期大會警政衛生部門工作報告1040507，2015-05-07，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=12101%E8%AD%A6%E5%B7%A5%E4%BD%9C1040507.pdf&FilePath=pdf/&FileGrpKind=3，167201 bytes，文字層：有，無「質詢日期」行（以清單列日期為 event_date），警察局發言標示：無（答復標示為消防局局長與所屬，全文僅議員問句 1 處提及警察局），oral_qa_records 產出 0 筆
- 抽查紀錄2：第13屆第05次定期大會警政衛生部門工作報告1100427，2021-04-27，https://obasfront.tcc.gov.tw/Agenda/DownloadFile.aspx?FileName=13105%E8%AD%A6%E5%B7%A5%E4%BD%9C1100427.pdf&FilePath=pdf/&FileGrpKind=3，319076 bytes，文字層：有，無「質詢日期」行，警察局發言標示：警察局陳局長嘉昌（另有警察局分局長、大隊長、主任等裸銜），oral_qa_records 產出 13 筆
- 判定：第12、13屆警政衛生委員會（部門工作報告/專案報告/分組審查/專案小組調查）速記錄有文字層、發言標示與質詢場次同式；委員會場次警察局未列席時產出 0 筆為正常結果；兩頁合計 37 列通過名稱測試

## 四、臺南市議會

- 議事錄（每會期一份 PDF＋zip）　已確認：`https://www.tncc.gov.tw/download.asp?orcaid=391D237B-D89E-47F6-8063-23B7B7AE57C3`。例「臺南市議會第4屆第6次定期會議事錄.pdf」（刊登 2026/6/30），**單檔 295,942,383 bytes（約 296 MB）**，本次未下載完，內容是否含質詢問答、是否有文字層**未確認**（檔案極大，推測為掃描檔）。
- 其他：
  - 議案檢索 `motion1.asp`（站內已同步）
  - 會議紀錄、各委員會名單 `download.asp?orcaid=8D592362-FCDE-4CD0-A38F-35A437A742CA`（只取得連結，**未確認**）
  - 週議程表 `committeeschedule.asp`（只取得連結，**未確認**）
  - YouTube 直播頻道 `@tncclive`（只看到搜尋摘要，**未確認**）
- 沒有找到書面質詢或答復的公開查詢。市府規範為「臺南市政府及所屬機關辦理議員質詢及提案答復作業原則」（`law01.tainan.gov.tw … GL001552`，只看到搜尋摘要），答復以府函寄送，正本給議會。
- robots：`/robots.txt` 302 到 `blank.asp`，即沒有 robots 檔（已確認）。

### 臺南議事錄探測結果

- 探測日期：2026-12-08
- 請求次數：3（下載清單頁 GET、PDF HEAD、PDF GET）
- 檔案名稱與大小：臺南市議會第4屆第10次臨時會議事錄.pdf，31,384,443 bytes（約 31 MB，該頁最新一筆，刊登 2026/7/8；第6次定期會約 296 MB 未下載）
- 是否有文字層：是，全檔 677 頁；抽樣第 1、339、677 頁（非空白字元 162、16、490），前 50 頁中 47 頁非空白字元 >50，個位數頁為近似空白頁
- 是否含警察局問答：未確認，臨時會無質詢議程；「警察局」「局長」散見列席名單，無發言
- 抽樣頁碼：1、339、677，另掃描全檔 1–677 頁關鍵字（「警察局」見於 26 頁，均為列席名單、審查意見或市長答話段落）
- 下載耗時：約 29 秒
- 建議下一步：文字層可用；本檔為臨時會、無質詢議程，警察局長僅列席未發言，先對第6次定期會（含總質詢）抽樣確認警察局答話，再寫依「○議員○○：」「○局長○○：」切段的解析器

### 臺南定期會議事錄探測結果

- 探測日期：2026-12-08
- 請求次數：3（下載清單頁 GET、PDF HEAD、PDF GET）
- 檔案名稱與大小：臺南市議會第4屆第6次定期會議事錄.pdf，295,942,383 bytes（約 296 MB，清單頁最新定期會一筆，刊登 2026/6/30）
- 是否含質詢議程：是，「市政總質詢」見於 1,036 頁、「業務質詢」見於 16 頁
- 是否含警察局問答：是，「警察局」見於 331 頁，其中 145 頁同頁有局長發言標示，呈議員問、局長答
- 發言標示格式：○議員○○：／警察局○局長○○：
- 抽樣頁碼：全檔 1–5,919 頁掃描（5,413 頁非空白字元 >50）；警察局問答例見第 350、1264、2744、3196 頁
- 建議下一步：文字層可用；可寫依「○議員○○：」「○○局長○○：」切段的解析器，以同頁出現「警察局」與局長標示過濾警政問答；檔案近 300 MB、近 6 千頁，解析時需分段載入

### 臺南議事錄清單頁探測結果

- 探測日期：2026-12-09
- 請求次數：2（清單頁 GET、第10次臨時會 PDF GET）
- 清單頁網址：https://www.tncc.gov.tw/download.asp?orcaid=391D237B-D89E-47F6-8063-23B7B7AE57C3
- 每列欄位與 HTML 結構：table.table-colored tbody tr，依序 td 刊登日期（YYYY/M/D）、td 標題名稱（純文字）、td 檔案下載 a[href]（zip+pdf 或僅 pdf，圖示 img images_icon/pdf.gif 與 zip.gif）；無檔案大小欄，大小需 HEAD 讀 Content-Length
- 檔案連結格式：相對路徑 warehouse/391D237B-D89E-47F6-8063-23B7B7AE57C3/<UTF-8 檔名>.pdf，無 query；同 orcaid 目錄、檔名各筆略有變體，屬靜態檔案路徑，看起來穩定
- 定期會筆數與最新一筆：本頁 10 列中定期會 4 筆（第6、5、4、3 次），最新為「臺南市議會第4屆第6次定期會議事錄」刊登 2026/6/30；清單另有 topage=2–4 分頁
- 會議日期標示格式：是，各行起首「時　間：中華民國114 年12 月03 日(三)…」，空白數不一
- 建議下一步：adapter 逐分頁取 tr 內標題含「定期會議事錄」且 href 為 .pdf 的 a，先 HEAD 比對 Content-Length 再決定是否下載，避免重抓 296 MB 未變更大檔

### 臺南問答缺口探測結果

- 探測日期：2026-12-09
- 請求次數：5（清單頁 GET、清單頁 topage=2 GET、第6次定期會 PDF GET、會議紀錄清單頁 GET、會議紀錄清單頁 GET 複核各筆標題）
- 清單頁最新定期會：臺南市議會第4屆第6次定期會議事錄，刊登 2026/6/30
- 清單頁較新會期：無（page1 與 topage=2 皆無第4屆第7次定期會，亦無刊登晚於 2026/6/30 的定期會；第7次僅見第3屆舊檔 2022/12/22）
- 定期會議事錄最後會議日期：2025-12-02（全檔 5,919 頁逐頁掃描，最後一個「時間：中華民國…」為民國 114 年 12 月 2 日）
- 現有解析器最新問答日期：2025-12-02，proceedings_qa_records 共得 126 筆，event_date 晚於 2025-12-02 者 0 筆
- 會議紀錄頁：全部 7 筆均為委員會名單，逐筆為 2025/12/4「115年度各種委員會名單」、2024/12/2「114年度各種委員會名單」、2024/1/2「113年度各種委員會名單」、2023/2/8「112年度各種委員會名單」、2021/11/30「111年度各種委員會名單」、2020/12/1「110年度各種委員會名單」、2020/8/12「109年度各種委員會名單」；無 2026 定期會質詢紀錄
- 原因判定：尚未刊登——第6次定期會議事錄本身會議記錄止於 2025-12-02，清單頁無更新會期議事錄可抓，非解析器漏抓
- 建議下一步：待第4屆第7次定期會議事錄刊登後由既有排程自動補抓；另可在 adapter 下載前以 HEAD 比對 Content-Length，PDF 未變時跳過 296 MB 重抓

## 五、新北市議會

- **議事錄檢索系統 `ntpbook.ntp.gov.tw`**　已確認，是一般 HTML 站，與 Blazor 議案系統不同，比舊文件寫的好抓。
  - 首頁 `/Home/Home/IndexByMJ` 列第2–4屆各會期，例 `/Home/BookAgenda?cBookMdslID=496a0400-7cf8-4d46-819b-32bbe1753a02`（第4屆第8次定期會），內有各場會議紀錄與審查委員會紀錄連結（`ViewExamAnnex`、`ViewExamRecord`）。
  - 附錄頁 `/Home/BookAnnex?cBookMdslID=…` 提供 PDF：第3屆（110 年 7 月）那期有數十份「○月○日○議員個人書面質詢及答復」PDF，例 `https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/01afc4aa-1960-4ac7-976f-383fa0d59e1d.pdf`（只確認連結存在，PDF 未開）。
  - 第4屆第8次定期會的附錄目前只見「市政總質詢順序表」「各審查委員會召集人及委員名單」等，沒看到書面質詢。
- 市府施政書面報告開放資料：`https://data.ntpc.gov.tw/datasets/df11f880-d5b5-4e43-93e0-a48b15e7af31`（只看到搜尋摘要，**未確認**）。`data.ntpc.gov.tw` 對 curl 回 WAF「Request Rejected」（已確認），需要正常瀏覽器 UA，或改走其 API 規範。
- robots：`ntpbook.ntp.gov.tw`、`bms1.ntp.gov.tw` 都是 404，沒有限制（已確認）。

### 新北書面質詢探測結果

- 探測日期：2026-12-09
- 請求次數：9（PDF HEAD×1、PDF GET×3、IndexByMJ 首頁 GET×2、AdvancedSearch/GetMdslList?mj=03 GET×2（首次路徑錯誤回 404）、BookAnnex 頁 GET×1）
- 檔案名稱與大小：①「110年7月30日劉議員哲彰書面質詢及答復」（`01afc4aa-…d59e1d.pdf`）148,961 bytes；②「110年7月28日蔡議員錦賢個人書面質詢及答復」（`ccac3927-…db51.pdf`）267,214 bytes；③「110年7月28日、7月30日黃議員俊哲個人書面質詢及答復」（`071ef3e4-…14a.pdf`）144,359 bytes，三份皆取自第3屆第5次定期會 BookAnnex 頁
- 是否有文字層：是；①4 頁（各頁非空白字元 430/371/344/379）、②10 頁（600/310/584/514/468/385/366/338/381/375）、③4 頁（261/344/668/68）
- 是否含警察局質詢：否；三份抽樣檔的答復承辦單位為衛生、水利、教育、城鄉發展、工務、捷運工程、環境保護、觀光旅遊等局處，均未含警察局
- 是否附答復：是；「答復內容：」、答復機關與承辦局科聯絡資訊與質詢在同一 PDF 內
- 質詢與答復標示格式：質詢事項：／答復內容：
- 抽樣頁碼：全檔，①第 1–4 頁、②第 1–10 頁、③第 1–4 頁
- 建議下一步：可寫解析器按「質詢事項：／答復內容：」切段、以「承辦局（處、會）：」篩出警察局案件；第3屆各會期清單用 AdvancedSearch/GetMdslList?mj=03 取 book ID 再開 BookAnnex 頁（第5次定期會附錄即有 48 份書面質詢及答復 PDF）。

### 新北警察局書面答復探測結果

- 探測日期：2026-12-09
- 請求次數：11（BookAnnex 頁 GET×1、個人書面質詢及答復 PDF GET×10）
- 檢查附錄頁：第3屆第5次定期會 `https://ntpbook.ntp.gov.tw/Home/BookAnnex?cBookMdslID=189e4f45-e07f-4d1f-b2a7-267893a34844`（48 份個人書面質詢及答復 PDF）
- 下載 PDF 數：10（均取自第5次定期會、10 位不同議員：蔡錦賢、金中玉、游輝宂、黃俊哲、鄭宇恩、李坤城、高敏慧、張維倩、李翁月娥、馬見Lahuy．Ipin）
- 含警察局答復的 PDF：「110年7月28日、7月30日鄭議員宇恩個人書面質詢及答復」`https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/211fbfdb-aca0-45aa-84c1-4961a219456c.pdf`；「110年7月28日張議員維倩個人書面質詢及答復」`https://ntpbook.ntp.gov.tw/Mam/BookAnnex/202108/1e29f454-1b4f-4d0a-936c-4b46791ab19f.pdf`
- 警察局承辦標示原文：`承辦局（處、會）：警察局`
- 現有解析器結果：各 PDF 的 reply_agency_labels blocks／written_reply_qa_records 筆數為蔡錦賢9/0、金中玉5/0、游輝宂14/0、黃俊哲2/0、鄭宇恩7/1、李坤城5/0、高敏慧1/0、張維倩5/1、李翁月娥2/0、馬見Lahuy．Ipin2/0；raw「警察局」在承辦標示之外亦出現於鄭宇恩（2 處）與張維倩（3 處）兩份，皆屬有承辦標示之 PDF，另 8 份全文無「警察局」
- 判定：找到警察局答復——10 份抽樣中 2 份含警察局承辦答復，冒號前有無空白兩種標示寫法解析器皆正確產出紀錄；同步警告所查的 20 份 PDF 與本批樣本不同，本次結果無法推定該批是樣本無警察局案件或解析器漏判
- 建議下一步：取同步實際下載的 20 份 PDF 逐份跑 reply_agency_labels 比對承辦局分布，確認警告成因；解析器本身目前無需修改

### 新北會議紀錄文字版探測結果

- 探測日期：2026-12-31
- 請求次數：20（robots.txt GET×2、IndexByMJ GET×1、BookAgenda GET×4（第8、7次定期會與第9、10次臨時會）、會議紀錄頁與檔案 GET×13）
- 檢查會期：第4屆第8次定期會（ViewRecord×37、ViewExamRecord×52、ViewExamAnnex×12、/Mam/BookAgendaAnnex 直連 PDF×38、影音 BookRundownA×37／ExamVideo×52）；第4屆第7次定期會（ViewRecord×27、ViewExamRecord×37、ViewExamAnnex×9、直連 PDF×41、BookRundownA×27／ExamVideo×37）
- 抽查紀錄1：第4屆第8次定期會市政總質詢，2026-09-16，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=1fe86a82-deb8-4e2d-8cdd-b666262d4def，387001 bytes，文字層：有，「警察局」15 次，警察局答詢：有
- 抽查紀錄2：第4屆第8次定期會一至六審各機關聯合業務報告及質詢，2026-08-20，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=4327eaf3-65a3-4095-9ea9-aac981e7d1bf，341379 bytes，文字層：有，「警察局」34 次，警察局答詢：有
- 抽查紀錄3：第4屆第8次定期會委員會分組審查116年度總預算案會議紀錄清單頁，2026-09-18，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewExamAnnex?bookAgendaID=59e7b62c-4da7-4179-8438-ca495af13742，18382 bytes，文字層：有，「警察局」0 次，警察局答詢：無
- 抽查紀錄4：第4屆第8次定期會第6審查委員會議紀錄，2026-09-18，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewExamRecord?bookAgendaID=59e7b62c-4da7-4179-8438-ca495af13742&examId=06&examName=%E7%AC%AC6%E5%AF%A9%E6%9F%A5%E5%A7%94%E5%93%A1%E6%9C%83，152726 bytes，文字層：有，「警察局」2 次，警察局答詢：無
- 抽查紀錄5：第4屆第7次定期會市政總質詢，2026-06-03，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=e7f8065e-4312-4f8f-a0b1-2860cf0a6474，488366 bytes，文字層：有，「警察局」7 次，警察局答詢：有
- 抽查紀錄6：第4屆第7次定期會第4審查委員會議紀錄，2026-04-15，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewExamRecord?bookAgendaID=3a1418d8-84c4-419b-b6ac-8213fb6da8db&examId=04&examName=%E7%AC%AC4%E5%AF%A9%E6%9F%A5%E5%A7%94%E5%93%A1%E6%9C%83，132320 bytes，文字層：有，「警察局」0 次，警察局答詢：無
- 抽查紀錄7：第4屆第8次定期會市政總質詢摘要紀錄，2026-09-16，https://ntpbook.ntp.gov.tw/Mam/BookAgendaAnnex/202609/fce66f88-0f90-435b-8977-12318eb2b9e2.pdf，165390 bytes，文字層：有，「警察局」2 次，警察局答詢：無
- 抽查紀錄8：第4屆第7次定期會市政總質詢摘要紀錄，2026-06-03，https://ntpbook.ntp.gov.tw/Mam/BookAgendaAnnex/202606/c9776828-25a6-4e45-b3db-e68f7bfe5f50.pdf，145890 bytes，文字層：有，「警察局」1 次，警察局答詢：無
- 紀錄連結格式：院會逐字稿 `/Home/BookAgenda/ViewRecord?cBookAgendaID=<guid>`（HTML 內嵌全文）；審查會逐字稿 `/Home/BookAgenda/ViewExamRecord?bookAgendaID=<guid>&examId=NN&examName=<urlenc>`；審查會紀錄清單 `/Home/BookAgenda/ViewExamAnnex?bookAgendaID=<guid>`；摘要紀錄與審查會紀錄檔 `/Mam/BookAgendaAnnex/<YYYYMM>/<guid>.pdf`；皆同站 GUID 網址，格式穩定
- 發言標示格式：逐字稿為單一文字流，發言者以「姓氏＋職稱＋名：」逐段標示——議員質詢如「林議員國春：」「黃議員淑君：」，官員答復如「方局長仰寧：」「侯市長友宜：」，主席台作「主 席：」；摘要紀錄列席名單載「警察局局長方仰寧」
- 警察局答詢：46 組（方局長仰寧答復輪次：第8次定期會市政總質詢 14、一至六審業務質詢 30、第7次定期會市政總質詢 2），見抽查紀錄1、2、5
- 授權與robots：`https://ntpbook.ntp.gov.tw/robots.txt` 回 404（無限制）；頁尾僅「新北市議會，機關地址：22044新北市板橋區文化路二段166號 電話：886-2-22521212」，無著作權聲明
- 判定：有文字版警察局答詢——院會與審查會會議紀錄皆為含文字層的 HTML 逐字稿，3 份院會紀錄均見議員質詢後警察局長答復，例「林議員國春：……行人應該走在斑馬線上對不對？局長。 方局長仰寧：行人穿越道，是，各類的行人穿越道。」
- 建議下一步：會期清單 `https://ntpbook.ntp.gov.tw/Home/Home/IndexByMJ` 取 book_id 開 `/Home/BookAgenda?cBookMdslID=<guid>`；紀錄頁 `ViewRecord?cBookAgendaID=<guid>`（院會）與 `ViewExamRecord?bookAgendaID=<guid>&examId=NN`（審查會）；以「<姓>議員<名>：」切質詢、「方局長仰寧：」等警察局官銜切答復；近兩年約涵蓋第4屆第5–8次定期會，按抽樣密度粗估 800–1,600 組警察局答詢可入庫
- 審查會補查：2026-12-31 查 bookAgendaID=59e7b62c-4da7-4179-8438-ca495af13742 的 ViewExamRecord examId 01、02、03、04、05（2026-09-18 第4屆第8次定期會總預算分組審查），皆為含文字層 HTML；警察局答詢：01 無（「警察局」僅 1 次且出現在議員發言內）、02 無、03 無（答復局長為宋德仁、馮兆麟、黃國峰等，非警察局）、04 無、05 無；連同先前已查的 06，六個審查會逐字稿皆無警察局答復，判定審查會紀錄不值得接入
- 較早會期接入：2026-12-31 開啟第4屆第1次定期會（2023，112-04-27 市政總質詢 ViewRecord d8d7a6de-e410-4fe1-ac09-6b2ebc497041）與第5次定期會（2025，114-05-07 業務質詢 c60829e9-41ae-4023-8e73-b6c952d4e1b8、114-04-24 預備會議 207dc042-f499-4b15-9b1d-94380aa5f60d）之逐字稿與同列摘要紀錄 PDF；摘要紀錄皆有文字層，列席名單以「警察局局長廖訓誠」標示局長；解析器產出：2023-04-27→0 筆（局長列席未發言）、2025-05-07→4 筆、2025-04-24→0 筆（預備會議無質詢）
- 第3屆接入：2026-12-31 確認 IndexByMJ 首頁只列所選屆次（預設第4屆），第3屆會期清單走 `https://ntpbook.ntp.gov.tw/Home/AdvancedSearch/GetMdslList?mj=03`（JSON Text/Value，含第3屆第1–8次定期會與臨時會、成立大會、程序會）；抽查第8次定期會 `BookAgenda?cBookMdslID=0145f45c-c787-4e74-946d-78ddbd5c0a51`（質詢列 23 筆）之 2022-08-24 業務質詢 `https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=ce438c80-28ef-4505-9caa-d8b811666ad4` 配同列摘要紀錄（列席名單同載「警察局局長黃宗仁」，答復標示「黃局長宗仁：」）得 record_qa_records 2 筆，與第5次定期會 `BookAgenda?cBookMdslID=189e4f45-e07f-4d1f-b2a7-267893a34844` 之 2021-04-20 業務質詢 `https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=546eca72-e7f4-47ca-ae8e-9fe9d317bd43`（局長列席未發言）得 0 筆；兩份逐字稿標題日期均為「111年09月23日」式無「民國」前缀，event_date 由議程列日期補上
- 分局長／大隊長銜解析修正量測：2027-01-02 以 2 次 GET（間隔 ≥3 秒）重開 4327eaf3（2026-08-20）與 3b9fe62c（2018-09-03）兩份逐字稿，record_qa_records 修正前後筆數為 2026-08-20 場 7→7、2018-09-03 場 0→0；兩頁均無分局長／大隊長等新職稱發言標示（「分局長」各僅 1 次且皆在答復／質詢內文），故筆數相同

### 新北第2屆會議紀錄探測結果

- 探測日期：2027-01-01
- 請求次數：13（robots.txt GET×1、AdvancedSearch/GetMdslList?mj=02 GET×1、BookAgenda GET×2、ViewRecord GET×5、摘要紀錄 PDF GET×4）
- robots.txt：HTTP 404（無此檔＝無爬蟲限制）
- 會期清單網址：https://ntpbook.ntp.gov.tw/Home/AdvancedSearch/GetMdslList?mj=02
- 檢查會期：第2屆第2次定期會（質詢列 20 場）；第2屆第8次定期會（質詢列 22 場）
- 抽查紀錄1：第2屆第2次定期會市政總質詢，2015-10-27，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=21bebd50-59a6-4947-9f15-1bf5a9327948，573835 bytes，文字層：有，警察局答詢：有，解析器：2 筆
- 抽查紀錄2：第2屆第2次定期會業務質詢（一、二審各機關業務報告及質詢），2015-10-02，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=e3d151e1-7d12-48fa-8057-513b37ceadb2，336084 bytes，文字層：有，警察局答詢：無，解析器：0 筆
- 抽查紀錄3：第2屆第8次定期會預備會議（議程含市政總質詢抽籤），2018-08-23，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=aa70b124-e68f-4cf4-8f6e-6e7e6baab61c，74249 bytes，文字層：有，警察局答詢：無，解析器：0 筆
- 抽查紀錄4：第2屆第8次定期會業務質詢（一、六審各機關聯合業務報告及質詢），2018-09-03，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=3b9fe62c-d3dc-4bc4-b19c-4e5d9b7c6e14，382565 bytes，文字層：有，警察局答詢：有，解析器：0 筆
- 抽查紀錄5：第2屆第8次定期會市政總質詢，2018-09-25，https://ntpbook.ntp.gov.tw/Home/BookAgenda/ViewRecord?cBookAgendaID=340136b8-027e-4868-892e-0e61176e1da7，497168 bytes，文字層：有，警察局答詢：無，解析器：0 筆
- 發言標示格式：議員質詢如「廖議員裕德：」「陳議員世榮：」；警察局長答復「胡局長木源：」；副局長代理答復「江副局長振茂：」；其他局處如「江局長俊霆：」
- 局長證明：第2次定期會 2015-10-27 與第8次定期會 2018-09-25 之摘要紀錄列席名單皆載「警察局局長胡木源」；2018-09-03 業務質詢摘要紀錄載「警察局副局長江振茂」並註「警察局胡局長因髖部開刀，術後靜養」
- 解析器產出：2 筆（抽查紀錄1–5 各為 2、0、0、0、0 筆）
- 判定：第2屆有文字版警察局答詢——第2、8次定期會院會逐字稿皆為含文字層 HTML，市政總質詢場見議員質詢後「胡局長木源：」逐段答復，業務質詢場警察業務由「江副局長振茂：」答復
- 建議下一步：會期清單 `https://ntpbook.ntp.gov.tw/Home/AdvancedSearch/GetMdslList?mj=02` 列第2屆 8 次定期會（質詢列各約 20–22 場），現存 0 筆；抽查 5 場中 2 場有警察局答詢、解析器產出 2 筆，預計全屆約 160 場質詢可入庫約 60 筆；解析器漏讀副局長銜答復（「江副局長振茂：」，摘要紀錄作「警察局副局長江振茂」），且逐字稿內文民國日期可能誤取引文日期（第8次定期會總質詢 transcript_date 誤為 103-12-10、實為 2018-09-25），接入單宜一併處理

## 六、桃園市議會

- **會議記錄 PDF（依日期、依局處，含警察局問答）**　已確認：`https://www.tycc.gov.tw/TC/meeting.aspx?mid=41`
  - 例：「2026/09/23第20次會議：警察局工作報告及說明.pdf」`https://www.tycc.gov.tw/upload/41/2026092314112461917第20次會議：警察局工作報告及說明.pdf`（870 KB，有文字層）。
  - 內文為「(二十)警察局（115 年 9 月 3 日） 陳議員雅倫問：… 廖警察局長答：… 再問：…」，是**問答體逐段紀錄**，「局長」出現 115 次。
  - 另有「市政總質詢」各次 PDF（第24、25、27、28次會議）。
- 議事錄（每會期分冊 PDF）　已確認：`https://www.tycc.gov.tw/TC/file.aspx?mid=44`，例「壹、第3屆第7次定期會.pdf」。
- 其他：
  - 市政總質詢（新聞形式）`new.aspx?mid=50`（已確認，共 156 頁）
  - 相關質詢審查及活動表 `file.aspx?mid=45`（只取得連結，**未確認**）
  - 議事日程表 `schedule.aspx?mid=40`（已確認有「第3屆第23、24次臨時會議事日程表」）
- 沒有找到議案檢索（與舊文件相同）。
- robots：`/robots.txt` 302 到 `/TC/404.html`，沒有 robots 檔（已確認）。著作權：舊文件記載「著作權法第 9 條標的可自由利用，其餘需合理使用或授權」（本次未重新核對）。

### 桃園市政總質詢探測結果

- 探測日期：2026-12-09
- 請求次數：2（meeting.aspx 頁 GET×1、PDF GET×1）
- 檔案名稱與網址：2026102011140941877第38次會議：市政總質詢.pdf　`https://www.tycc.gov.tw/upload/41/2026102011140941877%e7%ac%ac38%e6%ac%a1%e6%9c%83%e8%ad%b0%ef%bc%9a%e5%b8%82%e6%94%bf%e7%b8%bd%e8%b3%aa%e8%a9%a2.pdf`
- 檔案大小：726,847 bytes（約 0.7 MB）
- 是否有文字層：是（全檔 71 頁，抽取非空白字元 36,885）
- 是否含警察局答復：否；「警察局長答」出現 0 次，本場次警察局未列席
- 答復人標示格式：無
- 現有解析器結果：parse_exchanges 共 250 組，答復人含警察 0 組
- 會議日期標示：（115 年 10 月 1 日）
- 抽樣頁碼：全檔第 1–71 頁；「警察」字樣僅見於第 12、70 頁
- 建議下一步：本場 PDF 無警察局答復，無法判定以答復人含「警察」過濾 parse_exchanges 是否足以建 police council_qa；建議再抽一場含警察局答復的市政總質詢 PDF 驗證後再決定擴充。

### 桃園市政總質詢第二場探測結果

- 探測日期：2026-12-09
- 請求次數：2（meeting.aspx 頁 GET×1、PDF GET×1）
- 檔案名稱與網址：2026101915084497550第37次會議：市政總質詢.pdf　`https://www.tycc.gov.tw/upload/41/2026101915084497550%e7%ac%ac37%e6%ac%a1%e6%9c%83%e8%ad%b0%ef%bc%9a%e5%b8%82%e6%94%bf%e7%b8%bd%e8%b3%aa%e8%a9%a2.pdf`（清單依 uploaded_on 最新優先，首檔即命中，未再探其他檔）
- 檔案大小：401,325 bytes（約 0.4 MB）
- 是否有文字層：是（全檔 49 頁，抽取非空白字元 26,605）
- 是否含警察局答復：是；「警察局長答」出現 8 次
- 答復人標示格式：○警察局長答：
- 現有解析器結果：parse_exchanges 共 114 組，答復人含警察 8 組
- 會議日期標示：（115 年 9 月 30 日）
- 抽樣頁碼：全檔第 1–49 頁掃描；警察局長答復集中於第 47–48 頁
- 建議下一步：以答復人含「警察」過濾 parse_exchanges 足以從桃園市政總質詢 PDF 建 police council_qa（本場 8 組答復人皆為○警察局長），可擴充。

### 桃園會議清單分頁探測結果

- 探測日期：2026-12-09
- 請求次數：3（清單頁 GET×3：pn 缺省＝第 1 頁、pn=2、pn=13）
- 清單頁網址：`https://www.tycc.gov.tw/TC/meeting.aspx?mid=41`
- 是否有分頁：是，GET 連結分頁（頁尾列 pn=1…13，每頁 c=20 筆，最新在前）
- 分頁參數格式：`?pn=N&mid=41&c=20&b=&s=&key=`（pn 為頁碼）
- 第一頁 PDF 連結數：警察局工作報告 1、市政總質詢 15
- 較舊分頁 PDF 連結數：pn=2 警察局工作報告 0、市政總質詢 0；pn=13 警察局工作報告 0、市政總質詢 0（兩頁皆僅會議紀錄等 PDF）
- 第一頁最舊一筆：第20次會議：警察局工作報告及說明，uploaded_on 2026-09-23
- 建議下一步：新檔依上傳日落在第一頁，tao_qa 只讀第一頁對每日輪轉無缺漏；若需回溯前期市政總質詢，另開一次性 sweep 掃 pn=3..12 再決定是否擴充。

### 桃園會議清單較舊分頁探測結果

- 探測日期：2026-12-09
- 請求次數：12（清單頁 GET×12：pn=3..12 各一次、pn=5 與 pn=8 各複查一次取 uploaded_on）
- 掃描分頁：pn=3 至 pn=12（`?pn=N&mid=41&c=20&b=&s=&key=`，每頁 c=20 筆）
- 各頁警察局工作報告連結數：pn=3 1、pn=4 0、pn=5 1、pn=6 1、pn=7 0、pn=8 1、pn=9 0、pn=10 0、pn=11 0、pn=12 0
- 各頁市政總質詢連結數：pn=3 15、pn=4 0、pn=5 14、pn=6 15、pn=7 0、pn=8 14、pn=9 0、pn=10 0、pn=11 0、pn=12 0
- 最舊警察局工作報告：第16次會議：警察局、新聞處工作報告及說明，uploaded_on 2024-11-06（pn=8）
- 最舊市政總質詢：第19次會議：市政總質詢，uploaded_on 2024-11-11（pn=8）
- 判定：有；pn=3、5、6、8 皆含更舊的警察局工作報告與市政總質詢 PDF，pn=4、7、9–12 無此兩類連結
- 建議下一步：可擴充 tao_qa 加掃 pn=3..8 回補歷史問答；同一會次名稱會在不同分頁以不同 uploaded_on 重複出現（屆次不同），去重以 PDF url 為準。

### 桃園議事錄分冊探測結果

- 探測日期：2026-12-31
- 請求次數：9（經台灣端橋接 tw-get.mjs：robots.txt GET×1、清單頁 GET×4：pn=1、2、3、6、分冊 PDF HEAD×2、分冊 PDF GET×2）
- robots.txt：GET 回 HTTP 302 → /TC/404.html，無 robots 檔，不禁止本路徑
- 清單頁網址：`https://www.tycc.gov.tw/TC/file.aspx?mid=44`；分頁為 GET 連結 `?pn=N&mid=44&cid=&cchk=`，pn=1–6 共 6 頁，最新在前，每頁 4 個會期、每會期 4–6 個分冊檔
- 分冊涵蓋年份：最新第3屆第8次定期會（pn=1）、最舊第1屆第1次定期會（pn=6）；2022 年對應第2屆第8次定期會（pn=3，第2屆末次定期會，內文自稱「本屆最後一次大會」、鄭市長時期），2023 年對應第3屆第1、2次定期會（pn=2）
- 2022年抽查：`https://www.tycc.gov.tw/upload/44/壹、第2屆第8次定期會.pdf`、15,176,121 bytes、3,774 頁、文字層：有（3,774 頁皆 >50 非空白字元）、「警察局」出現 492 次、警察局答詢：有（「…警察局長答：」等警察答復標記 312 次）、parse_exchanges 全檔 600 組、答復人含警察 19 組
- 2023年抽查：`https://www.tycc.gov.tw/upload/44/2024022314151093909壹、第3屆第1次定期會.pdf`、16,277,998 bytes、4,950 頁、文字層：有（4,948 頁 >50 非空白字元）、「警察局」出現 963 次、警察局答詢：有（「…警察局長答：」等警察答復標記 614 次）、parse_exchanges 全檔 1,143 組、答復人含警察 45 組
- 發言標示格式：議員「<姓>議員<名>問：」、警察局答復「<姓>警察局長答：」或「警察局<單位><官銜>答：」（例「許警察局長答：」）
- 判定：兩年皆有文字版警察局答詢——第2屆第8次定期會（2022）見「…警察局長答：」式警察答復標記 312 個，第3屆第1次定期會（2023）見 614 個
- 建議下一步：讀 `https://www.tycc.gov.tw/TC/file.aspx?mid=44` 分頁（`?pn=N&mid=44&cid=&cchk=`），取標題含「壹、」且含「定期會」的 `/upload/44/*.pdf`；parse_exchanges 已能切出警察局答復（19／45 組），但定期會多局處輪答時同議員各局處答復併為一組，實際警察答復標記達 312／614 個，宜改用 _police_segments 類的市政總質詢標記逐段切；估每年定期會一冊約可析出 20–300 組警察局答詢（依切分粒度）
- 接入紀錄：2026-12-31 已接入 tao-vol-qa（TaoQaAdapter volumes=True，每日一冊輪轉）。實測日期標題兩形態：「(N)局處名（YYY年M月D日）」含折行裸日期「（YYY年M月D日）」，及「時間：中華民國<y>年<m>月<d>日(星期x)」；新解析器實跑：第2屆第8次定期會析出 23 條（2022-08-30～09-27），第3屆第1次定期會析出 70 條（2023-03-22～05-25）。
- 較早會期接入：2026-12-31 抽查。`https://www.tycc.gov.tw/upload/44/20220503154926.pdf`（第2屆第6次）15,005,217 bytes、3,178 頁有文字層、析出 44 筆（2021-10-12～11-04）；`https://www.tycc.gov.tw/upload/44/2021102120124188839.pdf`（第一屆第2次，中文數字）14,979,128 bytes、4,190 頁有文字層、析出 58 筆（2015-10-26～11-16）。舊分頁檔名為時間戳、冊名在連結 title/文字；第2屆第5次僅 zip（13,442,719 bytes，內含 .doc/.docx/.pdf 分件，逐一取文字層析出 65 筆，2021-04-15～05-19）。
- 大隊長／分局長答復修補量測：2027-01-02 實跑（經 tw-get.mjs 橋接，各 1 次唯讀 GET，間隔 ≥3 秒）。volume_qa_records 前後筆數：第2屆第8次定期會（2022）36 → 42 筆、第3屆第1次定期會（2023）116 → 121 筆。新接受警察答復人標籤：警察局交通警察大隊張大隊長、警察局桃園分局黃分局長（2022）；警察局中壢分局唐分局長、警察局交通警察大隊林大隊長、警察局刑警大隊謝大隊長、警察局桃園分局洪分局長、警察局蘆竹分局陳分局長（2023）。

## 七、立法院（只限警政相關）

- 站內已同步立法院議案與質詢，本次不重做。補充兩點：
  - 行政院「質詢案件查詢系統」`https://query.ey.gov.tw/`，可依「辦理機關」篩選（內政部／警政署），有質詢與答復全文（只看到搜尋摘要；robots.txt 回 HTML、沒有規則，**未確認**）。
  - 第三方 `ly.govapi.tw` 的 robots：`User-agent: *` / `Crawl-delay: 3`（已確認）。
- 對地方警察局備詢的價值低於上面各議會，只在議員引用中央政策時有參考價值。

---

## 八、建議優先序（對備詢工具最有價值、也最可行）

| # | 新增資料 | 來源 URL | 格式 | 難度 | 法律／robots 注意 |
|---|---|---|---|---|---|
| 1 | **臺中警察局「質詢—答復」配對**：從議事錄業務質詢、市政總質詢、各委員會審查議案場次中，取出每位議員對警察局的提問與局長（或分局長、科長）的答復，附日期、會期、議員 | `https://yishi.tccc.gov.tw/api/ProceedingsBackWeb/FrontList`（`meetingTypeId`＋`keywordList=警察局`）→ `FrontDetail?id=` | JSON | **低**（資料已在抓，只差依 speaker 輪替配對；發言人名稱含「警察局」即為答復方） | robots 無限制；網站宣稱 All rights reserved。建議站內只顯示摘要與原文連結，全文對外散布前先函詢 |
| 2 | **臺中議案補日期**：審查日用「各委員會審查議案」場次的關鍵字比對（同時取得局長在審查會的口頭說明）；查不到時退回會期起訖 | 同上 API；會期起訖用議事日程表 `https://www.tccc.gov.tw/wb_download13.asp?uno=&cno=49`（PDF 有文字層） | JSON＋PDF | **中**（案由截斷、標點要做模糊比對；日程表 PDF 要解析） | 同上 |
| 3 | **高雄質詢答復譯文稿**（警消衛環部門業務質詢、市政總質詢，逐場 PDF，含日期與議員清單） | `https://cissearch.kcc.gov.tw/System/BulletinDraft/Default.aspx?councilorfullname=…&meetcode=…`；入口 `system/municipalquestion/default.aspx` | HTML 清單＋PDF | **中**（要從 DealData 列舉 meetcode；PDF 長） | robots 無限制，但**授權最嚴（僅個人非商業）**，建議只存 metadata 與連結，不轉存全文 |
| 4 | **桃園警察局工作報告及說明問答**（每會期一份，「議員問／局長答」格式）＋市政總質詢 PDF | `https://www.tycc.gov.tw/TC/meeting.aspx?mid=41` | HTML 清單＋文字層 PDF | **低～中**（檔名含日期與局處，「問：／答：」格式好切） | robots 無檔；著作權聲明本次未重核 |
| 5 | **臺北書面質詢（警政衛生）**：議員、日期、題目、內文；桃園、新北沒有議案資料時可當跨市比較的題庫 | `https://gaz.tcc.gov.tw/search/dq/deptID/警政衛生/result.html?sort=desc&sortField=date` | HTML | **中**（`doc_viewer` 的穩定 ID 未確認，可能要抓清單頁內文） | robots 無檔；舊文件記載「可合理使用、需註明出處」 |

不建議投入：
- 臺南議事錄：單檔約 296 MB，可能是掃描檔。
- 新北書面質詢：只在部分會期附錄出現。
- 臺中書面答復與管考平台：府內系統、不公開，要做只能接警察局內部資料，需另案授權。

---

## 附註

本次沒有做的事：
- 高雄書面答覆頁兩次查詢都無結果，已停手，原因不明。
- 臺南議事錄 PDF 的內容沒看到。
- 臺北書面質詢的答復欄與穩定連結沒核對。
- 臺中議員個人質詢 VOD 與 agenda-vod 的內容沒看到。
- 各站授權聲明只重核了臺中與研考會，其他沿用 `docs/govintel/NATIONAL_COUNCIL_EXPANSION.md`。

### 警察局答復抽查

`scripts/national-answer-audit.py` 是唯讀抽查程式：從查詢 gateway 讀出各城市已存的 `council_qa` 紀錄，逐城抽樣，重新下載官方頁面／PDF 比對引文、答復機關與日期，不寫入、不刪除任何資料庫，也不儲存或印出官方全文（只輸出紀錄 id、標籤、日期、官方連結與筆數）。

```
python scripts/national-answer-audit.py --gateway-url https://govintel-query-gateway.irisx-tracker.workers.dev [--sample 30] [--seed N] [--city txg] [--out report.json]
```

- `--sample`：每城抽查筆數上限（預設 30）。`--seed`：整數種子（預設當天序數），同種子抽出同批。
- `--city`：可重複，`txg tpe tao tnn nwt khh`，預設六都全跑。
- 桃園每次最多抓 4 份不同 PDF、臺南最多 1 份（單檔約 300 MB），其餘不限文件數。
- 輸出：stdout 與 `--out` 為 JSON；stderr 每城一行 `checked / wrong_agency / needs_review / date_mismatch / quote_not_found`。
- 結束碼：0＝跑完（含發現錯誤）；1＝有任一指定城市的 gateway 讀取失敗。
- 新北、高雄目前沒有存到警方答復，只回報 `stored`；若有紀錄以 `unsupported` 計數，不視為失敗。

發現種類（`findings[].kind`）：
- `wrong_agency`：引文落在非警察局機關（或議員、主席等）的發言段。
- `needs_review`：引文所在段落的答復機關無法判定（無標記或標記不含機關關鍵字）。
- `quote_not_found`：存的答復摘錄在官方原文找不到。
- `question_not_found`：標題冒號後的質詢摘錄在官方原文找不到（臺北不檢查）。
- `date_missing`：紀錄沒有 `event_date`。
- `date_unverified`：官方原文找不到可對照的日期。
- `date_mismatch`：存的日期與官方日期不符；臺北存的為質詢日、官方為答復日，質詢日晚於答復日或早於答復日 366 天以上才算。

實跑結果（2026-12-30，`--seed 1`，對 public gateway）：

| 城市 | source_id | stored | sampled | checked | wrong_agency | 其他發現 |
|---|---|---|---|---|---|---|
| 臺中市 | N-COUNCIL-TXG-QA | 211 | 30 | 30 | 0 | 無 |
| 臺北市 | N-COUNCIL-TPE-QA | 172 | 30 | 30 | **24** | 無 |
| 桃園市 | N-COUNCIL-TAO-QA | 141 | 30 | 30 | 0 | 無 |
| 臺南市 | N-COUNCIL-TNN-QA | 713 | 30 | 30 | 0 | 無 |
| 新北市 | N-COUNCIL-NWT-QA | 0 | 0 | 0 | 0 | 無存量 |
| 高雄市 | N-COUNCIL-KHH-CAT | 0 | 0 | 0 | 0 | 無存量 |

臺北 24 筆 `wrong_agency` 紀錄 id（官方字號皆為衛生、消防、地政、環保、民政等 `府授…` 非警字號）：141114、141115、141117、140955、140877、140960、139920、139255、139253、139249、139250、138805、138720、138715、138010、138006、137781、137776、139082、138007、137189、137182、137175、137171。
