# #13 公開議會直播導航與會後對帳

**建議：`NEEDS_OWNER_DECISION`。** 保留已合併的預錄導航。請擁有者決定是否值得為單一公開會議取得影音利用確認、安排一名實際使用者及一名獨立核對者，並做上限 30 分鐘的試跑。若用途確認或測量人力無法取得，應停在官方連結與既有預錄流程。若兩者可取得，先量測導航效益與定位誤差，再決定是否投資自動化。

## 後續合併回答了什麼

查閱於 2026-12-02（Asia/Taipei）。本次 clone 的基準為 `573ebf2bd4515df8ff73cd8de12f8658d6c03ece`。[Issue #13（含擁有者留言）](https://github.com/Reese-max/taichung-police-intel/issues/13)。

- [PR #18](https://github.com/Reese-max/taichung-police-intel/pull/18)、[PR #51](https://github.com/Reese-max/taichung-police-intel/pull/51)、[PR #97](https://github.com/Reese-max/taichung-police-intel/pull/97) 已關閉且未合併。PR #207（`68e3648`）交付預錄、手動收據與本機瀏覽器流程。#222 補錄音恢復，#226（`dc342ea`）防重複 crash gap，#232（`d2d54f6`）已驗證並保留供應商給的詞級時間戳，或明確標示不可用。10/21 留言的「詞級時間戳缺少」已部分過時，實際 Groq 詞級結果仍待核對。直接擷取官方直播、自動對帳及與日報銜接仍待驗收。[#207](https://github.com/Reese-max/taichung-police-intel/pull/207) · [#222](https://github.com/Reese-max/taichung-police-intel/pull/222) · [#226](https://github.com/Reese-max/taichung-police-intel/pull/226) · [#232](https://github.com/Reese-max/taichung-police-intel/pull/232)。
- 2026-08-14 的既有 Groq VOD canary 記錄一個 5 分鐘片段，CER 6.18%，參考標註的 `independent_human_signoff=false`。該數字只適用該次會後片段及當時參考文本。見 `groq-asr-canary-2026-08-14.json:6`、`evaluation/groq-asr-cer-2026-08-14.json:5`、`:15`。

## 外部證據

下列資料於 2026-12-02 查閱。廠商資料用來核對產品能力，個案經驗的效益和錯誤率待在本地場景量測。

| 來源 | 查核結果 |
| --- | --- |
| [Granicus 2026-01 更新](https://granicus.com/blog/granicus-january-2026-semiannual-update-ai-agents-and-federal-cloud-solutions/) | 自主管理的直播／隨選字幕列為預覽，含即時 AI、多語及可搜尋字幕。會議資訊問答是同一公告中另一項能力，無從據此推論字幕會自動成為官方議事紀錄。 |
| [Reuters 原新聞稿](https://www.reuters.com/media-center/reuters-launches-industry-leading-live-transcriptions-real-time-video-reuters-2026-08-04/) · [產品頁](https://reutersagency.com/live-ai-transcription-tool) | 新聞稿原址本次無法開啟。現行一手產品頁確認滾動時間碼、結束後附於 VOD，以及直播 AI 逐字稿未經 Reuters 記者審稿。 |
| [AssemblyAI 更新紀錄](https://www.assemblyai.com/changelog) · [即時轉錄頁](https://www.assemblyai.com/products/streaming-speech-to-text) | 官方 2026-03-03 發布條目（issue 寫為 03-17）列出 Universal-3-Pro streaming 說話者標籤、實體偵測與語言切換。現行主產品列表已改列 STT-3.7 Realtime／Realtime-Agent，分別 US$0.30／0.45 每小時，按連線期間計費。Issue 的 US$0.15 是舊產品參考值。 |
| [Twilio 2026-01-28 公告](https://www.twilio.com/en-us/changelog/word-timings-and-multi-language-detection-for-twilio-real-time-t) | 正式推出逐詞時間，逐詞資料可作導航參考，可以用 webhook 或設定後的 persisted transcript。多語自動辨識與引擎及模型選擇有關，不能外推到臺灣議會音訊。 |
| [civictech 討論](https://www.reddit.com/r/civictech/comments/1udw817/city_council_transcriber/) · [ProductivityApps 討論](https://www.reddit.com/r/ProductivityApps/comments/1vectbb/ai_meeting_minutes_with_specific_docx_template/) | 社群經驗提供「沿議程定位、核對通過的會議紀錄」及「長會議易漏姓名、數字、決議」的提問線索，未提供獨立測試或採用成效。 |
| [臺中市議會入口](https://www.tccc.gov.tw/) · [議事錄](https://yishi.tccc.gov.tw/minutes-search) · [VOD 議程實例](https://agenda-vod.tccc.gov.tw/v2_vod03.asp?ano=539&pageno=4&url=31) | 官網分列大會／委員會直播、歷次議程、個人質詢 VOD 及議事錄。可據此設計人工配對鍵。連結存在未回答直播 DVR 長度、兩套系統共有 ID、影像剪輯或議事錄發布延遲。大會直播頁本次查閱逾時，未取得可驗證 playlist。議程 VOD 的網域 `agenda-vod.tccc.gov.tw` 未列入目前的直播／收據 host allowlist（`intel_v2/live_meeting.py:40`、`:94`），可供人工配對，直接作為目前 session locator 會被拒。未擷取音訊。 |
| [臺中市議會錄影、錄音管理規則第 2、5、7 條](https://law.taichung.gov.tw/LawContent.aspx?id=GL000553) | 公開播出有用途限制，會外人員轉錄影音有申請規定，30 年是議會本身的保存義務。權利聯絡人應取得議會就音訊擷取、短暫保存、業務用途、文字投影與外部 ASR 傳輸的適用條款或書面回覆。 |
| [RFC 8216 §§4.3.2.3、4.3.2.6、4.3.3.2–3、6.2.2、6.3.3](https://datatracker.ietf.org/doc/html/rfc8216) · [Groq STT](https://console.groq.com/docs/speech-to-text) | HLS 有滑動播放清單、不連續序號及選用的絕對時間映射。Groq 文件確認 `verbose_json` 可要求 segment／word timing，`whisper-large-v3` 公開價 US$0.111／音訊小時、每請求最低計 10 秒。 |

官方 VOD 和 PDF 可先驗證會議身分。第 4 屆第 6 次定期會第 14 次會議，兩處都記載 2025-12-11。VOD 頁列 31:16，紀錄第 1、3 頁列開始 10:54、散會 11:24，精度只到分鐘。這組資料可供人工比對時鐘與正式決議，直播到 VOD 的逐段映射仍需現場錨點。[官方 VOD](https://agenda-vod.tccc.gov.tw/v2_vod01.asp?ano=527&pageno=4&url=11) · [紀錄第 1 頁](https://www.tccc.gov.tw/pic/DocCouncil/17658142612788%282%29.pdf#page=1) · [紀錄第 3 頁](https://www.tccc.gov.tw/pic/DocCouncil/17658142612788%282%29.pdf#page=3)。

## 執行路徑與驗收差距

| Issue 驗收 | 在基準上的證據及差距 |
| --- | --- |
| Session 合約、明確啟停、預算、no-key | `intel_v2/live_meeting.py:358` 建立來源、ASR、時限與雜湊的 state，`scripts/live-meeting.py:335` 暴露 CLI。現行入口接收本機 PCM WAV（`intel_v2/live_asr.py:123`）及明確授權參數。live 源探測、HLS 音軌擷取、連續節流及實際帳單待驗。 |
| Provisional、段落 ID、interim/final、詞級與 speaker | `intel_v2/live_meeting.py:164`、`:463`、`intel_v2/live_asr.py:106` 保留／驗證時間戳、時間區間及 revision，無效詞級資料有原因碼。Groq 路徑是檔案呼叫，fixture 模擬 interim/final，匿名 speaker 標籤仍須人工確認身分。 |
| 搜尋、WATCH、seek、profile | `intel_v2/live_meeting.py:250`、`:660`、`:696`、`:784` 提供 deterministic 詞彙、搜尋、定位及 bookmark。頁面載入 sidecar，WATCH 走本機瀏覽器流程；可靠播放器映射需另外提供。見 `docs/govintel/issue-13-live-meeting.md:59`、`apps/web/app/live/page.js:24`、`:76`。 |
| 90 秒斷流、ASR outage、預算、crash/restart | `intel_v2/live_meeting.py:327`、`:562`、`:616` 及 `intel_v2/live_asr.py:302` 可保留 gap 及本機恢復證據。實際 CDN 換片、失去絕對時鐘、重新連線後 seek 待 30 分鐘 canary。 |
| VOD 晚到、議事錄矛盾、無來源、版本改變 | `scripts/live-meeting.py:198` 讀操作員交付的 JSON，`intel_v2/live_meeting.py:842` 與 `:951` 可記 before/after、官方 locator、版本與 stale 結果。沒有把官方來源發現、文字比對與審核串為自動流程。 |
| 日報信任門檻與 no-key 回歸 | `intel_v2/live_meeting.py:1001` 只匯出通過本機收據條件的非 fixture 候選。在 `scripts/live-meeting.py:217` 的匯出與正式 publication 間仍缺跨路徑驗收。未核對內容繼續留在導航層。 |

## 離線實驗與下一次驗收

執行 `python -X utf8 -B docs/research/issue-13-replay.py <工作區內尚不存在的輸出目錄>`。Python 須可載入 `Asia/Taipei`，本次用現有 Anaconda Python。沙箱拒讀 Python 新建的暫存子目錄，腳本改在呼叫者的 scratch 目錄寫合成音訊與 sidecar，並阻擋 Groq transport。此 harness 可驗證重播的狀態轉換，正式 CLI 的鎖與 atomic write 未由本次重播驗證。附 [腳本](issue-13-replay.py) 與 [原始 stdout](issue-13-replay.json)。30 分鐘擁有的靜音音訊與 mock 回應走現有 chunk／保存／對帳程式，媒體時鐘加速。驗證 55 段皆 provisional、150 秒 gap、三種最終對帳結果及先前待來源的收據、正式候選為空、網路呼叫及截止後呼叫皆為 0。當 VOD 剪掉片頭 20 秒與休息 90 秒，直播 30／180 秒對應 10／70 秒。沿用第一個 offset 會錯 90 秒。這是有意構造的反例，現場誤差仍未知。

Gemini 複核後，將既有 300 秒 Groq canary 的 1,036 個詞離線送入目前的嚴格驗證器（`intel_v2/live_meeting.py:164`），回傳 `UNAVAILABLE / INVALID_WORD_TEXT`。排除 31 個空白詞後，回傳 `NON_MONOTONIC_WORDS`，原資料另有 12 處相鄰時間倒退、1 筆區間終點超過 300 秒。這是同一舊回應在整段輸入的相容性反例。60 秒以內的新 chunk 有多少會降級、缺失詞級時間是否影響定位，仍需量測。試跑先保留嚴格拒收及段級降級，逐塊記可用率和原因碼，別用放寬 validator 來消掉缺口。

1. **用途與場域。** 擁有者指定單一臺中市議會公開會議、30 分鐘窗口、操作員與核對者。權利聯絡人留存條款來源、影音利用確認、允許儲存期限與是否可傳給 ASR。無法確認時，可用自有長錄音驗證工程準備，正式試跑維持待辦。選會議時同時記屆次、會期、場次、日期、議程項與官方 URL。
2. **播放與成本。** 操作員須留 anonymized HLS timing metadata、每段 capture／到 UI provisional 的延遲、context/reconnect/gap、ASR calls 與帳戶回報用量。建議門檻為 p95 出字 ≤45 秒，90 秒刻意中斷後 gap 清楚可見，重連無重疊段，無 key／無 opt-in／到上限皆零新增呼叫。30 分鐘 × US$0.111 約 US$0.0555，是 30 秒不重疊請求的音訊費估算。若每 5 秒請求一次，最低計費使估算約 US$0.111。兩式均不含試錯、其他基礎設施或實際帳務差異。
3. **對帳與風險。** 首輪只讓程式提出配對，人工確認或保留 `UNRESOLVED`／`SOURCE_NOT_YET_AVAILABLE`。以官方媒體中獨立確認的定位點分段估計時間偏移，跨 discontinuity 或剪接重新建立錨點，資料不足時只顯示近似時間。議程只證明排程，議事錄按實際決議與版本確認，不從摘要反推逐字發言。預先標 20 點涵蓋中斷前後及模糊案例，建議有可靠定位的成功點 ≥18/20 且誤差 ≤5 秒，錯誤確認 0，未核對進正式日報 0，fixture 與 no-key snapshot 驗收通過。收據保留來源版本與前後 hash、人工決定、工具版本及 stale 改版回歸測試。未通過的定位仍可保留未核對書籤。
4. **使用效益。** 議會聯絡人以六個題目、交錯安排官方播放器與 provisional 搜尋，記定位耗時、rewind 次數及是否找對；目標中位耗時較基準降 25%、找對率不降。核對者另針對名稱、數字、否定、議案／決議標註 CER 與重大錯誤，保留分母與分項。單場結果只用於是否投資下一次試跑。排除無人值守常駐、跨來源、即時決策摘要和自動發布。

另以現有 Anaconda Python 執行 `test_live_meeting.py` 與 `test_live_meeting_scenarios.py`，各 29／2 項通過。Node 以 `--test-isolation=none` 跑 `apps/web/tests/live-session{,-view}.test.mjs` 共 69 項通過。另外單跑正式 Python runtime 的無 key／未配置零 provider call 和 Groq 詞級參數 mock 測試，各 1 項通過。Node 合計包括測試用 prototype 的無 key gate、暫定日報拒收，以及正式 view adapter 的 seek 降級。合併跑 53 項 Python 測試時有 8 項 runtime 錯誤，已重現沙箱暫存子目錄拒絕存取；測試橋接到單一測試路徑請求也以 exit 2 拒絕。runtime 全套、瀏覽器實站、真實 provider 及完整 `npm run check` 待後續驗收。

Refs #13
