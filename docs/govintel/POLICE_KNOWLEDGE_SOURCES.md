# 警察工作知識來源探測

本文件在決定是否接進每日同步前，記錄各類知識來源的探測；探測遵循唯讀 GET、每秒最多一次請求、不登入及 robots.txt。因開放資料頁未取得，下方標示「官方頁面未載明」的欄位均尚未查證。

## 警政署警察法規查詢系統探測結果
- 探測日期：2026-12-10
- 請求次數：1（僅對 https://law.npa.gov.tw/robots.txt 發出 1 次 GET 嘗試；DNS 名稱不存在，未取得 HTTP 回應，依規則未再發出其他請求）
- robots.txt：無 robots.txt 可判定（無法連線：DNS 名稱不存在 NXDOMAIN，未取得 HTTP 回應）
- 首頁網址：https://law.npa.gov.tw/
- 函釋查詢網址：官方頁面未載明
- 授權：官方頁面未載明
- 更新頻率：官方頁面未載明
- 實際抓取證據：無法連線：https://law.npa.gov.tw/robots.txt — DNS 名稱不存在（NXDOMAIN），未取得 HTTP 狀態碼與 Content-Type
- 建議下一步：需 owner 決定：law.npa.gov.tw 目前無法解析，需先確認現行警察法規查詢系統網址後重新探測，暫不接入

## 全國法規資料庫（法務部）探測結果
- 探測日期：2026-12-10
- 請求次數：1（取得 HTTP 回應的請求）
- robots.txt：禁止；HTTP 200；`User-agent: *` 的 `Disallow: /` 涵蓋 `/api/` 與首頁，列出的 Allow 例外不含這兩個路徑。
- 開放資料頁網址：https://law.moj.gov.tw/api/（因 robots.txt 禁止，未請求）
- 法規批次下載網址：官方頁面未載明
- 授權：官方頁面未載明（頁面未取得，無法查證）
- 更新頻率：官方頁面未載明（頁面未取得，無法查證）
- 實際抓取證據：https://law.moj.gov.tw/robots.txt — HTTP 200，Content-Type: text/plain。
- 建議下一步：暫不接入，待 owner 確認可合法取得資料與授權，網站僅顯示摘要、120 字以內引文及官方連結。

## 立法院資料開放平臺探測結果
- 探測日期：2026-12-10
- 請求次數：1（僅對 https://data.ly.gov.tw/robots.txt 發出 1 次 GET，取得 HTTP 500 回應後依規則停止，未再發出其他請求）
- robots.txt：無 robots.txt 可判定；HTTP 500；回應為系統維護頁（非 robots.txt 內容），無法確認 robots.txt 是否存在，亦無 Disallow/Allow 行可判定，存取政策未知，故停止後續請求
- 開放資料頁網址：https://data.ly.gov.tw/（未請求：robots.txt 無法取得、存取政策未知，依保守原則停止）
- 警察相關資料集：官方頁面未載明（未取得 robots.txt、依規則停止，未請求首頁、資料集列表或質詢／議案頁面）
- 授權：官方頁面未載明（未取得任何官方頁面，無法查證）
- 更新頻率：官方頁面未載明（未取得任何官方頁面，無法查證）
- 實際抓取證據：https://data.ly.gov.tw/robots.txt — HTTP 500，Content-Type: text/html; charset=utf-8（回應為系統維護頁，非 robots.txt 內容）
- 建議下一步：需 owner 決定：data.ly.gov.tw 的 robots.txt 目前回 HTTP 500，存取政策未知，待站方修復後重新探測；若接入，網站僅顯示摘要、120 字以內引文及官方連結

## 行政院公報資訊網探測結果
- 探測日期：2026-12-10
- 請求次數：1（僅對 https://gazette.nat.gov.tw/robots.txt 發出 1 次 GET，取得 HTTP 404 回應後依規則停止，未再發出其他請求）
- robots.txt：無 robots.txt；HTTP 404，Content-Type: text/html（Tomcat 錯誤頁，非 robots.txt 內容）；無 Disallow/Allow 行可判定，存取政策未以 robots.txt 宣告
- 開放資料頁網址：https://gazette.nat.gov.tw/egFront/openData03.do（未請求），robots.txt 未回 HTTP 200，依探測規則停止後續請求
- 警政署相關內容：官方頁面未載明（依規則停止，未請求開放資料頁或列表頁；本 repo 先前 fetch_s017 曾由每日 zip 的 XML 取得 PubGovName 欄位）
- 授權：官方頁面未載明（未取得任何官方頁面，無法查證）
- 更新頻率：官方頁面未載明（未取得任何官方頁面，無法查證）
- 實際抓取證據：https://gazette.nat.gov.tw/robots.txt — HTTP 404，Content-Type: text/html;charset=utf-8（回應為 Tomcat 404 錯誤頁，非 robots.txt 內容）
- 建議下一步：需 owner 決定：robots.txt 回 HTTP 404 依規則停止；若採 RFC 9309「robots.txt 4xx 視為無限制」解釋可重新探測開放資料頁，網站僅顯示摘要、120 字以內引文及官方連結

## 警政統計（內政部警政署）探測結果
- 探測日期：2026-12-10
- 請求次數：4（GET /robots.txt、/、/ch/index、/ch/app/folder/592 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：robots.txt 不存在（回傳 HTML 錯誤頁，依 RFC 9309 視為無限制）；HTTP 200，Content-Type: text/html; charset=UTF-8，無 Disallow/Allow 行；回應前 200 字元（␍␊=CRLF）：「<!DOCTYPE html>␍␊<html lang="zh-TW">␍␊␍␊<head>␍␊    <meta http-equiv="Content-Type" content="text/html; charset=UTF-8">␍␊    <meta charset="utf-8">␍␊    <meta http-equiv="X-UA-Compatible" content="IE=」
- 統計頁網址：https://www.npa.gov.tw/ch/app/folder/592 （實際取得，標題「警政統計-內政部警政署全球資訊網」）
- 開放資料或下載網址：https://www.npa.gov.tw/ch/app/data/list?module=wg051&id=2177 （統計頁所列 OPEN DATA 連結，未請求）
- 授權：官方頁面未載明（頁尾有「政府網站資料開放宣告」連結 https://www.npa.gov.tw/ch/app/artwebsite/view?module=artwebsite&id=895&serno=1057af14-0d7d-464c-836a-0856d014cc9a，全文未請求）
- 更新頻率：官方頁面未載明（統計頁僅標「更新日期：115年12月10日」，並列警政統計月報、年報電子書與通報項目）
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，回應前 200 字元錄於上列 robots.txt 項）；https://www.npa.gov.tw/ — HTTP 301，text/html（Location: /ch/index）；https://www.npa.gov.tw/ch/index — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/folder/592 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定，統計頁可公開取得且有 OPEN DATA 與資料開放宣告連結，但宣告全文與資料集格式未查證，接進每日同步前需先確認

## 警政署資料開放宣告與 OPEN DATA 清單探測結果
- 探測日期：2026-12-10
- 請求次數：3（GET /robots.txt、/ch/app/artwebsite/view 資料開放宣告頁、/ch/app/data/list OPEN DATA 清單頁各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：/robots.txt 回 HTTP 200 但為 HTML 錯誤頁（title「錯誤訊息頁面」），無 Disallow/Allow/User-agent 行，依 RFC 9309 視為無 robots.txt 即無限制；Content-Type: text/html; charset=UTF-8
- 資料開放宣告網址：https://www.npa.gov.tw/ch/app/artwebsite/view?module=artwebsite&id=895&serno=1057af14-0d7d-464c-836a-0856d014cc9a （實際取得，標題「政府網站資料開放宣告-內政部警政署全球資訊網」，頁面標示更新日期：113-07-17、發布單位：警政署）
- 授權：政府資料開放授權條款-第1版；宣告原文：「採政府資料開放授權條款-第1版發布，以無償、非專屬、得由使用者再授權之方式提供公眾使用」（使用時應註明出處）
- OPEN DATA 清單網址：https://www.npa.gov.tw/ch/app/data/list?module=wg051&id=2177 （實際取得，標題「OPEN DATA-內政部警政署全球資訊網」，列 15 筆資料集、各筆連結至 data.gov.tw 資料集頁，清單本身另提供 XML/JSON 輸出）
- 資料集範例：內政部警政署打詐儀錶板打擊詐欺犯罪執行成效（data.gov.tw/dataset/172159）；112年傷亡道路交通事故資料（data.gov.tw/dataset/167905）；歷年重大交通事故地點資料（data.gov.tw/dataset/6132）；本清單頁未標示各資料集檔案格式與更新日期
- 更新頻率：官方頁面未載明（宣告頁僅標更新日期：113-07-17；OPEN DATA 清單各筆僅示分類與發布單位，未標示更新頻率）
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁）；https://www.npa.gov.tw/ch/app/artwebsite/view?module=artwebsite&id=895&serno=1057af14-0d7d-464c-836a-0856d014cc9a — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/data/list?module=wg051&id=2177 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定：宣告確認採政府資料開放授權條款-第1版（使用時應註明出處），惟資料集實際檔案在 data.gov.tw、其格式與更新頻率需另案探測；若接入，網站僅顯示摘要、120 字以內引文及官方連結

## 打詐儀錶板資料集（政府資料開放平臺）探測結果
- 探測日期：2026-12-10
- 請求次數：1（僅對 https://data.gov.tw/robots.txt 發出 1 次 GET，取得 HTTP 500 回應後依規則停止，未再發出其他請求）
- robots.txt：無 robots.txt 可判定；HTTP 500；回應為 Nuxt 錯誤頁（title「500 - undefined | Nuxt」），非 robots.txt 內容，無 User-agent/Disallow/Allow 行可判定，存取政策未知，故依規則停止後續請求
- 資料集頁網址：https://data.gov.tw/dataset/172159（未請求：robots.txt 回 HTTP 500，存取政策未知，依保守原則停止；頁面標題未取得）
- 檔案格式與下載網址：官方頁面未載明（依規則停止，未請求資料集頁與詮釋資料 API https://data.gov.tw/api/v2/rest/dataset/172159）
- 授權：官方頁面未載明（未取得官方頁面，無法查證）
- 更新頻率：官方頁面未載明（未取得官方頁面，無法查證）
- 實際抓取證據：https://data.gov.tw/robots.txt — HTTP 500，Content-Type: text/html;charset=UTF-8（經 Cloudflare 回傳之 Nuxt 500 錯誤頁，非 robots.txt 內容）
- 建議下一步：需 owner 決定：data.gov.tw 的 robots.txt 目前回 HTTP 500，存取政策未知，待站方修復後重新探測資料集格式、授權與更新頻率；若接入，網站僅顯示摘要、120 字以內引文及官方連結

## 警政署全球資訊網法規專區探測結果
- 探測日期：2026-12-10
- 請求次數：3（GET /robots.txt、/ch/index、/ch/app/folder/622 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：/robots.txt 回 HTTP 200 但為 HTML 錯誤頁（soft-404），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制
- 法規頁網址：https://www.npa.gov.tw/ch/app/folder/622（實際取得，標題「全國警察法規-內政部警政署全球資訊網」；/ch/index 中第一個可見文字含「法規」的連結即指向本網址）
- 函釋或規定列表：本頁僅為法規專區入口，未直接列出函釋或行政規則／規定條目，無條目日期與筆數；內容區提供數個子區連結，含 1 個指向 ou3.npa.gov.tw/law 的查詢系統連結（不同主機，未請求），函釋與規定條目預期位於該系統
- 授權：官方頁面未載明（本頁無授權文字；全站「政府網站資料開放宣告」採政府資料開放授權條款-第1版，見「## 警政署資料開放宣告與 OPEN DATA 清單探測結果」）
- 更新頻率：官方頁面未載明（本專區未標更新頻率；頁尾僅示全站更新日期：115年12月10日）
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁）；https://www.npa.gov.tw/ch/index — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/folder/622 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定：www 站法規專區僅為入口頁，實際函釋／規定在 ou3.npa.gov.tw/law 查詢系統（不同主機，robots 與授權未探測），接入前須另行探測；若接入，網站僅顯示摘要、120 字以內引文及官方連結

## 警政署法規查詢系統（ou3.npa.gov.tw）探測結果
- 探測日期：2026-12-10
- 請求次數：1（僅對 https://ou3.npa.gov.tw/robots.txt 發出 1 次 GET；連線於請求送出後被重設、未取得 HTTP 回應，依規則停止，未再發出其他請求）
- robots.txt：無法取得：HTTPS GET https://ou3.npa.gov.tw/robots.txt 於請求送出後連線被重設（curl exit 56，Recv failure: Connection was reset），未取得 HTTP 狀態碼與 Content-Type；依 RFC 9309，robots.txt 無法取得即停止後續請求
- 查詢系統網址：https://ou3.npa.gov.tw/law/（未請求：robots.txt 無法取得，依探測規則停止後續請求；網址取自「## 警政署全球資訊網法規專區探測結果」記錄的 ou3 連結）
- 函釋或規定列表：官方頁面未載明（robots.txt 無法取得、依規則停止，未請求任何函釋或規定列表頁）
- 授權：官方頁面未載明（ou3 頁面未取得，無法查證；www.npa.gov.tw 主站「政府網站資料開放宣告」採政府資料開放授權條款-第1版，屬主站聲明，見「## 警政署資料開放宣告與 OPEN DATA 清單探測結果」）
- 更新頻率：官方頁面未載明（ou3 頁面未取得，無法查證）
- 實際抓取證據：https://ou3.npa.gov.tw/robots.txt — HTTPS GET 送出後連線被重設（curl exit 56，Recv failure: Connection was reset），未取得 HTTP 狀態碼與 Content-Type；本次探測僅此 1 次請求
- 建議下一步：需 owner 決定：ou3.npa.gov.tw 的 HTTPS 在收到 GET 請求後即重設連線（疑為邊界防火牆／WAF 阻擋非瀏覽器連線），robots、授權與更新頻率皆無法查證，待可連線管道或站方確認後重新探測；若接入，網站僅顯示摘要、120 字以內引文及官方連結

## 警政統計通報（內政部警政署）探測結果
- 探測日期：2026-12-10
- 請求次數：3（GET /robots.txt、/ch/app/folder/592、/ch/app/data/list?module=wg057&id=2218 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：/robots.txt 回 HTTP 200 但為 HTML 錯誤頁（soft-404），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制；HTTP 200，Content-Type: text/html; charset=UTF-8
- 通報列表網址：https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218（實際取得，標題「警政統計通報-內政部警政署全球資訊網」；為 /ch/app/folder/592 頁中第一個可見文字含「警政統計通報」的連結）
- 最新三筆通報：115年第50週（115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多）（115-12-09）、115年第48週（115年前3季查獲外籍嫌疑犯8,705人，涉公共危險及詐欺案合計逾5成）（115-11-25）、115年第46週（115年1月至9月交通違規舉發案件中，違規停車較上年同期減少25萬8,735件）（115-11-11）
- 檔案格式：PDF（各筆連結標題標示「(pdf)」，指向 /ch/app/data/doc 文件頁，未下載檔案）
- 授權：本頁未載明通報專屬授權；頁尾「政府網站資料開放宣告」連結同主站宣告，採政府資料開放授權條款-第1版，見「## 警政署資料開放宣告與 OPEN DATA 清單探測結果」
- 更新頻率：依列表日期推估，約每兩週一筆（115-12-09、115-11-25、115-11-11 各相隔 14 天，對應週次 50→48→46）
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.npa.gov.tw/ch/app/folder/592 — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定：通報列表可公開取得、約每兩週更新、各筆為 PDF 文件頁且主站採政府資料開放授權條款-第1版，惟 PDF 內文擷取方式未驗證，接進每日同步前需先確認；若接入，網站僅顯示摘要、120 字以內引文及官方連結

## 警政統計通報 PDF 文字層探測結果
- 探測日期：2026-12-10
- 請求次數：3（GET /robots.txt、/ch/app/data/list?module=wg057&id=2218、/ch/app/data/doc?module=wg057&detailNo=1579789907709136896&type=s 各 1 次，間隔 ≥1 秒；文件頁直接回傳 PDF，未再發出其他請求）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，回應為 HTML 錯誤頁、無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 通報標題：115年第50週（115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多）（115-12-09）
- 文件頁網址：https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1579789907709136896&type=s
- PDF 網址：https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1579789907709136896&type=s（文件頁回應 Content-Type 為 application/pdf，即 PDF 本體，與文件頁同一網址）
- 文字層：有：pypdf extract_text() 於第 1 頁取得 874 個非空白字元（≥20 判定為有文字層），內容為可讀中文
- 頁數：7
- 擷取樣本：- 1 - 警政統計通報 （115年第 50週） 警政署統計室 115年 12月 9日 115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218 — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/data/doc?module=wg057&detailNo=1579789907709136896&type=s — HTTP 200，application/pdf; charset=UTF-8，Content-Length: 802115
- 建議下一步：接進每日同步：PDF 具文字層、可用 pypdf 自動擷取內文，網站僅顯示通報標題、日期、摘要、120 字以內引文及官方連結
## 行政院公報警政署公告重新探測結果
- 探測日期：2026-12-10
- 請求次數：3（GET /robots.txt、/egFront/openData03.do、最新每日 ZIP 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html;charset=utf-8，回應為 HTML 錯誤頁（HTTP Status 404 – Not Found）、無 User-agent/Disallow/Allow 行，依規則 (b) 視為無 robots.txt 即無限制，繼續後續請求
- 開放資料頁網址：https://gazette.nat.gov.tw/egFront/openData03.do（實際取得，標題「行政院公報資訊網 - 開放資料(Open Data)」；頁面列有 7 個每日 ZIP 連結，檔名為出刊日）
- 最新每日檔：https://gazette.nat.gov.tw/egFront/fileView.do?fileType=zipPath&fileName=2b63dd53c67147498a1fb8567cef75ab&attached&log=openData03&zipfile=115-12-09.zip（民國 115-12-09，即 2026-12-09，為頁面所列最新每日檔）
- 警政署相關內容：當日 XML 共 11 筆，PubGovName 含「警政署」0 筆、Title 含「警察」或「警政」0 筆，此出刊日無警政署相關條目（公報依出刊日收錄各機關文件，警政署公告須逐日檔案檢出）
- 授權：官方頁面未載明（本頁未見授權條款文字；「使用說明」頁未於本次 3 次請求額度內取得，授權待另行查證）
- 更新頻率：官方頁面未載明；（估計）民國115年12月1日至9日列有 7 個每日檔（12-05、12-06 無檔、應為無出刊之週末），檔名即出刊日，推估每出刊日（約每工作日）提供一個 ZIP
- 實際抓取證據：https://gazette.nat.gov.tw/robots.txt — HTTP 404，text/html;charset=utf-8；https://gazette.nat.gov.tw/egFront/openData03.do — HTTP 200，text/html;charset=utf-8；https://gazette.nat.gov.tw/egFront/fileView.do?fileType=zipPath&fileName=2b63dd53c67147498a1fb8567cef75ab&attached&log=openData03&zipfile=115-12-09.zip — HTTP 200，application/zip;charset=UTF-8
- 建議下一步：需 owner 決定：每日 ZIP 內含結構化 XML（MetaId、Title、PubGovName、Date_Published、GazetteHTML 欄位），可按出刊日逐日下載並篩出警政署與內政部條目，惟開放資料頁未載明授權條款、需先確認使用說明之授權；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 行政院公報開放資料授權探測結果
- 探測日期：2026-12-10
- 請求次數：3（GET /robots.txt、/egFront/openData03.do、/egFront/about03.do 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html;charset=utf-8，回應為 HTML 錯誤頁、無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 使用說明頁網址：https://gazette.nat.gov.tw/egFront/about03.do（openData03.do 頁第一個可見文字含「使用說明／授權／規範」的連結為「作業規範」，相對網址解析所得；實際取得，標題「行政院公報資訊網 - 關於公報 - 作業規範」）
- 授權：官方頁面未載明（作業規範頁僅列公報編印作業之 PDF 下載清單，無開放資料授權條款文字；同站另有「使用說明」連結 openData01.do，已逾 3 次請求額度未取得）
- 授權原文：官方頁面未載明
- 實際抓取證據：https://gazette.nat.gov.tw/robots.txt — HTTP 404，text/html;charset=utf-8；https://gazette.nat.gov.tw/egFront/openData03.do — HTTP 200，text/html;charset=utf-8；https://gazette.nat.gov.tw/egFront/about03.do — HTTP 200，text/html;charset=utf-8
- 建議下一步：需 owner 決定：依規則取得的第一匹配頁（作業規範）未載授權條款，開放資料授權仍待查證；建議另批額度探測 https://gazette.nat.gov.tw/egFront/openData01.do（使用說明頁）後再定是否接進每日同步；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 行政院公報開放資料使用說明頁探測結果
- 探測日期：2026-12-10
- 請求次數：2（GET /robots.txt、/egFront/openData01.do 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html;charset=utf-8，回應為 HTML 錯誤頁、無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 使用說明頁網址：https://gazette.nat.gov.tw/egFront/openData01.do（實際取得，標題「行政院公報資訊網 - 開放資料(Open Data)」；為開放資料專區「使用說明」頁）
- 授權：官方頁面未載明（本頁僅說明壓縮檔命名規則、內容與 XML 欄位，無授權條款或使用規範文字；頁尾僅示「國家發展委員會　版權所有」）
- 授權原文：官方頁面未載明
- 更新頻率：頁面載明最新下載提供「最新一個出刊日」之公報壓縮檔、本月資料「一天一個壓縮檔」、歷史資料自民國94年度起按月分包，即每一出刊日提供一個 ZIP（未標明固定更新頻率字樣）
- 實際抓取證據：https://gazette.nat.gov.tw/robots.txt — HTTP 404，text/html;charset=utf-8；https://gazette.nat.gov.tw/egFront/openData01.do — HTTP 200，text/html;charset=utf-8
- 建議下一步：需 owner 決定：使用說明頁未載開放資料授權條款（頁尾僅「國家發展委員會　版權所有」），每日 ZIP 授權仍未確認，接進每日同步前需另循政府資料開放平臺條款或站方確認；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 內政部主管法規查詢系統（glrs.moi.gov.tw）探測結果
- 探測日期：2026-12-10
- 請求次數：3（GET /robots.txt、/、/LawCategoryMain.aspx?type=M 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html（Big5 之 IIS 錯誤頁，title「404 - 找不到檔案或目錄」），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 查詢系統網址：https://glrs.moi.gov.tw/（實際取得，標題「內政部主管法規共用系統-最新訊息」；首頁另列「法規檢索」連結 LawQuery.aspx，未請求）
- 函釋或規定列表：https://glrs.moi.gov.tw/LawCategoryMain.aspx?type=M（首頁第一個可見文字含「法規」的連結「法規體系」，實際取得，標題「內政部主管法規共用系統-法規體系」）列 25 個業務分類，各連結 LawCategoryContentList.aspx?CategoryID=NN 條目清單；含警政（CategoryID=10）與警察教育（CategoryID=11）分類；分類頁未顯示各類條目數與日期，函釋與規定條目在次層清單頁（未請求）
- 授權：官方頁面未載明（首頁與法規體系頁均未見授權條款或資料開放宣告文字）
- 更新頻率：官方頁面未載明（頁尾僅示系統版本 115.09.10、系統更新日期 115.11.13，未標資料更新頻率）
- 實際抓取證據：https://glrs.moi.gov.tw/robots.txt — HTTP 404，text/html（IIS Big5 錯誤頁，無 robots 指令行）；https://glrs.moi.gov.tw/ — HTTP 200，text/html; charset=utf-8；https://glrs.moi.gov.tw/LawCategoryMain.aspx?type=M — HTTP 200，text/html; charset=utf-8
- 建議下一步：需 owner 決定：法規體系頁可公開取得且設警政、警察教育分類，法規條目在 LawCategoryContentList.aspx 次層頁，惟授權與更新頻率未載明，接進每日同步前需先確認授權並探測條目清單頁；若接入，網站僅顯示摘要、120 字以內引文及官方連結

## 內政部主管法規警政分類清單（glrs.moi.gov.tw）探測結果
- 探測日期：2026-12-10
- 請求次數：2（GET /robots.txt、/LawCategoryContentList.aspx?CategoryID=10 各 1 次，間隔 ≥1 秒；未翻頁、未開啟法規內容頁）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html（Big5 之 IIS 錯誤頁，title「404 - 找不到檔案或目錄」），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 分類清單網址：https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10（實際取得，標題「內政部主管法規共用系統-法規體系-警政」）
- 條目數：10（本頁第 1 頁列 10 筆；頁面載明「共 249 筆，頁次：1/25」，每頁顯示筆數 10（可選 20/30/40），設「下一頁」page=2、「最末頁」page=25 分頁連結，未追蹤翻頁）
- 前三筆條目：1. 詐欺犯罪危害防制條例（115.01.21，法律）；2. 社會秩序維護法（114.06.11，法律）；3. 警察人員人事條例（114.04.25，法律）
- 條目連結格式：相對路徑 LawContent.aspx?id={GL|FL}NNNNNN（如 LawContent.aspx?id=GL001650）；各條目另附「英」字連結 EngLawList.aspx?id=同 id；另有列印版 LawCategoryContentList.aspx?media=print&CategoryID=10（未請求）
- 授權：官方頁面未載明（本頁未見授權條款或資料開放宣告文字；頁尾僅示電話總機 1996、系統版本、系統更新日期）
- 更新頻率：官方頁面未載明（頁尾僅示系統版本 115.09.10、系統更新日期 115.11.13，未標資料更新頻率；各條目日期欄為法規發布或修正日期）
- 實際抓取證據：https://glrs.moi.gov.tw/robots.txt — HTTP 404，text/html（IIS Big5 錯誤頁，無 robots 指令行）；https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10 — HTTP 200，text/html; charset=utf-8
- 建議下一步：需 owner 決定：警政分類共 249 筆、25 頁，清單頁可匿名 GET 取得且條目連結規律（LawContent.aspx?id=），惟授權與更新頻率仍未載明，接進每日同步前需先確認授權並評估逐頁抓取（page=1..25）；若接入，網站僅顯示標題、日期、法規類別及官方連結

## 內政部全球資訊網資料開放宣告探測結果
- 探測日期：2026-12-10
- 請求次數：1（僅對 https://www.moi.gov.tw/robots.txt 發出 1 次 GET，取得 HTTP 503 回應後依規則停止，未再發出其他請求）
- robots.txt：無法取得：HTTP 503，Content-Type: text/html（回應為 Incapsula WAF 錯誤頁，含 /_Incapsula_Resource 腳本與 incident_id，非 robots.txt 內容），無 User-agent/Disallow/Allow 行可判定，存取政策未知，依 5xx 規則停止後續請求
- 宣告頁網址：官方頁面未載明（robots.txt 回 HTTP 503，依規則停止，未請求首頁與資料開放宣告頁）
- 授權：官方頁面未載明（宣告頁未取得，無法查證）
- 授權原文：官方頁面未載明
- 適用範圍：官方頁面未載明（宣告頁未取得，無法確認涵蓋範圍，亦無法查證是否提及 glrs.moi.gov.tw 或主管法規）
- 實際抓取證據：https://www.moi.gov.tw/robots.txt — HTTP 503，Content-Type: text/html（Incapsula WAF 錯誤頁）；本次探測僅此 1 次請求
- 建議下一步：需 owner 決定：www.moi.gov.tw 的 robots.txt 目前回 HTTP 503（Incapsula WAF），存取政策未知，待站方修復或可連線管道後重新探測資料開放宣告，glrs 警政清單授權仍未確認；若授權確認接入，網站僅顯示標題、日期、法規類別及官方連結

## 警政署新聞稿探測結果
- 探測日期：2026-12-10
- 請求次數：3（GET https://www.npa.gov.tw/robots.txt、https://www.npa.gov.tw/ch/index、https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139 各 1 次，間隔 ≥1 秒，本次探測共 3 次連線）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，回應為 HTML 錯誤頁、無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 新聞稿列表網址：https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139（頁面標題「各警察機關新聞發布-內政部警政署全球資訊網」；/ch/index 無可見文字含「新聞稿」的連結，依規則改用第一個含「新聞」的連結「各警察機關新聞發布」）
- 最新三筆新聞稿：1. 斷絕海外求職陷阱！刑事局跨國合作瓦解人口販運集團（115-12-09）；2. 刑事局科技大樓換裝，化身北市東區「識詐新地標」（115-12-04）；3. 淘寶批假貨藏身傳統市場！刑事局破獲「愛馬仕」（115-12-01）
- 條目連結格式：相對路徑 /ch/app/news/view?module=news&id=2139&serno={UUID}（條目標題在 <a> 的 title 屬性，條目旁示「更新日期：YYYY-MM-DD」；未追蹤翻頁、未開啟條目頁）
- 授權：官方頁面未載明（本頁無授權條款文字，頁尾僅有「政府網站資料開放宣告」連結；主站宣告採政府資料開放授權條款-第1版，見「## 警政署資料開放宣告與 OPEN DATA 清單探測結果」）
- 更新頻率：官方頁面未載明；（估計）依列表更新日期推估約每週 2–4 筆（115-12-09、12-04、12-01 兩筆、11-24 三筆、11-19、11-18、11-16 兩筆等 15 筆分佈於 115-11-11 至 12-09），內容多為刑事局新聞發布
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.npa.gov.tw/ch/index — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：接進每日同步：列表可匿名 GET 取得、條目為規律網址之 HTML 頁、約每週更新，且主站宣告採政府資料開放授權條款-第1版；接入時網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 警政署新聞稿列表分頁探測結果
- 探測日期：2026-12-11
- 請求次數：2（GET https://www.npa.gov.tw/robots.txt、https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139 各 1 次，間隔 ≥1 秒；分頁非純 GET 連結，未發第 3 次請求）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，回應為 HTML 錯誤頁、無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 第 1 頁網址：https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139（實際取得，頁面標題「各警察機關新聞發布-內政部警政署全球資訊網」，分頁區顯示「頁數 1/72 共有1077筆」）
- 分頁網址格式：非 GET 分頁：「第一頁/上一頁/下一頁/最末頁」錨點均為 href="javascript:void(0);"，點擊由 JS 設定 #filterForm 內 select[name='page']（值 0–71）後 form.submit()；表單 method="post"、action="/ch/app/news/query?module=news&id=2139"；另有 select[name='pageSize']（15/25/50/100）與跳頁下拉
- 總頁數與總筆數：共 1077 筆，頁數 1/72（頁面原文「頁數 1/72 共有1077筆」；預設每頁 15 筆）
- 第 2 頁前三筆：未請求（第 2 頁連結為 javascript:void(0) 觸發的 #filterForm POST 提交，非純 GET 連結，依探測規則不發第 3 次請求）
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定：回補須走 #filterForm POST 分頁（72 頁 × 每頁 15 筆，每秒 1 次請求至少約 72 秒；pageSize=100 可減至約 11 頁），現行 adapter 僅 GET 第 1 頁，需先支援 POST 翻頁再評估接入

## 打詐儀錶板資料集重新探測結果
- 探測日期：2026-12-11
- 請求次數：2（GET https://data.gov.tw/robots.txt、GET https://data.gov.tw/api/v2/rest/dataset/172159 各 1 次，間隔 ≥1 秒；API 已回傳完整詮釋資料，依規則未再請求資料集頁）
- robots.txt：允許；HTTP 200，Content-Type: text/plain; charset=utf-8；內容僅 User-agent: * 與 Allow: /，未禁止 /api/ 或 /dataset/ 路徑
- 資料集頁網址：https://data.gov.tw/dataset/172159（資料集標題「內政部警政署打詐儀錶板打擊詐欺犯罪執行成效」，取自 API JSON title 欄位；資料集頁面本身未請求）
- 檔案格式與下載網址：CSV（UTF-8）共 1 筆 distribution：https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/7F7EEF1C-0946-4A09-87E5-EC34C14C3A80/resource/A5BEF027-71D5-4967-BC5E-2B3320A81C13/download（依探測規則未下載檔案）
- 授權：政府資料開放授權條款-第1版（API license 欄位值 "1"；依政府資料開放平臺資料集詮釋資料標準，代碼 1 即政府資料開放授權條款第 1 版）
- 更新頻率：每月（API updateFrequency：regularupdate=1、Frequency=1、unittime=「月」；modifiedDate 2026-11-23 15:08:16）
- 實際抓取證據：https://data.gov.tw/robots.txt — HTTP 200，text/plain; charset=utf-8；https://data.gov.tw/api/v2/rest/dataset/172159 — HTTP 200，application/json
- 建議下一步：需 owner 決定：robots.txt 已恢復且允許全站，詮釋資料 API 可匿名 GET 取得、資料集每月更新、授權為政府資料開放授權條款-第1版；惟 CSV 下載檔位於 opdadm.moi.gov.tw（不同主機，其 robots.txt 未探測），接進每日同步前需先探測該主機；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 打詐儀錶板 CSV 下載主機探測結果
- 探測日期：2026-12-11
- 請求次數：2（GET https://opdadm.moi.gov.tw/robots.txt、GET https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/7F7EEF1C-0946-4A09-87E5-EC34C14C3A80/resource/A5BEF027-71D5-4967-BC5E-2B3320A81C13/download 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html，回應為「內政資料開放管理系統」SPA 的 index.html（soft-404），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- CSV 網址：https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/7F7EEF1C-0946-4A09-87E5-EC34C14C3A80/resource/A5BEF027-71D5-4967-BC5E-2B3320A81C13/download
- 欄位：年度,月,查緝不法犯罪集團團數,查緝不法犯罪集團人數,查扣不法所得金額,攔阻金額
- 資料筆數與期間：26 筆；期間為民國 113 年 9 月至 115 年 10 月（依年度、月兩欄，年度為民國年）
- 實際抓取證據：https://opdadm.moi.gov.tw/robots.txt — HTTP 200，text/html（SPA index.html，無 robots 指令行）；https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/7F7EEF1C-0946-4A09-87E5-EC34C14C3A80/resource/A5BEF027-71D5-4967-BC5E-2B3320A81C13/download — HTTP 200，text/csv;charset=UTF-8
- 建議下一步：接進每日同步：robots.txt 未設限制、CSV 可匿名 GET 取得且為單一 UTF-8 CSV、data.gov.tw 詮釋資料載明每月更新與政府資料開放授權條款-第1版；接入時網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 內政部全球資訊網資料開放宣告重新探測結果
- 探測日期：2026-12-12
- 請求次數：3（GET https://www.moi.gov.tw/robots.txt、https://www.moi.gov.tw/、https://www.moi.gov.tw/cp.aspx?n=10954 各 1 次，間隔 ≥1 秒，本次探測共 3 次連線）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html; charset=utf-8（回應為「內政部全球資訊網」之 HTML 錯誤頁，無 User-agent/Disallow/Allow 行），依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 宣告頁網址：https://www.moi.gov.tw/cp.aspx?n=10954（首頁下方連結「政府網站資料開放宣告」，頁面標題「內政部全球資訊網-中文網-政府網站資料開放宣告」，頁面更新日期 113-07-16）
- 授權：政府資料開放授權條款-第1版（宣告頁未明載條款名稱，惟「一、授權方式及範圍」起之條文結構與用語和該條款第 1 版一致：無償、非專屬、得再授權、授權不撤回、不限時間及地域重製改作編輯公開傳輸或以其他方式利用，使用時應註明出處）
- 授權原文：「內政部全球資訊網站上刊載之所有資料與素材，其得受著作權保護之範圍，以無償、非專屬，得再授權之方式提供公眾使用」（使用時應註明出處）
- 適用範圍：宣告明定適用「內政部全球資訊網站上刊載之所有資料與素材」，僅及於著作權保護範圍，不及專利、商標及機關標誌，經機關特別聲明須同意之影音圖像等除外；未提及 glrs.moi.gov.tw 或主管法規，glrs 警政清單是否涵蓋未載明
- 實際抓取證據：https://www.moi.gov.tw/robots.txt — HTTP 404，text/html; charset=utf-8（HTML 錯誤頁，無 robots 指令行）；https://www.moi.gov.tw/ — HTTP 200，text/html; charset=utf-8；https://www.moi.gov.tw/cp.aspx?n=10954 — HTTP 200，text/html; charset=utf-8
- 建議下一步：需 owner 決定：Incapsula WAF 阻擋已恢復，宣告確認主站資料採開放授權（無償、非專屬、得再授權，應註明出處），惟適用範圍僅稱「內政部全球資訊網站」，glrs.moi.gov.tw 為不同主機、宣告未明確涵蓋，glrs 警政 249 筆法規清單接進每日同步前仍需 owner 判定該宣告是否及於 glrs 或另向內政部確認；若接入，網站僅顯示標題、日期、法規類別及官方連結

## 監察院糾正案探測結果
- 探測日期：2026-12-12
- 請求次數：2（GET https://www.cy.gov.tw/robots.txt、GET https://www.cy.gov.tw/ 各 1 次，間隔 ≥1 秒；首頁回 Cloudflare 挑戰頁、無「糾正」連結可追蹤，依規則未發第 3 次請求）
- robots.txt：無 robots.txt：HTTP 403，Content-Type: text/html; charset=UTF-8，回應為 Cloudflare 挑戰頁（title「Just a moment...」、challenges.cloudflare.com 腳本），非 robots.txt 內容，無 User-agent/Disallow/Allow 行，依 RFC 9309 之 4xx 規則視為無 robots.txt，繼續後續請求
- 糾正案列表網址：官方頁面未載明（https://www.cy.gov.tw/ 回 HTTP 403 Cloudflare 挑戰頁，頁面無實際內容連結，找不到可見文字含「糾正」的第一個連結）
- 警察相關條目：官方頁面未載明（糾正案列表頁未取得，無條目可檢視標題是否含「警」）
- 授權：官方頁面未載明（本次取得之頁面僅為 Cloudflare 挑戰頁，無授權條款或資料開放宣告文字）
- 更新頻率：官方頁面未載明（列表頁未取得，無條目日期可估計）
- 實際抓取證據：https://www.cy.gov.tw/robots.txt — HTTP 403，text/html; charset=UTF-8（Cloudflare 挑戰頁，非 robots.txt 內容）；https://www.cy.gov.tw/ — HTTP 403，text/html; charset=UTF-8（Cloudflare 挑戰頁）
- 建議下一步：需 owner 決定：本次請求的 robots.txt 與首頁均回 HTTP 403 Cloudflare 挑戰頁（僅代表本次探測的兩個 URL），糾正案列表網址、條目與授權皆無法查證，需站方放行或其他可連線管道後重新探測；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 165全民防騙網探測結果
- 探測日期：2026-12-12
- 請求次數：2（GET https://165.npa.gov.tw/robots.txt、GET https://165.npa.gov.tw/ 各 1 次，間隔 ≥1 秒；首頁為 Angular 單頁應用、HTML 內無公告連結可追蹤，依規則未發第 3 次請求）
- robots.txt：允許：HTTP 200，Content-Type: text/plain，User-agent: * 之 Disallow 為空白（另列 Googlebot、googlebot-image、googlebot-mobile 亦皆空白 Disallow，附 Sitemap: https://165.npa.gov.tw/sitemap.xml），未 Disallow /，繼續後續請求
- 公告列表網址：官方頁面未載明（https://165.npa.gov.tw/ 回 HTTP 200，惟回應為 Angular 單頁應用殼頁：<app-root> 僅含 loading 佔位圖，內容由 runtime/polyfills/main.*.js 動態渲染，整份 HTML 唯一連結為「跳到主要內容」錨點 #AC，無可見文字含「詐騙」「手法」或「新聞」「公告」之連結）
- 條目範例：官方頁面未載明（公告列表頁未取得，無條目可記錄標題與日期）
- 授權：官方頁面未載明（本次取得之首頁僅為 SPA 殼頁，無授權條款或資料開放宣告文字）
- 更新頻率：官方頁面未載明（列表頁未取得，無條目日期可估計）
- 實際抓取證據：https://165.npa.gov.tw/robots.txt — HTTP 200，text/plain（robots.txt 內容，User-agent: * Disallow 空白）；https://165.npa.gov.tw/ — HTTP 200，text/html（Angular SPA 殼頁，2574 bytes，無公告連結）
- 建議下一步：需 owner 決定：robots.txt 允許全部抓取，惟首頁為 Angular SPA、HTML 無公告連結，本次唯讀 GET 不執行 JavaScript 故無法取得列表，亦不呼叫未記載之 API，需 owner 決定是否改用瀏覽器渲染、官方 sitemap 或其他可查證管道後重新探測；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 165全民防騙網 sitemap 探測結果
- 探測日期：2026-12-12
- 請求次數：2（GET https://165.npa.gov.tw/robots.txt、GET https://165.npa.gov.tw/sitemap.xml 各 1 次，間隔 ≥1 秒；sitemap 為 <urlset> 非 <sitemapindex>，依規則未發第 3 次請求）
- robots.txt：允許：HTTP 200，Content-Type: text/plain，User-agent: *（另 Googlebot、googlebot-image、googlebot-mobile）Disallow 皆空白，未禁止 /sitemap.xml，附 Sitemap: https://165.npa.gov.tw/sitemap.xml
- sitemap 網址：https://165.npa.gov.tw/sitemap.xml — HTTP 200，Content-Type: application/xml，根元素為 <urlset>（xmlns 為 sitemaps.org 0.9），非 <sitemapindex>
- 網址總數：17 個 <loc> 條目
- 公告相關網址：https://165.npa.gov.tw/#/articles/1；https://165.npa.gov.tw/#/article/1/1564；https://165.npa.gov.tw/#/report/statement/04（各條目均無 <lastmod>；另有 #/articles/subclass/1、3、4、5 及 #/articles/A、C、6 等文章分類路由）
- 授權：官方頁面未載明（sitemap.xml 僅含 <loc>，無授權條款或資料開放宣告文字）
- 更新頻率：官方頁面未載明（17 個 <url> 均無 <lastmod> 或 <changefreq>，無法據以估計）
- 實際抓取證據：https://165.npa.gov.tw/robots.txt — HTTP 200，text/plain（Disallow 全空白並宣告 Sitemap）；https://165.npa.gov.tw/sitemap.xml — HTTP 200，application/xml（<urlset>，17 個 <loc>，1213 bytes）
- 建議下一步：需 owner 決定：sitemap 確有列出 #/articles、#/article/1/1564、#/report/statement 等公告與防詐文章路由，惟皆為 hash fragment URL（伺服器端視為同一路徑）、頁面仍為 SPA 渲染需執行 JavaScript 方能取得內容，且無 lastmod 可判更新；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 警政署新聞稿 GET 分頁與 RSS 探測結果
- 探測日期：2026-12-12
- 請求次數：3（GET https://www.npa.gov.tw/robots.txt、GET https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139、GET https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139&page=1&pageSize=15 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，回應為 HTML 錯誤頁（標題「錯誤訊息頁面」）、無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 第 1 頁前三筆：1. 選舉結束，車輛掃街謝票活動 北市警籲請民眾配合員警指揮疏導，注意人車安全（115-12-11）；2. 115年天母SOGO週年慶登場 士林警加強管制維護交通秩序（115-12-11）；3. 凱道集會活動周邊車多回應說明（115-12-11）；分頁顯示「頁數 1/76 共有1137筆」
- 帶參數網址：https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139&page=1&pageSize=15
- 帶參數前三筆：1. 七旬婦血氧驟降路倒街頭 中正二警機警通報即時送醫（115-12-11）；2. 開創自我迎接挑戰　北市警交大亞特盃推廣交安（115-12-11）；3. 溯源查緝詐欺車手 槓上開花逮機車騎士涉毒駕（115-12-11）；分頁顯示「頁數 2/76 共有1137筆」
- GET 分頁結果：有效：帶 page=1&pageSize=15 的 GET 請求回傳與第 1 頁不同之 15 筆條目，分頁文字由「頁數 1/76」變為「頁數 2/76」，顯示伺服器接受 page 查詢參數（以 0 起計頁，與 #filterForm 的 page 下拉值一致）
- RSS：無：列表頁 HTML 無 application/rss+xml，亦無任何 href 含 rss（不分大小寫）
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139 — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139&page=1&pageSize=15 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定：GET 分頁確認有效（page 以 0 起計、pageSize 接受 15），回補 76 頁約 1137 筆歷史新聞稿可全程唯讀 GET、不須提交 #filterForm POST；惟全量回補需約 76 次連線（每秒 1 次約 76 秒，改用 pageSize=100 約 12 次），是否回補及回補範圍需 owner 決定；若接入，網站僅顯示標題、日期及官方連結，不儲存新聞稿內文

## 刑事警察局新聞探測結果
- 探測日期：2026-12-12
- 請求次數：1（GET https://cib.npa.gov.tw/robots.txt；主機名稱無法解析、無法連線，依 RFC 9309 對無法取得 robots.txt 之主機視同全站禁止抓取，未再發第 2、3 次請求）
- robots.txt：無法取得：主機名稱解析失敗，TCP/TLS 連線無從建立，curl 回「Could not resolve host: cib.npa.gov.tw」（exit 6，DNS 解析錯誤類），無 HTTP 狀態碼與 Content-Type
- 新聞列表網址：官方頁面未載明（主機 cib.npa.gov.tw 無法連線，首頁無法取得，無從找可見文字含「新聞」之連結）
- 條目範例：官方頁面未載明（主機無法連線，列表頁未取得，無條目可記錄標題與日期）
- 授權：官方頁面未載明（本次未取回任何頁面，無授權條款或資料開放宣告文字可記錄）
- 更新頻率：官方頁面未載明（列表頁未取得，無條目日期可估計）
- 實際抓取證據：https://cib.npa.gov.tw/robots.txt — 無法連線（DNS 解析失敗：curl exit 6「Could not resolve host」，無 HTTP 狀態碼與 Content-Type）
- 建議下一步：需 owner 決定：指定網址 cib.npa.gov.tw 之主機名稱無法解析、判定無法連線，本次依規則停止探測；刑事警察局官網實際對外主機名需 owner 另行確認或改以其他已盤點網址重探；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 刑事警察局官網新聞探測結果
- 探測日期：2026-12-12
- 請求次數：1（GET https://www.cib.gov.tw/robots.txt；主機名稱無法解析、無法連線，依規則停止，未再發第 2、3 次請求）
- robots.txt：無法取得：主機名稱解析失敗，TCP/TLS 連線無從建立，curl 回「Could not resolve host: www.cib.gov.tw」（exit 6），無 HTTP 狀態碼與 Content-Type
- 新聞列表網址：官方頁面未載明（主機 www.cib.gov.tw 無法連線，首頁無法取得，無從找可見文字含「新聞」之連結）
- 條目範例：官方頁面未載明（主機無法連線，列表頁未取得，無條目可記錄標題與日期）
- 授權：官方頁面未載明（本次未取回任何頁面，無授權條款或資料開放宣告文字可記錄）
- 更新頻率：官方頁面未載明（列表頁未取得，無條目日期可估計）
- 實際抓取證據：https://www.cib.gov.tw/robots.txt — 無法連線（curl exit 6「Could not resolve host: www.cib.gov.tw」，無 HTTP 狀態碼與 Content-Type）
- 建議下一步：需 owner 決定：指定網址 www.cib.gov.tw 之主機名稱無法解析、判定無法連線，本次依規則僅以 1 次匿名唯讀 HTTP GET 探測後停止；官網對外主機名稱需 owner 確認後另行指定網址重探；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結
## 公共政策網路參與平臺法規預告探測結果
- 探測日期：2026-12-13
- 請求次數：1（GET https://join.gov.tw/robots.txt）
- robots.txt：禁止：HTTP 200，Content-Type: text/plain; charset=UTF-8（User-agent: * 群組含 Disallow: /，依探測規則視為禁止，停止後續請求）
- 法規預告列表網址：https://join.gov.tw/policies/（因 robots.txt 之 User-agent: * 群組含 Disallow: /，依探測規則停止，未實際請求此頁）
- 警政相關條目：官方頁面未載明（依 robots.txt 規則停止，未請求列表頁，故未見條目）
- 授權：官方頁面未載明
- 更新頻率：官方頁面未載明
- 實際抓取證據：https://join.gov.tw/robots.txt — HTTP 200，Content-Type: text/plain; charset=UTF-8
- 建議下一步：暫不接入：join.gov.tw 之 robots.txt 於 User-agent: * 群組含 Disallow: /，雖另列 Allow: /policies 等路徑，依本任務規則仍視為禁止，故停止且未抓取列表；若 owner 認為應以 Allow 例外解讀並核准，再評估接入，接入時僅顯示標題、日期、摘要、引言 ≤120 字與官方連結

## 警政統計通報列表 GET 分頁探測結果
- 探測日期：2026-12-13
- 請求次數：3（GET https://www.npa.gov.tw/robots.txt、GET https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218、GET https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218&page=1&pageSize=15 各 1 次，間隔 ≥2 秒）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，回應為 HTML 錯誤頁（標題「錯誤訊息頁面」）、無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 第 1 頁前三筆：1. 115年第50週(115年1月至10月65歲以上失蹤人口以「失智症走失」占4成最多)（115-12-09）；2. 115年第48週(115年前3季查獲外籍嫌疑犯8,705人，涉公共危險及詐欺案合計逾5成)（115-11-25）；3. 115年第46週(115年1月至9月交通違規舉發案件中，違規停車較上年同期減少25萬8,735件)（115-11-11）；分頁顯示「頁數 1/4 共有51筆」
- 帶參數網址：https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218&page=1&pageSize=15
- 帶參數前三筆：1. 115年第20週(民眾對住家附近、居住縣市整體治安滿意度連續5年均維持9成及8成以上)（115-05-13）；2. 115年第18週(114年12-17歲及18-23歲嫌疑犯涉案類型均以詐欺案最多，分別占2成6及4成1)（115-04-29）；3. 115年第16週(114年酒駕肇事死亡人數計143人，較110年減少168人減幅逾5成4)（115-04-15）；分頁顯示「頁數 2/4 共有51筆」
- GET 分頁結果：有效：帶 page=1&pageSize=15 的 GET 請求回傳與第 1 頁不同之 15 筆條目，分頁文字由「頁數 1/4」變為「頁數 2/4」，顯示伺服器接受 page 查詢參數（以 0 起計頁）
- 總頁數與總筆數：4 頁、51 筆（列表分頁顯示「頁數 1/4 共有51筆」）
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218 — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/data/list?module=wg057&id=2218&page=1&pageSize=15 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定：GET 分頁確認有效（page 以 0 起計、pageSize 接受 15），全量回補共 4 頁 51 筆，扣除每日已抓的第 1 頁，尚需 3 次唯讀 GET 即可補齊歷史通報；是否回補需 owner 決定；若接入，僅顯示標題、日期、120 字以內摘錄及官方連結，永不儲存 PDF 內文

## 警政署法規專區子區探測結果
- 探測日期：2026-12-14
- 請求次數：3（GET https://www.npa.gov.tw/robots.txt、https://www.npa.gov.tw/ch/app/folder/622、https://www.npa.gov.tw/ch/app/data/list?module=wg076&id=2305 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，回應為 HTML 錯誤頁（標題「錯誤訊息頁面」）、無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 法規專區網址：https://www.npa.gov.tw/ch/app/folder/622（實際取得，頁面標題「全國警察法規-內政部警政署全球資訊網」）
- 子區網址：https://www.npa.gov.tw/ch/app/data/list?module=wg076&id=2305（主內容區 page_menu 第一個 www.npa.gov.tw 連結「草案預告」；同區另有「法規命令發布」id=2306 與 ou3.npa.gov.tw/law 查詢連結；實際取得，頁面標題「草案預告-內政部警政署全球資訊網」）
- 子區前三筆：1. 預告「警察人員陞遷辦法」部分條文及第5條附件1、附件3、附件4、第6條附件7、附件8修正草案（115-09-03）；2. 預告「警察人員獎懲標準」第9條修正草案（115-07-17）；3. 預告訂定「少年事件使用約束工具辦法」草案（115-07-15）
- 條目類型：法規命令與行政規則之草案預告（辦法、標準等之訂定或修正草案，發布單位均為警政署法制室）；列表標示「草案預告列表」，分頁顯示「頁數 1/4 共有47筆」，條目連結為 /ch/app/data/view?module=wg076&id=2305&serno={UUID}
- 授權：官方頁面未載明（本頁無授權條款文字，頁尾有「政府網站資料開放宣告」連結；主站宣告採政府資料開放授權條款-第1版，見「## 警政署資料開放宣告與 OPEN DATA 清單探測結果」）
- 更新頻率：官方頁面未載明；（估計）依列表日期，47 筆分佈於 113-09-05 至 115-09-03，約每月 1–2 筆但不定期，最新一筆距今逾 3 個月
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.npa.gov.tw/ch/app/folder/622 — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/data/list?module=wg076&id=2305 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定：草案預告子區可匿名 GET 取得、47 筆分 4 頁、條目為法規命令／行政規則草案且主站採政府資料開放授權條款-第1版，惟草案非現行法規，「法規命令發布」（id=2306）與 ou3 查詢系統仍未探測，接進每日同步前需先探測現行法規來源；若接入，網站僅顯示標題、日期、分類及官方連結

## 警政署法規命令發布探測結果
- 探測日期：2026-12-15
- 請求次數：3（GET https://www.npa.gov.tw/robots.txt、GET https://www.npa.gov.tw/ch/app/data/list?module=wg076&id=2306、GET https://www.npa.gov.tw/ch/app/data/view?module=wg076&id=2306&serno=fad4f09d-a5b9-48f5-b0d7-8a649747fddf 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，回應為 HTML 錯誤頁（標題「錯誤訊息頁面」）、無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 列表網址：https://www.npa.gov.tw/ch/app/data/list?module=wg076&id=2306（實際取得，頁面標題「法規命令發布-內政部警政署全球資訊網」，列表標示「法規命令發布列表」，條目連結為 /ch/app/data/view?module=wg076&id=2306&serno={UUID}）
- 最新三筆：1. 修正「警察人員陞遷辦法」部分條文及第5條附件1、附件3、附件4、第6條附件7、附件8（115-12-11）；2. 訂定「交通事故血液檢體採樣及酒精濃度測試檢定辦法」（115-12-09）；3. 修正「擬參選人候選人被罷免人或罷免案提議人之領銜人申請鑑識深度偽造聲音影像辦法」第7條、第9條（115-11-26）
- 總筆數：頁數 1/7 共有98筆
- 條目內容：條目頁顯示更新日期、發布單位（警政署法制室）、標題及修正目的／修正意旨說明文字（總說明），附「相關附件：修正總說明及對照表」下載連結（/ch/app/data/doc?module=wg076&detailNo=…&type=s，未下載）與「相關連結：行政院公報刊登網頁」外部連結；無發文字號欄位、頁面本身不含法規條文全文
- 授權：官方頁面未載明（本頁無授權條款文字，頁尾有「政府網站資料開放宣告」連結；主站宣告採政府資料開放授權條款-第1版，見「## 警政署資料開放宣告與 OPEN DATA 清單探測結果」）
- 更新頻率：官方頁面未載明；（估計）依列表日期，首頁 15 筆分佈於 113-12-25 至 115-12-11，約每月 1–2 筆但不定期，近一個月內已有 3 筆
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.npa.gov.tw/ch/app/data/list?module=wg076&id=2306 — HTTP 200，text/html; charset=UTF-8；https://www.npa.gov.tw/ch/app/data/view?module=wg076&id=2306&serno=fad4f09d-a5b9-48f5-b0d7-8a649747fddf — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定：法規命令發布列表可匿名 GET 取得、98 筆分 7 頁、條目為現行法規命令之訂定／修正／廢止發布（發布單位警政署法制室），惟法規全文需另經附件下載或全國法規資料庫取得，是否接進每日同步需 owner 決定；若接入，網站僅顯示標題、日期、分類及官方連結，無全文

## 刑事警察局（www.cib.npa.gov.tw）新聞探測結果
- 探測日期：2026-12-16
- 請求次數：3（GET https://www.cib.npa.gov.tw/robots.txt、GET https://www.cib.npa.gov.tw/ch/index、GET https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1886 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，回應為 HTML 錯誤頁（標題「錯誤訊息頁面」），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 新聞列表網址：https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1886（/ch/index 中第一個可見文字含「新聞」的連結「即時新聞澄清」；實際取得，頁面標題「即時新聞澄清-內政部警政署刑事警察局全球資訊網」，分頁顯示「頁數 1/3 共有38筆」；同站另有破案快訊 id=1885、公告事項 id=1887、重要訊息 id=18866 等列表，未請求）
- 條目範例：1. 警政署澄清：媒宣預算非形象宣傳 主要投入識詐、反毒宣導 有其必要性且攸關民生安全（發布日期 115-09-03）；2. 防毒駕 警署再出重手 修法強化事前嚇阻機制！ 溯源緝毒 路檢強查 修法嚴罰 鐵拳連發 打擊毒駕！（發布日期 115-05-24，更新日期 115-05-25）；3. 警政署啟動專案聯合稽查401處 強化查緝與場域安全管理 特殊影像設備規範將配合相關機關研議（發布日期 115-05-18）
- 授權：官方頁面未載明（取得之列表頁無授權條款文字，頁尾有「政府網站資料開放宣告」連結 /ch/app/artwebsite/view?module=artwebsite&id=1448&serno=4a4f6936-a1ab-45d2-afe5-c5018f726b10，宣告全文未請求）
- 更新頻率：官方頁面未載明；（估計）列表最新一筆發布日期為 115-09-03、距今逾 3 個月，38 筆分 3 頁屬不定期澄清稿，約每月 0–1 筆
- 實際抓取證據：https://www.cib.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.cib.npa.gov.tw/ch/index — HTTP 200，text/html; charset=UTF-8；https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1886 — HTTP 200，text/html; charset=UTF-8
- 建議下一步：需 owner 決定：列表可匿名 GET 取得，列表頁另附 XML/JSON openData 輸出連結（/ch/app/openData/news/list?module=news&mserno=…&type=xml|json，未請求）；惟「即時新聞澄清」屬澄清稿、更新不頻繁，且刑事局新聞稿多已由已同步之警政署「各警察機關新聞發布」列表收錄、可能部分重疊，是否另接破案快訊（id=1885）等列表需 owner 決定；若接入，網站僅顯示標題、日期及官方連結

## 政府電子採購網（web.pcc.gov.tw）探測結果
- 探測日期：2026-12-16
- 請求次數：2（GET https://web.pcc.gov.tw/robots.txt、GET https://web.pcc.gov.tw/ 各 1 次，間隔 ≥1 秒）
- robots.txt：無法取得：HTTP 500，Content-Type: text/html，回應為阻擋頁（標題「The URL you requested has been blocked」、Attack ID 20000021），無 User-agent/Disallow/Allow 行可判定，robots.txt 內容未能取得，存取政策未能確認
- 公告列表網址：官方頁面未載明（首頁回 HTTP 500 阻擋頁，未取得首頁 HTML，無從檢視可見文字含「招標公告」或「決標公告」的連結，依探測規則未發出第 3 次請求）
- 警察機關條目：官方頁面未載明（首頁與公告列表頁均未取得，無條目可檢視機關名稱是否含「警察」）
- 授權：官方頁面未載明（本次未取回任何頁面內容，無授權條款或資料開放宣告文字可記錄）
- 更新頻率：官方頁面未載明（公告列表頁未取得，無條目日期可估計）
- 實際抓取證據：https://web.pcc.gov.tw/robots.txt — HTTP 500，Content-Type: text/html（阻擋頁，標題「The URL you requested has been blocked」，Attack ID 20000021）；https://web.pcc.gov.tw/ — HTTP 500，text/html（同樣之阻擋頁，Attack ID 20000021）
- 建議下一步：需 owner 決定：/robots.txt 與 / 均回 HTTP 500 阻擋頁（標題「The URL you requested has been blocked」、Attack ID 20000021），robots.txt、公告列表、授權與更新頻率皆無法查證，待可連線管道或站方確認後重新探測；若接入，網站僅顯示標題、機關、日期及官方連結，不顯示全文

## 道安資訊查詢網（roadsafety.tw）探測結果
- 探測日期：2026-12-16
- 請求次數：3（GET https://roadsafety.tw/robots.txt、https://roadsafety.tw/、https://roadsafety.tw/#navNext 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 404，回應主體 0 bytes、無 Content-Type 標頭，無 User-agent/Disallow/Allow 行，依 RFC 9309 之 4xx 規則視為無 robots.txt 即無限制，繼續後續請求
- 統計頁網址：https://roadsafety.tw/#navNext（首頁第一個可見文字含「統計／事故」的同站連結為「行人交通事故」，href="#navNext" 指向首頁內道安儀錶板區段，頁面標題「道安總動員」；同站另有 /Dashboard/Custom?type=統計快覽「看更多」連結，其可見文字不含統計或事故，未請求）
- 警察相關統計：1. 115年1-9月 交通事故30日死亡人數統計（儀錶板數據：行人死亡 229 人、較112年同期 -27 人 -10.5%；整體死亡 2006 人）；2. 行人交通事故儀錶板區段；3. 整體交通事故儀錶板區段
- 授權：官方頁面未載明（首頁頁尾僅「交通部路政及道安司 © 2024 copyrights. All Rights Reserved.」，無政府資料開放授權條款或資料開放宣告連結）
- 更新頻率：官方頁面未載明（首頁未標更新頻率；儀錶板資料期間標示「115年1-9月」，頁尾訪客計數自113.6.24起算）
- 實際抓取證據：https://roadsafety.tw/robots.txt — HTTP 404，無 Content-Type 標頭（0 bytes 主體）；https://roadsafety.tw/ — HTTP 200，text/html; charset=utf-8；https://roadsafety.tw/#navNext — HTTP 200，text/html; charset=utf-8（fragment 不送至伺服器，伺服器端同 GET /，回傳同一首頁文件）
- 建議下一步：需 owner 決定：robots.txt 不存在（404 視為無限制）、首頁道安儀錶板可匿名 GET 取得並含交通事故死亡統計，惟儀錶板數據由 JavaScript 動態載入且頁尾僅 © All Rights Reserved、無開放授權條款，接進每日同步前需確認授權與資料取得管道；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結，不顯示全文

## 臺中市法規查詢系統（law.taichung.gov.tw）探測結果
- 探測日期：2026-12-16
- 請求次數：3（GET https://law.taichung.gov.tw/robots.txt、https://law.taichung.gov.tw/、https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html（Big5 編碼 IIS 錯誤頁「404 - 找不到檔案或目錄」），無 User-agent/Disallow/Allow 行，依 RFC 9309 之 4xx 規則視為無 robots.txt 即無限制，繼續後續請求
- 法規體系網址：https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M（首頁第一個可見文字含「法規體系」的同站連結，頁面標題「臺中市政府主管法規共用系統-法規體系」）
- 警察局主管法規：官方頁面未載明（法規體系頁僅列「臺中市法規」CategoryID=03、「原臺中市法規」CategoryID=01、「原臺中縣法規」CategoryID=02 三個來源別頂層類別，未直接列出主管機關或警察局類別；依探測規則不再往下層請求）
- 授權：官方頁面未載明（首頁與法規體系頁皆無版權聲明、授權條款或政府資料開放宣告連結，頁尾僅系統版本、系統更新日期與瀏覽人數）
- 更新頻率：官方頁面未載明（頁面未標更新頻率；頁尾載明系統版本 115.09.10、系統更新日期 115.09.14）
- 實際抓取證據：https://law.taichung.gov.tw/robots.txt — HTTP 404，text/html（Big5 IIS 錯誤頁「404 - 找不到檔案或目錄」）；https://law.taichung.gov.tw/ — HTTP 200，text/html; charset=utf-8，頁面標題「臺中市政府主管法規共用系統-最新訊息」；https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M — HTTP 200，text/html; charset=utf-8，頁面標題「臺中市政府主管法規共用系統-法規體系」
- 建議下一步：需 owner 決定：robots.txt 不存在（404 視為無限制）、首頁與法規體系頁可匿名 GET 取得，惟法規體系頁僅列來源別頂層類別、未直接顯示警察局主管法規，且無授權或資料開放宣告文字，接進每日同步前需確認授權與警察局類別層級；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 臺北市法規查詢系統（www.laws.taipei.gov.tw）探測結果
- 探測日期：2026-12-16
- 請求次數：2（GET https://www.laws.taipei.gov.tw/robots.txt、GET https://www.laws.taipei.gov.tw/ 各 1 次，間隔 ≥1 秒；首頁回 403 錯誤頁無可辨識連結，依探測規則不發第 3 次請求）
- robots.txt：允許：重新導向至 https://laws.gov.taipei/robots.txt 後 HTTP 200 text/plain；User-agent: * 之 Disallow: /Law/LawDecision/LawDecisionSearchContent、/Law/LawDecision/ContentExport、/Law/LawDecision/ContentPrint、/Law/LawSearch/LawExport、/Law/LawSearch/LawPrint、/Law/Interpretation/ContentExport、/Law/Interpretation/ContentPrint、/Law/Judge、/lawsystem、/lawatt；Allow: /；Sitemap: sitemap_law.xml、sitemap.xml
- 主管機關網址：官方頁面未載明（首頁 GET 重新導向至 https://laws.gov.taipei/ 後回 HTTP 403，主體為 Big5 編碼 IIS 錯誤頁「404 - 找不到檔案或目錄」，無任何連結可判斷主管機關瀏覽頁）
- 警察局主管法規：官方頁面未載明（首頁回 403 IIS 錯誤頁，未顯示臺北市政府警察局或任何法規條目）
- 授權：官方頁面未載明（robots.txt 無授權資訊；首頁 403 錯誤頁無版權聲明或政府資料開放授權條款連結）
- 更新頻率：官方頁面未載明（403 錯誤頁無日期或更新資訊，robots.txt 亦未載明）
- 實際抓取證據：https://www.laws.taipei.gov.tw/robots.txt — HTTP 200，text/plain，493 bytes（重新導向至 https://laws.gov.taipei/robots.txt）；https://www.laws.taipei.gov.tw/ — HTTP 403，text/html（重新導向至 https://laws.gov.taipei/），Big5 IIS 錯誤頁標題「404 - 找不到檔案或目錄」
- 建議下一步：需 owner 決定：robots.txt 允許匿名抓取（Allow: /，僅禁止匯出、列印、判決書與後台路徑），但首頁匿名 GET 重新導向至 laws.gov.taipei 後回 403 錯誤頁，疑為 WAF／User-Agent 限制或入口路徑變更，需先以瀏覽器確認實際入口網址與授權再評估；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 新北市法規查詢系統（web.law.ntpc.gov.tw）探測結果
- 探測日期：2026-12-16
- 請求次數：3（GET https://web.law.ntpc.gov.tw/robots.txt、GET https://web.law.ntpc.gov.tw/、GET https://web.law.ntpc.gov.tw/Level.aspx 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html（Big5 編碼 IIS 錯誤頁「404 - 找不到檔案或目錄」），無 User-agent/Disallow/Allow 行，依 RFC 9309 之 4xx 規則視為無 robots.txt 即無限制，繼續後續請求
- 法規查詢入口網址：https://web.law.ntpc.gov.tw/Level.aspx（首頁第一個可見文字含「法規體系」的同站連結，頁面標題「法規體系」；首頁標題「新北市政府電子法規查詢系統」）
- 警察局主管法規：法規體系頁「新北市政府主管法規」區塊列有「警政類」（Scripts/Query2.aspx?no=C012&name=警政類）類別，「地方政府常用法規」區塊亦列「警政類」（no=B008），應涵蓋新北市政府警察局主管法規；依探測規則未往下層請求，未取得條目清單
- 授權：頁尾載明「本網站為新北市政府版權所有，未經允許，不得以任何形式複製和採用」，另有「網站安全宣告」連結；無政府資料開放授權條款或 OPEN DATA 宣告
- 更新頻率：法規體系頁明載「查詢系統每 2周更新，如需查閱最新資料，請點選『法規動態』」；首頁法規動態最新一筆為 115年12月8日新北府函訂定案
- 實際抓取證據：https://web.law.ntpc.gov.tw/robots.txt — HTTP 404，text/html（Big5 IIS 錯誤頁，1161 bytes）；https://web.law.ntpc.gov.tw/ — HTTP 200，text/html; charset=utf-8，頁面標題「新北市政府電子法規查詢系統」；https://web.law.ntpc.gov.tw/Level.aspx — HTTP 200，text/html; charset=utf-8，頁面標題「法規體系」
- 建議下一步：需 owner 決定：robots.txt 不存在（404 視為無限制）、首頁與法規體系頁可匿名 GET 取得、明載每 2 周更新且設有「警政類」主管法規類別，惟頁尾為版權所有宣告、無資料開放授權，接進每日同步前需確認授權；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 桃園市法規查詢系統（law.tycg.gov.tw）探測結果
- 探測日期：2026-12-16
- 請求次數：1（GET https://law.tycg.gov.tw/robots.txt；主機無法連線，依探測規則停止，未發出第 2、3 項請求）
- robots.txt：無法取得：主機無法連線（TCP 443 連線被重設），未取得 HTTP 回應，無 User-agent/Disallow/Allow 行可判定，robots.txt 內容與存取政策未能確認
- 法規查詢入口網址：官方頁面未載明（主機無法連線，未取得首頁 HTML，無從檢視可見文字含「法規體系」或「主管機關」的同站連結，依探測規則未發出第 3 項請求）
- 警察局主管法規：官方頁面未載明（主機無法連線，未取得任何頁面，無法確認頁面是否列有桃園市政府警察局或警政主管法規類別）
- 授權：官方頁面未載明（未取得任何頁面內容，無版權聲明、授權條款或政府資料開放宣告文字可記錄）
- 更新頻率：官方頁面未載明（未取得任何頁面，無更新頻率說明或最新更新日期可記錄）
- 實際抓取證據：https://law.tycg.gov.tw/robots.txt — 無法連線：TCP 443 連線被重設（curl: (35) Recv failure: Connection was reset），http_code=000、無 Content-Type、未取得回應主體；DNS 解析正常（163.29.253.71、2001:4420:6300:1:163:29:253:71）
- 建議下一步：需 owner 決定：主機自本環境無法連線（TCP 443 連線被重設，DNS 解析正常），robots.txt、法規查詢入口、警察局主管法規、授權與更新頻率皆未能查證，待可連線管道重新探測後再評估；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 臺南市法規查詢系統（law01.tainan.gov.tw）探測結果
- 探測日期：2026-12-16
- 請求次數：3（GET https://law01.tainan.gov.tw/robots.txt、GET https://law01.tainan.gov.tw/、GET https://law01.tainan.gov.tw/GLRSNEWSOUT/LawCategoryMain.aspx?type=M 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：/robots.txt 重新導向至 https://law01.tainan.gov.tw/GLRSNEWSOUT/ 後回 HTTP 200，Content-Type: text/html; charset=utf-8（回應為 HTML 首頁，非 robots.txt 內容），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 法規查詢入口網址：https://law01.tainan.gov.tw/GLRSNEWSOUT/LawCategoryMain.aspx?type=M（首頁第一個可見文字含「法規體系」的同站連結，實際取得，頁面標題「臺南市政府主管法規共用系統-法規體系」；首頁標題「臺南市政府主管法規共用系統-最新訊息」）
- 警察局主管法規：官方頁面未載明（法規體系頁僅列「臺南市法規資料庫」CategoryID=01、「原臺南市法規資料庫」CategoryID=02、「原臺南縣法規資料庫」CategoryID=03 三個來源別頂層類別，未直接列出主管機關或警察局類別；依探測規則不再往下層請求）
- 授權：官方頁面未載明（首頁與法規體系頁皆無版權聲明、授權條款或政府資料開放宣告連結，頁尾僅臺南市政府地址電話、系統版本、系統更新日期與瀏覽人數）
- 更新頻率：官方頁面未載明（頁面未標更新頻率；頁尾載明系統版本 115.09.10、系統更新日期 115.10.21、瀏覽人數 28,335,821）
- 實際抓取證據：https://law01.tainan.gov.tw/robots.txt — HTTP 200，text/html; charset=utf-8（重新導向至 /GLRSNEWSOUT/，非 robots.txt 內容，標題「臺南市政府主管法規共用系統-最新訊息」）；https://law01.tainan.gov.tw/ — HTTP 200，text/html; charset=utf-8（同轉 /GLRSNEWSOUT/，標題同前）；https://law01.tainan.gov.tw/GLRSNEWSOUT/LawCategoryMain.aspx?type=M — HTTP 200，text/html; charset=utf-8，標題「臺南市政府主管法規共用系統-法規體系」
- 建議下一步：需 owner 決定：robots.txt 不存在（重新導向至首頁視為無限制）、首頁與法規體系頁可匿名 GET 取得，惟法規體系頁僅列來源別頂層類別、未直接顯示警察局主管法規，且無授權或資料開放宣告文字，接進每日同步前需確認授權與警察局類別層級；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 高雄市法規查詢系統（outlaw.kcg.gov.tw）探測結果
- 探測日期：2026-12-16
- 請求次數：3（GET https://outlaw.kcg.gov.tw/robots.txt、GET https://outlaw.kcg.gov.tw/、GET https://outlaw.kcg.gov.tw/LawCategoryMain.aspx?type=M 各 1 次，間隔 ≥1 秒）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html（Big5 編碼 IIS 錯誤頁「404 - 找不到檔案或目錄」，1229 bytes），無 User-agent/Disallow/Allow 行，依 RFC 9309 之 4xx 規則視為無 robots.txt 即無限制，繼續後續請求
- 法規查詢入口網址：https://outlaw.kcg.gov.tw/LawCategoryMain.aspx?type=M（首頁第一個可見文字含「法規體系」的同站連結，實際取得，頁面標題「高雄市政府主管法規共用系統-法規體系」；首頁標題「高雄市政府主管法規共用系統-最新訊息」）
- 警察局主管法規：法規體系頁主管機關列表列有「警察局」（LawCategoryContentList.aspx?CategoryID=08），與民政局、消防局、衛生局等局處並列，應涵蓋高雄市政府警察局主管法規；依探測規則未往下層請求，未取得條目清單
- 授權：官方頁面未載明（首頁與法規體系頁皆無版權聲明、授權條款或政府資料開放宣告連結，頁尾僅高雄市政府地址電話、系統版本、系統更新日期與瀏覽人數）
- 更新頻率：官方頁面未載明（頁面未標更新頻率；頁尾載明系統版本 115.09.10、系統更新日期 115.10.27、瀏覽人數 30,470,523）
- 實際抓取證據：https://outlaw.kcg.gov.tw/robots.txt — HTTP 404，text/html（Big5 IIS 錯誤頁「404 - 找不到檔案或目錄」，1229 bytes）；https://outlaw.kcg.gov.tw/ — HTTP 200，text/html; charset=utf-8，頁面標題「高雄市政府主管法規共用系統-最新訊息」，37357 bytes；https://outlaw.kcg.gov.tw/LawCategoryMain.aspx?type=M — HTTP 200，text/html; charset=utf-8，頁面標題「高雄市政府主管法規共用系統-法規體系」，25438 bytes
- 建議下一步：需 owner 決定：robots.txt 不存在（404 視為無限制）、首頁與法規體系頁可匿名 GET 取得、法規體系頁主管機關列表明列「警察局」類別（CategoryID=08），惟頁面無授權或資料開放宣告文字，接進每日同步前需確認授權；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 高雄市警察局主管法規清單（outlaw.kcg.gov.tw）探測結果
- 探測日期：2026-12-17
- 請求次數：2（GET https://outlaw.kcg.gov.tw/robots.txt、GET https://outlaw.kcg.gov.tw/LawCategoryContentList.aspx?CategoryID=08 各 1 次，間隔 ≥1 秒；未翻頁、未開啟法規內容頁）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html（Big5 編碼 IIS 錯誤頁「404 - 找不到檔案或目錄」，1229 bytes），無 User-agent/Disallow/Allow 行，依 RFC 9309 之 4xx 規則視為無 robots.txt 即無限制，繼續後續請求
- 分類清單網址：https://outlaw.kcg.gov.tw/LawCategoryContentList.aspx?CategoryID=08（實際取得，頁面標題「高雄市政府主管法規共用系統-法規體系-警察局」）
- 條目數：10（本頁第 1 頁列 10 筆；頁面載明「警察局：15 筆」「共 15 筆，頁次：1/2」，每頁顯示筆數 10（可選 20/30/40），設「第一頁/上一頁/下一頁/最末頁」分頁連結，未追蹤翻頁）
- 前三筆條目：1. 高雄市義勇人員福利互助自治條例（114.07.03，自治條例）；2. 高雄市公私立醫療機構醫師舉報可疑傷病患自治條例（101.11.05，自治條例）；3. 高雄市防制贓物自治條例（101.10.25，自治條例）
- 條目連結格式：相對路徑 LawContent.aspx?id=GLNNNNNN（如 LawContent.aspx?id=GL000102）；另有列印版 LawCategoryContentList.aspx?media=print&CategoryID=08（未請求）
- 授權：官方頁面未載明（本頁未見版權聲明、授權條款或資料開放宣告連結；頁尾僅高雄市政府地址電話、系統版本、系統更新日期與瀏覽人數）
- 更新頻率：官方頁面未載明（頁面未標更新頻率；頁尾僅示系統版本 115.09.10、系統更新日期 115.10.27；各條目日期欄為法規發布或修正日期）
- 實際抓取證據：https://outlaw.kcg.gov.tw/robots.txt — HTTP 404，text/html（Big5 IIS 錯誤頁「404 - 找不到檔案或目錄」，1229 bytes）；https://outlaw.kcg.gov.tw/LawCategoryContentList.aspx?CategoryID=08 — HTTP 200，text/html; charset=utf-8，29782 bytes
- 建議下一步：需 owner 決定：警察局分類共 15 筆、2 頁，清單頁可匿名 GET 取得且條目連結規律（LawContent.aspx?id=），惟授權與更新頻率仍未載明，接進每日同步前需先確認授權；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 新北市警政類主管法規清單（web.law.ntpc.gov.tw）探測結果
- 探測日期：2026-12-17
- 請求次數：2（GET https://web.law.ntpc.gov.tw/robots.txt、GET https://web.law.ntpc.gov.tw/Scripts/Query2.aspx?no=C012&name=%E8%AD%A6%E6%94%BF%E9%A1%9E 各 1 次，間隔 ≥1 秒；警政類 href 已由前次法規體系頁探測取得故略過 Level.aspx；未翻頁、未開啟法規內容頁）
- robots.txt：無 robots.txt：HTTP 404，Content-Type: text/html（Big5 編碼 IIS 錯誤頁「404 - 找不到檔案或目錄」，1161 bytes），無 User-agent/Disallow/Allow 行，依 RFC 9309 之 4xx 規則視為無 robots.txt 即無限制，繼續後續請求
- 分類清單網址：https://web.law.ntpc.gov.tw/Scripts/Query2.aspx?no=C012&name=%E8%AD%A6%E6%94%BF%E9%A1%9E（即法規體系頁「新北市政府主管法規」區塊「警政類」（no=C012）連結，name 為「警政類」之 UTF-8 percent-encoding；頁面標題「法規體系查詢結果」，查詢結果區塊標示「警政類」）
- 條目數：20（本頁列編號 1–20 共 20 筆；頁面未載明總筆數或頁次，無分頁連結）
- 前三筆條目：1. 新北市民眾協助警察拘捕人犯損失補償自治條例；2. 新北市收購各式自衛槍枝及彈藥價格標準；3. 新北市義勇人員福利互助辦法（清單僅列法規標題，各筆未附日期與法規類別欄位）
- 條目連結格式：根目錄絕對路徑 /Scripts/FLAWDAT01.aspx?lncode=1C012NNNN（lncode 為「1」+類別碼 C012+4 位序號，如 /Scripts/FLAWDAT01.aspx?lncode=1C0120008）
- 授權：其他：頁尾載明「本網站為新北市政府版權所有，未經允許，不得以任何形式複製和採用」，另有「網站安全宣告」連結；無政府資料開放授權條款或 OPEN DATA 宣告
- 更新頻率：官方頁面未載明（本頁無更新頻率說明或日期欄位；同站法規體系頁 Level.aspx 載明「查詢系統每 2周更新」，見前節探測結果）
- 實際抓取證據：https://web.law.ntpc.gov.tw/robots.txt — HTTP 404，text/html（Big5 IIS 錯誤頁「404 - 找不到檔案或目錄」，1161 bytes）；https://web.law.ntpc.gov.tw/Scripts/Query2.aspx?no=C012&name=%E8%AD%A6%E6%94%BF%E9%A1%9E — HTTP 200，text/html; charset=utf-8，20862 bytes，頁面標題「法規體系查詢結果」
- 建議下一步：需 owner 決定：警政類清單共 20 筆、單頁無分頁，清單頁可匿名 GET 取得且條目連結規律（/Scripts/FLAWDAT01.aspx?lncode=），惟頁尾為版權所有宣告、無資料開放授權，接進每日同步前需先確認授權；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 臺中市法規類別警察局子類別（law.taichung.gov.tw）探測結果
- 探測日期：2026-12-24
- 請求次數：3（GET https://law.taichung.gov.tw/robots.txt、GET https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M、GET https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=03 各 1 次，間隔 ≥1 秒；未請求「警察類」連結、未翻頁、未開啟法規內容頁）
- robots.txt：無 robots.txt：HTTP 404，text/html（IIS 錯誤頁，1161 bytes），無 User-agent/Disallow/Allow 行，依 RFC 9309 之 4xx 規則視為無 robots.txt 即無限制，繼續後續請求
- 類別頁網址：https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=03（法規體系頁第一個可見文字含「臺中市法規」且 href 含 CategoryID=03 的連結解析為絕對網址，實際取得，頁面標題「臺中市政府主管法規共用系統-法規體系-臺中市法規」）
- 警察局子類別：官方頁面未載明（本頁未列「警察局」連結，改以業務別列出秘書類、民政類等 34 個子類別；與警察業務對應者為「警察類」連結 https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313，依探測規則未請求該連結）
- 授權：官方頁面未載明（本頁無版權聲明、授權條款或政府資料開放宣告連結；頁尾僅臺中市政府地址電話、系統版本、系統更新日期與瀏覽人數）
- 更新頻率：官方頁面未載明（頁面未標更新頻率；頁尾載明系統版本 115.09.10、系統更新日期 115.09.14、瀏覽人數 103,440,696）
- 實際抓取證據：https://law.taichung.gov.tw/robots.txt — HTTP 404，text/html，1161 bytes；https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M — HTTP 200，text/html; charset=utf-8，23905 bytes；https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=03 — HTTP 200，text/html; charset=utf-8，26454 bytes
- 建議下一步：需 owner 決定：robots.txt 不存在（404 視為無限制）、類別頁可匿名 GET 取得，臺中市法規以業務別分類、與警察局主管法規對應者為「警察類」（CategoryID=0313），惟頁面無授權或資料開放宣告文字，接進每日同步前需確認授權；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 臺中市警察類法規清單（law.taichung.gov.tw）探測結果
- 探測日期：2026-12-24
- 請求次數：2（GET https://law.taichung.gov.tw/robots.txt、GET https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313 各 1 次，間隔 ≥1 秒；未翻頁、未開啟法規內容頁）
- robots.txt：無 robots.txt：HTTP 404，text/html（IIS 錯誤頁，1161 bytes），無 User-agent/Disallow/Allow 行，依 RFC 9309 之 4xx 規則視為無 robots.txt 即無限制，繼續後續請求
- 分類清單網址：https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313（實際取得，頁面標題 [臺中市政府主管法規共用系統-法規體系-臺中市法規 - 警察類]）
- 條目數：官方頁面未載明（本頁未列法規條目，改列 5 個子類別：自治條例、自治規則、行政規則、公告、實質意義法規命令；頁面無總筆數或頁次文字）
- 前三筆條目：本頁僅列子類別，前三筆為 1. 自治條例（CategoryID=031301）；2. 自治規則（CategoryID=031302）；3. 行政規則（CategoryID=031303）
- 條目連結格式：相對路徑 LawCategoryContentList.aspx?CategoryID=NNNNNN（如 LawCategoryContentList.aspx?CategoryID=031301）；另有列印版 LawCategoryContentList.aspx?media=print&CategoryID=0313&size=10&page=1（未請求）
- 授權：官方頁面未載明（本頁無版權聲明、授權條款或政府資料開放宣告連結；頁尾僅臺中市政府地址電話、系統版本、系統更新日期與瀏覽人數）
- 更新頻率：官方頁面未載明（頁面未標更新頻率；頁尾載明系統版本 115.09.10、系統更新日期 115.09.14、瀏覽人數 103,442,737）
- 實際抓取證據：https://law.taichung.gov.tw/robots.txt — HTTP 404，text/html，1161 bytes；https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313 — HTTP 200，text/html; charset=utf-8，24237 bytes
- 建議下一步：需 owner 決定：「警察類」頁為子類別目錄（5 個子類別）而非直接法規清單，實際條目散在 LawCategoryContentList.aspx?CategoryID=031301–031305，且頁面無授權或資料開放宣告文字；確認授權後可如高雄、新北在 /national/ask 法規問答中連到臺中警察法規，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 司法院資料開放平臺（opendata.judicial.gov.tw）探測結果
- 探測日期：2026-12-24
- 請求次數：2（GET https://opendata.judicial.gov.tw/robots.txt、GET https://opendata.judicial.gov.tw/ 各 1 次，間隔 ≥1 秒；未請求其他頁面、未執行 JavaScript）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html，3619 bytes，回應內容為 SPA index.html（與首頁完全相同，ETag "1dcee1ce0a9e3a3"），無 User-agent/Disallow/Allow 行，視為無有效規則即無限制，繼續後續請求
- 資料集列表網址：官方頁面未載明（首頁靜態 HTML 無任何連結，僅 <div id=app> 空殼與 noscript「需啟用 JavaScript」提示；預載 JS 模組名含 dataset、dataset-detail，推測有資料集列表路由，但未執行 JS 無法確認實際網址）
- 裁判書取得方式：官方頁面未載明（首頁靜態 HTML 無裁判書資料集或下載說明；預載 JS 模組名含 member-login、member-create、member-verify、development-guide 等，顯示設有會員註冊登入與開發指南機制，並載入 Cloudflare Turnstile 驗證腳本，是否需會員登入或 API 授權無法在不執行 JS 下確認）
- 授權：官方頁面未載明（首頁靜態 HTML 無授權條款或政府資料開放宣告文字；預載 JS 模組名含 license-terms，推測設有授權條款頁，依探測規則未請求）
- 更新頻率：官方頁面未載明（首頁靜態 HTML 無更新頻率文字；回應標頭 Last-Modified: 2026-05-27）
- 實際抓取證據：https://opendata.judicial.gov.tw/robots.txt — HTTP 200，text/html，3619 bytes（內容為 SPA index.html，非 robots.txt）；https://opendata.judicial.gov.tw/ — HTTP 200，text/html，3619 bytes，頁面標題「司法院資料開放平台」，回應內容與 robots.txt 完全相同
- 建議下一步：需 owner 決定：/robots.txt 與首頁皆回同一份 SPA 空殼（無實質 robots.txt、無任何連結），全站需 JavaScript 運作且設 Cloudflare Turnstile 與會員登入機制，裁判書資料集是否存在、下載或 API 授權方式均無法在不執行 JS 下確認；若接入，本站僅顯示案號、法院、裁判日期與官方連結，不顯示裁判全文與當事人姓名（個人資料）

## 法務部主管法規查詢系統（mojlaw.moj.gov.tw）探測結果
- 探測日期：2026-12-25
- 請求次數：1（僅對 https://mojlaw.moj.gov.tw/robots.txt 發出 1 次 GET，取得 HTTP 302 回應後依規則停止，未再發出其他請求）
- robots.txt：無法取得；HTTP 302，Content-Type: text/html; charset=UTF-8（Location: https://mojlaw.moj.gov.tw/Error.aspx，回應為「物件已移動」HTML 轉址頁，非 robots.txt 內容），無 User-agent/Disallow/Allow 行可判定，存取政策未知，依規則停止後續請求
- 函釋查詢網址：官方頁面未載明（robots.txt 回 HTTP 302 轉址、存取政策未知，依探測規則停止，未請求首頁，無法查證有無函釋／解釋連結）
- 授權：官方頁面未載明（robots.txt 回 HTTP 302、依規則停止，未取得任何官方頁面，無法查證授權條款）
- 更新頻率：官方頁面未載明（robots.txt 回 HTTP 302、依規則停止，未取得任何官方頁面，無法查證更新頻率）
- 實際抓取證據：https://mojlaw.moj.gov.tw/robots.txt — HTTP 302，Content-Type: text/html; charset=UTF-8，159 bytes（轉址 https://mojlaw.moj.gov.tw/Error.aspx 之「物件已移動」HTML 頁，非 robots.txt 內容）；本次探測僅此 1 次請求
- 建議下一步：需 owner 決定：robots.txt 回 HTTP 302 轉址 Error.aspx（非「允許」亦非 4xx，存取政策未知），依探測規則停止、未請求首頁；待以瀏覽器或站方確認 robots 與授權後重新探測函釋查詢入口；若接入，本站僅顯示標題、日期、發布機關及官方連結，不顯示全文

## 警政統計查詢網（ba.npa.gov.tw）探測結果
- 探測日期：2026-12-25
- 請求次數：1（僅對 https://ba.npa.gov.tw/robots.txt 發出 1 次 GET；連線於請求送出後被重設、未取得 HTTP 回應，依規則停止，未再發出其他請求）
- robots.txt：無法取得：HTTPS GET https://ba.npa.gov.tw/robots.txt 於請求送出後連線被重設（curl exit 56，Recv failure: Connection was reset），未取得 HTTP 狀態碼與 Content-Type，無 User-agent/Disallow/Allow 行可判定，存取政策未知，依規則停止後續請求
- 統計查詢網址：官方頁面未載明（robots.txt 無法取得、依探測規則停止，未請求首頁，無從檢視可見文字含「統計」或「查詢」的同站連結）
- 授權：官方頁面未載明（連線被重設、未取得任何頁面，無法查證授權條款或「政府網站資料開放宣告」連結）
- 更新頻率：官方頁面未載明（連線被重設、未取得任何頁面，無更新日期或更新頻率文字可記錄）
- 實際抓取證據：https://ba.npa.gov.tw/robots.txt — 無法連線：HTTPS GET 送出後連線被重設（curl exit 56，Recv failure: Connection was reset，http_code=000），未取得 HTTP 狀態碼、Content-Type 與回應主體；DNS 解析正常（210.69.154.84、122.146.27.84、2001:4420:601e:331:210:69:154:84）；本次探測僅此 1 次請求
- 建議下一步：需 owner 決定：ba.npa.gov.tw 的 HTTPS 在收到 GET 請求後即重設連線（與 ou3.npa.gov.tw 情況相同，疑為邊界防火牆／WAF 阻擋非瀏覽器連線），robots、授權與更新頻率皆無法查證，待可連線管道或站方確認後重新探測；若接入，本站僅顯示標題、日期、發布機關及官方連結，不顯示完整統計表或全文

## 憲法法庭網站（cons.judicial.gov.tw）探測結果
- 探測日期：2026-12-25
- 請求次數：2（GET https://cons.judicial.gov.tw/robots.txt、GET https://cons.judicial.gov.tw/ 各 1 次，間隔 ≥1 秒；robots.txt 為 soft-404 視為無限制故繼續，未請求其他頁面、未執行 JavaScript）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html，3318 bytes，回應為「憲法法庭 - 404 Error」HTML 錯誤頁（soft-404），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 解釋判決列表網址：https://cons.judicial.gov.tw/judcurrentNew1.aspx?fid=38（首頁可見文字「解釋及裁判」連結，未請求；同站另有「解釋及不受理決議」/judcurrent.aspx?fid=2195、「統一解釋法律及命令案件」/docdata.aspx?fid=27、「憲法法庭裁判彙編/大法官解釋彙編」/pubsearch.aspx?fid=3202）
- 授權：官方頁面未載明（首頁有「憲法法庭全球資訊網網站資料開放宣告」連結 https://cons.judicial.gov.tw/docdata.aspx?fid=2122，宣告全文未請求；首頁本頁無版權或授權條款文字）
- 更新頻率：官方頁面未載明（首頁無更新頻率文字；首頁公告最新日期 2026-12-24、判決摘要最新為 115年憲判字第8號）
- 實際抓取證據：https://cons.judicial.gov.tw/robots.txt — HTTP 200，text/html，3318 bytes（「憲法法庭 - 404 Error」HTML 錯誤頁，非 robots.txt 內容）；https://cons.judicial.gov.tw/ — HTTP 200，text/html; charset=utf-8，209199 bytes，頁面標題「憲法法庭網站」
- 建議下一步：需 owner 決定：robots.txt 不存在（soft-404 視為無限制）、首頁可匿名 GET 取得且設「憲法法庭全球資訊網網站資料開放宣告」連結（fid=2122），判決與解釋列表 judcurrentNew1.aspx?fid=38 未於本次額度內請求，接進每日同步前需先確認宣告內容與列表頁格式；若接入，本站僅顯示字號、日期、標題與官方連結，不顯示判決或解釋全文

## 憲法法庭資料開放宣告與裁判列表（cons.judicial.gov.tw）探測結果
- 探測日期：2026-12-25
- 請求次數：3（GET https://cons.judicial.gov.tw/robots.txt、GET https://cons.judicial.gov.tw/docdata.aspx?fid=2122、GET https://cons.judicial.gov.tw/judcurrentNew1.aspx?fid=38 各 1 次，請求間隔 ≥1 秒；未執行 JavaScript、未開啟個別裁判頁、未翻頁）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html，3318 bytes，回應為「憲法法庭 - 404 Error」HTML 錯誤頁（soft-404），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 資料開放宣告網址：https://cons.judicial.gov.tw/docdata.aspx?fid=2122（頁面標題「網站著作權說明 - 憲法法庭網站」，內容標題「憲法法庭全球資訊網網站資料開放宣告」）
- 授權：其他：宣告未點名「政府資料開放授權條款」，其「授權方式及範圍」為無償、非專屬、得再授權，使用者得不限時間及地域重製、改作、編輯、公開傳輸或為其他方式之利用，授權不會嗣後撤回，惟使用時應註明出處、不得惡意變更
- 裁判列表網址：https://cons.judicial.gov.tw/judcurrentNew1.aspx?fid=38（頁面標題「判決 - 憲法法庭網站」）
- 條目數：20（首頁表格列 20 筆；頁面標示「總計 60 筆資料」，分頁連結 page=1–3，本案僅取第 1 頁；頁面另含 60 個不重複裁判連結，涵蓋 111–115 年度）
- 前三筆條目：115年憲判字第8號｜2026-12-11｜收養兒少強制媒合服務案；115年憲判字第7號｜2026-10-08｜移民業務廣告事前審查案；115年憲判字第6號｜2026-08-14｜被害人為兒少之性犯罪追訴權時效案
- 條目連結格式：/docdata.aspx?fid=38&id=<數字>（相對路徑、target=_blank 另開視窗），如 /docdata.aspx?fid=38&id=352825；分頁格式 /judcurrentNew1.aspx?fid=38&page=<頁碼>&tab=1
- 更新頻率：官方頁面未載明（列表頁無更新頻率文字；最新條目判決日期 2026-12-11）
- 實際抓取證據：https://cons.judicial.gov.tw/robots.txt — HTTP 200，text/html，3318 bytes（「憲法法庭 - 404 Error」HTML 錯誤頁，非 robots.txt 內容）；https://cons.judicial.gov.tw/docdata.aspx?fid=2122 — HTTP 200，text/html; charset=utf-8，114308 bytes；https://cons.judicial.gov.tw/judcurrentNew1.aspx?fid=38 — HTTP 200，text/html; charset=utf-8，162515 bytes
- 建議下一步：接進每日同步：robots.txt 不存在（soft-404 視為無限制）、宣告明定無償、非專屬、得再授權之公眾利用（須註明出處）、列表首頁固定列 20 筆字號＋日期＋案由且條目連結為穩定 id 參數；若接入，本站僅顯示字號、日期、標題與官方連結，不顯示裁判全文

## 大法官解釋列表（cons.judicial.gov.tw）探測結果
- 探測日期：2026-12-25
- 請求次數：2（GET https://cons.judicial.gov.tw/robots.txt、GET https://cons.judicial.gov.tw/judcurrent.aspx?fid=2195 各 1 次，請求間隔 ≥1 秒；robots.txt 為 soft-404 視為無限制故繼續，列表第 1 頁已含解釋條目故未發出第 3 次請求；未執行 JavaScript、未開啟個別解釋頁、未翻頁）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html，3318 bytes，回應為「憲法法庭 - 404 Error」HTML 錯誤頁（soft-404），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 解釋列表網址：https://cons.judicial.gov.tw/judcurrent.aspx?fid=2195（頁面標題「解釋 - 憲法法庭網站」，即首頁「解釋及不受理決議」連結之解釋列表，分頁參數 tab=1）
- 授權：其他：全站資料開放宣告 https://cons.judicial.gov.tw/docdata.aspx?fid=2122（前次探測已取得，本次未重複請求）未點名「政府資料開放授權條款」，其「授權方式及範圍」為無償、非專屬、得再授權，得不限時間及地域重製、改作、編輯、公開傳輸或為其他方式之利用，授權不撤回，惟使用時應註明出處、不得惡意變更；本列表頁未另載授權條款
- 條目數：20（列表第 1 頁列 20 筆；頁面標示「總計 813 筆」，分頁連結 page=1–41&tab=1，本次僅取第 1 頁）
- 前三筆條目：釋字第813號｜2021-12-24｜歷史建築所定著之土地為第三人所有之補償案；釋字第812號｜2021-12-10｜強制工作案；釋字第811號｜2021-10-22｜復職（聘）者公保養老給付年資採認案
- 字號格式：釋字第N號（如釋字第813號；解釋字號欄位完整文字為「釋字第N號【案由】」，釋字第1–813號俱全）
- 條目連結格式：/docdata.aspx?fid=100&id=<數字>（相對路徑、target=_blank 另開視窗），如 /docdata.aspx?fid=100&id=325335；分頁格式 /judcurrent.aspx?fid=2195&page=<頁碼>&tab=1
- 是否可沿用判決解析器：不可以：national/cons_judgments.py 的 list_judgment_items() 要求 <tr> 列、/docdata.aspx?fid=38 連結與「NNN年憲判字第N號」字號；本頁為 <ul class="tcont flex"> 結構（全頁無 <tr>）、條目連結為 fid=100、字號為 釋字第N號，三項條件皆不符，需另寫解析器或將 fid 與字號正則參數化
- 更新頻率：官方頁面未載明（列表頁無更新頻率文字；最新條目解釋公布日期 2021-12-24，即大法官解釋末號釋字第813號）
- 實際抓取證據：https://cons.judicial.gov.tw/robots.txt — HTTP 200，text/html，3318 bytes（「憲法法庭 - 404 Error」HTML 錯誤頁，非 robots.txt 內容）；https://cons.judicial.gov.tw/judcurrent.aspx?fid=2195 — HTTP 200，text/html; charset=utf-8，498665 bytes，頁面標題「解釋 - 憲法法庭網站」
- 建議下一步：接進每日同步：robots.txt 不存在（soft-404 視為無限制）、全站宣告（fid=2122）明定無償、非專屬、得再授權之公眾利用（須註明出處）、解釋列表第 1 頁固定列 20 筆且條目連結為穩定 id 參數；惟頁面為 ul.tcont 結構、字號為 釋字第N號、條目連結 fid=100，需新增解析器不能沿用 cons_judgments.py；若接入，本站僅顯示字號、日期、解釋爭點與官方連結，不顯示解釋全文

## 刑事警察局破案快訊與 openData 探測結果
- 探測日期：2026-12-25
- 請求次數：3（GET https://www.cib.npa.gov.tw/robots.txt、GET https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1885、GET https://www.cib.npa.gov.tw/ch/app/openData/news/list?module=news&mserno=6b024107-8a78-4f4e-b103-d570e5ea6a02&type=json 各 1 次，間隔 ≥1 秒；未請求 XML 變體、未開啟個別新聞頁）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，回應為 HTML 錯誤頁（標題「錯誤訊息頁面」），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 列表網址：https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1885（頁面標題「破案快訊-內政部警政署刑事警察局全球資訊網」，列表標題「破案快訊列表」，分頁顯示「頁數 1/52 共有770筆」，每頁 15 筆）
- 列表前三筆：1. 刑事局破獲洗錢犯罪集團設立大量電商人頭公司案（115-12-24）；2. 糖果藏毒！檢警關聯手偵破跨境走私毒品海洛因、依托咪酯集團案（115-12-23）；3. 分批寄炸雞粉躲查緝 刑事局南打識破跨國運毒 截獲3公斤海洛因（115-12-23）
- openData 網址：https://www.cib.npa.gov.tw/ch/app/openData/news/list?module=news&mserno=6b024107-8a78-4f4e-b103-d570e5ea6a02&type=json（列表頁中第一個含 /ch/app/openData/news/list 且 type=json 的連結；同位置另有 type=xml 變體，未請求）
- openData 格式：JSON：HTTP 200，Content-Type: application/json; charset=UTF-8，345213 bytes；頂層為 array 共 100 筆，首筆鍵名 subject、dataClassName、pubUnitName、posterDate、updateDate、detailContent、liaisonper、liaisontel、liaisonfax、liaisonemail、docs、images、videos、audios、resources（detailContent 含新聞內文 HTML，依探測規則不複製內文）
- 授權：官方頁面未載明（列表頁與 JSON 回應皆無授權條款文字，頁尾有「政府網站資料開放宣告」連結 /ch/app/artwebsite/view?module=artwebsite&id=1448&serno=4a4f6936-a1ab-45d2-afe5-c5018f726b10，宣告全文未請求）
- 更新頻率：官方頁面未載明；（估計）首頁 15 筆發布日期分佈於 115-12-09 至 115-12-24，約每工作天 1 筆，更新頻繁
- 實際抓取證據：https://www.cib.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8（HTML 錯誤頁，無 robots 指令行）；https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1885 — HTTP 200，text/html; charset=UTF-8，129188 bytes；https://www.cib.npa.gov.tw/ch/app/openData/news/list?module=news&mserno=6b024107-8a78-4f4e-b103-d570e5ea6a02&type=json — HTTP 200，application/json; charset=UTF-8，345213 bytes
- 建議下一步：需 owner 決定：破案快訊列表可匿名 GET 取得、770 筆分 52 頁，openData JSON 輸出穩定可用（頂層 array、含 subject/posterDate/updateDate/detailContent 等 15 鍵，detailContent 為全文 HTML 不存入），約每工作天 1 筆更新頻繁；惟與已同步之警政署新聞列表可能部分重疊，是否接進每日同步需 owner 決定；若接入，網站僅顯示標題、日期及官方連結，不儲存新聞內文

## 刑事警察局資料開放宣告探測結果
- 探測日期：2026-12-25
- 請求次數：2（GET https://www.cib.npa.gov.tw/robots.txt、GET https://www.cib.npa.gov.tw/ch/app/artwebsite/view?module=artwebsite&id=1448&serno=4a4f6936-a1ab-45d2-afe5-c5018f726b10 各 1 次，間隔 ≥1 秒；未請求其他頁面）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，3575 bytes，回應為 HTML 錯誤頁，無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 宣告頁網址：https://www.cib.npa.gov.tw/ch/app/artwebsite/view?module=artwebsite&id=1448&serno=4a4f6936-a1ab-45d2-afe5-c5018f726b10（頁面標題「政府網站資料開放宣告-內政部警政署刑事警察局全球資訊網」，頁面更新日期 109-12-01，發布單位：刑事警察局）
- 授權：政府資料開放授權條款-第1版（宣告頁未明載條款名稱，惟「一、授權方式及範圍」起之條文結構與用語和該條款第 1 版一致：無償、非專屬、得再授權、授權不撤回、不限時間及地域重製改作編輯公開傳輸或以其他方式利用，使用時應註明出處）
- 授權原文：「中華民國內政部警政署刑事警察局全球資訊網站上刊載之所有資料與素材，其得受著作權保護之範圍，以無償、非專屬，得再授權之方式提供公眾使用」（使用時應註明出處）
- 適用範圍：宣告明定適用「刑事警察局全球資訊網站上刊載之所有資料與素材」，涵蓋 www.cib.npa.gov.tw 全站；破案快訊列表（/ch/app/news/list）與 openData 輸出（/ch/app/openData/news/list）皆刊載於該網站，屬適用範圍；授權僅及於著作權保護範圍，不及專利、商標及機關標誌，經機關特別聲明須同意之影音圖像等與個人資料除外
- 實際抓取證據：https://www.cib.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8，3575 bytes（HTML 錯誤頁，無 robots 指令行）；https://www.cib.npa.gov.tw/ch/app/artwebsite/view?module=artwebsite&id=1448&serno=4a4f6936-a1ab-45d2-afe5-c5018f726b10 — HTTP 200，text/html; charset=UTF-8，77569 bytes，頁面標題「政府網站資料開放宣告-內政部警政署刑事警察局全球資訊網」
- 建議下一步：需 owner 決定：資料開放宣告確認全站資料以無償、非專屬、得再授權方式提供公眾使用（應註明出處、不得惡意變更），授權疑慮已解除；惟破案快訊與已同步之警政署新聞列表可能部分重疊，是否接進每日同步仍需 owner 決定；若接入，網站僅顯示標題、日期及官方連結，不儲存新聞內文

## 刑事警察局破案快訊列表條目格式探測結果
- 探測日期：2026-12-25
- 請求次數：3（GET https://www.cib.npa.gov.tw/robots.txt、GET https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1885、GET https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139 各 1 次，間隔 ≥1 秒；未開啟個別新聞頁）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，3575 bytes，回應為 HTML 錯誤頁（標題「錯誤訊息頁面」），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 列表網址：https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1885（頁面標題「破案快訊-內政部警政署刑事警察局全球資訊網」，列表標題「破案快訊列表」，分頁顯示「頁數 1/52 共有770筆」，每頁 15 筆）
- 條目連結格式：/ch/app/news/view?module=news&id=1885&serno=<UUID>（相對路徑，HTML 中 & 以 &amp; 編碼；例：/ch/app/news/view?module=news&id=1885&serno=fb1f7f6c-15b0-440e-b58b-c1d4ae6d42e6）
- 日期標示：每筆條目依序標示「發布日期：」與「更新日期：」兩個日期（首個日期標示為發布日期），年份為民國（例 115-12-24＝2026-12-24）
- 前三筆條目：刑事局破獲洗錢犯罪集團設立大量電商人頭公司案｜115-12-24｜fb1f7f6c-15b0-440e-b58b-c1d4ae6d42e6；糖果藏毒！檢警關聯手偵破跨境走私毒品海洛因、依托咪酯集團案｜115-12-23｜d79abdce-a97a-47cd-93a5-b9f0e99deb77；分批寄炸雞粉躲查緝 刑事局南打識破跨國運毒 截獲3公斤海洛因｜115-12-23｜ad424ef3-1085-4fe2-9210-67c07f307e0f
- 分頁格式：列表頁無 GET 分頁連結（頁碼按鈕皆 javascript:void(0)）；HTML 內分頁為 #filterForm 以 POST 送出至 /ch/app/news/query?module=news&id=1885，欄位 page（0 起，第 1 頁=0、末頁=51）與 pageSize（15/25/50/100）
- 是否可沿用 npa_news.py：需參數化：path /ch/app/news/view、module=news、UUID 形狀 serno 與「更新日期：」標示皆相同；惟 news_serno() 限定 host www.npa.gov.tw 且 id=2139，本站為 www.cib.npa.gov.tw、id=1885，news_url() 亦寫死 NPA_BASE，須將 host 與 id 參數化方可沿用；CIB 每筆先列「發布日期：」再列「更新日期：」，現有更新日期正則不受影響
- 與警政署新聞重疊：3/15（破案快訊第 1 頁 15 筆中 3 筆標題亦出現在警政署 id=2139 第 1 頁；該 3 筆兩站 serno 完全相同，為同一筆資料同時刊於兩站）
- 實際抓取證據：https://www.cib.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8，3575 bytes（HTML 錯誤頁，無 robots 指令行）；https://www.cib.npa.gov.tw/ch/app/news/list?module=news&id=1885 — HTTP 200，text/html; charset=UTF-8，129188 bytes；https://www.npa.gov.tw/ch/app/news/list?module=news&id=2139 — HTTP 200，text/html; charset=UTF-8，150431 bytes
- 建議下一步：需 owner 決定：列表條目連結、日期標示與警政署新聞同構，npa_news.py 參數化 host/id 即可沿用；惟第 1 頁已有 3/15 與已同步警政署新聞重疊且 serno 跨站相同，接入前需先定 dedup 策略（external_id 應含站別前綴）；若接入，網站僅顯示標題、日期及官方連結，不儲存新聞內文

## 臺北市法規查詢系統 sitemap（laws.gov.taipei）探測結果
- 探測日期：2026-12-26
- 請求次數：3（GET https://laws.gov.taipei/robots.txt、GET https://www.laws.taipei.gov.tw/sitemap_law.xml（robots.txt 公告的第一個 Sitemap 網址，回 301）、GET https://laws.gov.taipei/sitemap_law.xml（前者的 redirect 目標）各 1 次，間隔 ≥1 秒；第一個 Sitemap 為 <urlset> 且成功，依探測規則不再抓 sitemap.xml）
- robots.txt：允許：HTTP 200，text/plain，493 bytes；User-agent: *，Allow: /；Disallow 10 條：/Law/LawDecision/{LawDecisionSearchContent,ContentExport,ContentPrint}、/Law/LawSearch/{LawExport,LawPrint}、/Law/Interpretation/{ContentExport,ContentPrint}、/Law/Judge、/lawsystem、/lawatt；Sitemap: https://www.laws.taipei.gov.tw/sitemap_law.xml、Sitemap: https://www.laws.taipei.gov.tw/sitemap.xml
- Sitemap 網址：https://laws.gov.taipei/sitemap_law.xml（robots.txt 第一條 Sitemap 行公告 https://www.laws.taipei.gov.tw/sitemap_law.xml，GET 該網址回 HTTP 301、Location: https://laws.gov.taipei/sitemap_law.xml；跟隨 redirect 後此 canonical 網址回 HTTP 200，text/xml，819134 bytes）
- 網址數：6449 筆 <loc>（根元素為 <urlset>，非 sitemapindex；每筆 <url> 含 <loc> 與 <lastmod>）
- 前三筆網址：1. https://www.laws.taipei.gov.tw/Law/LawSearch/LawInformation/FL000001；2. https://www.laws.taipei.gov.tw/Law/LawSearch/LawInformation/FL000002；3. https://www.laws.taipei.gov.tw/Law/LawSearch/LawInformation/FL000209
- 網址格式：https://www.laws.taipei.gov.tw/Law/LawSearch/LawInformation/<FL 代碼>（FL 後接 6 位數字，6449 筆全部同格式）
- 最新 lastmod：2024-07-08（全部 6449 筆 lastmod 皆為 2024-07-08）
- 授權：官方頁面未載明（robots.txt 與 sitemap_law.xml 皆無授權條款或資料開放宣告文字）
- 實際抓取證據：https://laws.gov.taipei/robots.txt — HTTP 200，text/plain，493 bytes；https://www.laws.taipei.gov.tw/sitemap_law.xml — HTTP 301，text/html; charset=UTF-8，162 bytes，Location: https://laws.gov.taipei/sitemap_law.xml；https://laws.gov.taipei/sitemap_law.xml — HTTP 200，text/xml，819134 bytes（Last-Modified: Mon, 08 Jul 2024）
- 建議下一步：需 owner 決定：公告的 sitemap 網址雖在 www 主機但 301 轉至 canonical 主機後可匿名取得，6449 筆 /Law/LawSearch/LawInformation/<FL 代碼> 提供全臺北市法規頁入口，不需經 403 首頁即可找到各法規頁（應含臺北市政府警察局主管法規，惟 sitemap 未標主管機關、逐筆對應未驗證）；lastmod 皆 2024-07-08 疑為批次重建日期；授權未載明，接進每日同步前需確認授權與機關篩選方式；若接入，網站僅顯示標題、日期、主管機關及官方連結，不顯示全文

## 警政署 OPEN DATA 資料集清單探測結果
- 探測日期：2026-12-31
- 請求次數：3（GET https://www.npa.gov.tw/robots.txt、GET https://www.npa.gov.tw/ch/app/data/list?module=wg051&id=2177、GET https://www.npa.gov.tw/ch/app/openData/data/list?module=wg051&mserno=0&type=json 各 1 次，間隔 ≥1 秒；未開啟 data.gov.tw 頁面、未下載資料集檔案）
- robots.txt：無 robots.txt：HTTP 200，Content-Type: text/html; charset=UTF-8，3563 bytes，回應為 HTML 錯誤頁（標題「錯誤訊息頁面」之 soft-404），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制，繼續後續請求
- 清單網址：https://www.npa.gov.tw/ch/app/data/list?module=wg051&id=2177（頁面標題「OPEN DATA-內政部警政署全球資訊網」，分頁顯示「頁數 1/9 共有135筆」）
- 輸出網址：https://www.npa.gov.tw/ch/app/openData/data/list?module=wg051&mserno=0&type=json（清單頁第一個 href 含「json」的連結，實際取得；同位置另有 type=xml 變體未請求）
- 資料集總數：100（JSON 輸出頂層 array 共 100 筆，dataClassName 皆為「OPEN DATA」、pubUnitName 皆為「警政署」，各筆 resources 含 data.gov.tw 資料集連結；清單頁分頁共 135 筆，輸出涵蓋前 100 筆）
- 資料集清單：內政部警政署打詐儀錶板打擊詐欺犯罪執行成效（https://data.gov.tw/dataset/172159）；112年傷亡道路交通事故資料（https://data.gov.tw/dataset/167905）；歷年重大交通事故地點資料（https://data.gov.tw/dataset/6132）；各縣(市)警察(分)局暨所屬分駐(派出)所地址資料（https://data.gov.tw/dataset/5958）；婦幼安全警示地點（https://data.gov.tw/dataset/6247）；測速執法設置點（https://data.gov.tw/dataset/7320）；拖吊保管場（https://data.gov.tw/dataset/7319）；各警察機關新聞發布（https://data.gov.tw/dataset/7505）；警察機關失物招領網路公告數位批次檔案（https://data.gov.tw/dataset/7317）；警察機關網路公告拾得人領取拾得物數位批次檔案（https://data.gov.tw/dataset/7318）；車輛竊盜、車牌失竊(含計程車)資料查詢（https://data.gov.tw/dataset/9365）；110聽語障人士簡訊及傳真報案專線（https://data.gov.tw/dataset/7916）；歷年酒駕肇事受傷及死亡件數、人數統計表（https://data.gov.tw/dataset/9018）；全國海嘯警報臺地址座標資訊（https://data.gov.tw/dataset/34102）；集會遊行資訊（https://data.gov.tw/dataset/11307）；歷史交通事故資料（https://data.gov.tw/dataset/12197）；即時交通事故資料(A1)(json格式)（https://data.gov.tw/dataset/57023）；即時交通事故資料(A2類)（https://data.gov.tw/dataset/13139）；測速執法點取締件數資料（https://data.gov.tw/dataset/13908）；犯罪資料統計數據（https://data.gov.tw/dataset/13166）；犯罪資料（https://data.gov.tw/dataset/14200）；失蹤人口查尋（https://data.gov.tw/dataset/14420）；國道公路固定式測速照相地點（https://data.gov.tw/dataset/13940）；警廣即時路況（https://data.gov.tw/dataset/15221）；國道公路警察局歷年交通事故百萬車公里統計（https://data.gov.tw/dataset/18400）；國道公路警察局歷年取締違規分析統計（https://data.gov.tw/dataset/18405）；內政部社區治安標竿社區名冊（https://data.gov.tw/dataset/19460）；歷年犯罪資料統計數據（https://data.gov.tw/dataset/24305）；警政署所屬機關暨其所屬單位地址資料（https://data.gov.tw/dataset/24419）；彰化縣警察局所屬各辦公處所核心及一般設施配置表（https://data.gov.tw/dataset/25335）；微電腦闖越平交道自動照相機設置地點（https://data.gov.tw/dataset/31908）；內政部警政署汽機車特定零組件加設防竊辨識碼之申請（https://data.gov.tw/dataset/11102）；內政部警政署保全業之申請（https://data.gov.tw/dataset/11099）；內政部警政署當舖業之申請（https://data.gov.tw/dataset/35528）；申請遷移警訊桿線須知及連絡電話（https://data.gov.tw/dataset/11103）；警察刑事紀錄證明申請文件及委託書範本（https://data.gov.tw/dataset/11104）；內政部警政署及所屬單位年度決算書（https://data.gov.tw/dataset/11106）；內政部警政署及所屬單位年度會計報告（https://data.gov.tw/dataset/11101）；內政部警政署信託基金預算書（https://data.gov.tw/dataset/11098）；內政部警政署信託基金決算書（https://data.gov.tw/dataset/11100）；
  內政部警政署及所屬單位年度預算（https://data.gov.tw/dataset/11896）；內政部警政署警察消防海巡移民空勤人員及協勤民力安全基金預算書（https://data.gov.tw/dataset/11966）；內政部警政署警察消防海巡移民空勤人員及協勤民力安全基金決算書（https://data.gov.tw/dataset/18797）；內政部警政署警察消防海巡移民空勤人員及協勤民力安全基金會計報告（https://data.gov.tw/dataset/18798）；165反詐騙諮詢專線－詐騙闢謠專區（https://data.gov.tw/dataset/38262）；舉發違反道路交通管理事件成果統計（https://data.gov.tw/dataset/39362）；
  申請進入山地管制區統計資料（https://data.gov.tw/dataset/41416）；各直轄市、縣市警察局義勇警察人數統計表（https://data.gov.tw/dataset/42545）；各直轄市、縣市警察局交通義勇警察人數統計表（https://data.gov.tw/dataset/42546）；全國各警察機關核發警察刑事紀錄證明文件統計表（https://data.gov.tw/dataset/42520）；青少年竊盜犯罪資料（https://data.gov.tw/dataset/42519）；內政部警政署及所屬辦理政策宣導相關廣告執行情形季報表（https://data.gov.tw/dataset/44834）；內政部警政署及所屬補助縣市政府、團體及個人之獎補助經費季報表（https://data.gov.tw/dataset/44839）；
  毒品犯罪資料（https://data.gov.tw/dataset/57268）；歷年申請進入山地管制區統計資料（https://data.gov.tw/dataset/57021）；即時交通事故資料(A1類)（https://data.gov.tw/dataset/12818）；即時交通事故資料(A2類)(json格式)（https://data.gov.tw/dataset/57024）；各級警察機關現有正式員額-性別統計表（https://data.gov.tw/dataset/81357）；各級警察機關現有正式員額-年齡統計表（https://data.gov.tw/dataset/81352）；各級警察機關現有正式員額-考試類別統計表（https://data.gov.tw/dataset/81356）；
  各級警察機關現有正式員額-教育程度別統計表（https://data.gov.tw/dataset/81355）；各級警察機關現有正式員額-年資別統計表（https://data.gov.tw/dataset/81354）；內政部警政署署長信箱統計資料（https://data.gov.tw/dataset/87496）；內政部警政署公務車輛統計資料（https://data.gov.tw/dataset/87494）；即時交通事故資料(A3類)（https://data.gov.tw/dataset/87495）；外籍人士在台犯罪資料（https://data.gov.tw/dataset/93938）；電信詐欺犯罪資料（https://data.gov.tw/dataset/98176）；
  國道公路警察局闖紅燈照相地點（https://data.gov.tw/dataset/100856）；國道公路警察局交流道區重點違規錄影地點（https://data.gov.tw/dataset/100855）；雪山隧道自動化科技執法系統設置地點（https://data.gov.tw/dataset/100857）；國道公路警察局交岔路口重點違規錄影地點（https://data.gov.tw/dataset/106636）；基隆港務警察總隊防空疏散避難設施（https://data.gov.tw/dataset/151669）；臺中港務警察總隊防空疏散避難設施（https://data.gov.tw/dataset/151668）；高雄港務警察總隊防空疏散避難設施（https://data.gov.tw/dataset/151666）；
  花蓮港務警察總隊防空疏散避難設施（https://data.gov.tw/dataset/151667）；內政部警政署信託基金會計報告（https://data.gov.tw/dataset/158846）；107年傷亡道路交通事故資料（https://data.gov.tw/dataset/158862）；108年傷亡道路交通事故資料（https://data.gov.tw/dataset/158863）；109年傷亡道路交通事故資料（https://data.gov.tw/dataset/158864）；110年傷亡道路交通事故資料（https://data.gov.tw/dataset/158865）；165反詐騙諮詢專線_假投資(博弈)網站（https://data.gov.tw/dataset/160055）；
  113年傷亡道路交通事故資料（https://data.gov.tw/dataset/172969）；鐵路警察局防空疏散避難設施（https://data.gov.tw/dataset/161586）；國道公路警察局防空疏散避難設施（https://data.gov.tw/dataset/161585）；航空警察局防空疏散避難設施（https://data.gov.tw/dataset/161584）；保安警察第二總隊防空疏散避難設施（https://data.gov.tw/dataset/161583）；111年傷亡道路交通事故資料（https://data.gov.tw/dataset/161199）；失蹤人口統計（https://data.gov.tw/dataset/176408）；現有警察人數性別統計（https://data.gov.tw/dataset/176409）；
  165反詐騙諮詢專線_遭停止解析涉詐網站（https://data.gov.tw/dataset/176455）；114年1-11月警察機關查獲違法經濟案件成果（https://data.gov.tw/dataset/176648）；114年1月-10月警察機關受理跟騷法案件概況（https://data.gov.tw/dataset/176649）；114年交通調查滿意度（https://data.gov.tw/dataset/176650）；114年1-9月警察機關查緝毒品概況（https://data.gov.tw/dataset/176651）；114年前3季外籍嫌疑犯概況（https://data.gov.tw/dataset/176652）；114年1-9月失蹤人口概況（https://data.gov.tw/dataset/176653）；
  114年1-8月交通執法（https://data.gov.tw/dataset/176654）；114年1-8月青少年犯罪概況（https://data.gov.tw/dataset/176655）；114年上半年「民眾對治安滿意度調查」摘要分析（https://data.gov.tw/dataset/176656）；114年第2季詐欺案件被害人（https://data.gov.tw/dataset/176657）
- 已接入：內政部警政署打詐儀錶板打擊詐欺犯罪執行成效（https://data.gov.tw/dataset/172159）已由 national/npa_fraud.py 每日同步；其餘 99 筆未接入
- 實際抓取證據：https://www.npa.gov.tw/robots.txt — HTTP 200，text/html; charset=UTF-8，3563 bytes（HTML 錯誤頁，無 robots 指令行）；https://www.npa.gov.tw/ch/app/data/list?module=wg051&id=2177 — HTTP 200，text/html; charset=UTF-8，123746 bytes；https://www.npa.gov.tw/ch/app/openData/data/list?module=wg051&mserno=0&type=json — HTTP 200，application/json; charset=UTF-8，41855 bytes
- 建議下一步：需 owner 決定：JSON 輸出一筆涵蓋前 100 筆資料集、含 subject 與 data.gov.tw 連結，建議優先探測對警察實務最有用的犯罪資料統計數據（dataset 13166）、電信詐欺犯罪資料（dataset 98176）、失蹤人口統計（dataset 176408）後再定接入；若接入，網站僅顯示標題、日期、摘要、120 字以內引文及官方連結

## 警政犯罪與失蹤人口統計資料集探測結果
- 探測日期：2027-01-02
- 請求次數：9（GET https://data.gov.tw/robots.txt 2 次（首次未留存內容，同狀態同內容）、GET https://data.gov.tw/api/v2/rest/dataset/24305、13166、176408 各 1 次、GET https://opdadm.moi.gov.tw/robots.txt 1 次、GET 三個資料集 ZIP 下載網址各 1 次；同一主機請求間隔 ≥1 秒；未登入、未執行 JavaScript、未 POST）
- robots.txt：data.gov.tw：允許：HTTP 200，text/plain; charset=utf-8，23 bytes，內容僅 User-agent: * 與 Allow: /，未禁止 /api/ 或 /dataset/ 路徑；opdadm.moi.gov.tw：無 robots.txt：HTTP 200，text/html，739 bytes，回應為「內政資料開放管理系統」SPA 的 index.html（soft-404），無 User-agent/Disallow/Allow 行，依 RFC 9309 視為無 robots.txt 即無限制
- 授權：政府資料開放授權條款-第1版（三資料集詮釋資料 license 欄位值皆為 "1"，依政府資料開放平臺資料集詮釋資料標準，代碼 1 即政府資料開放授權條款第 1 版）
- 實際抓取證據：https://data.gov.tw/robots.txt — HTTP 200，text/plain; charset=utf-8，23 bytes（請求 2 次皆同）；https://data.gov.tw/api/v2/rest/dataset/24305 — HTTP 200，application/json，2691 bytes；https://data.gov.tw/api/v2/rest/dataset/13166 — HTTP 200，application/json，2921 bytes；https://data.gov.tw/api/v2/rest/dataset/176408 — HTTP 200，application/json，2456 bytes；https://opdadm.moi.gov.tw/robots.txt — HTTP 200，text/html，739 bytes（SPA index.html，非 robots.txt 內容）；https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/618AFF0F-3D58-4FD3-818D-B8E279BCF436/resource/64E87E4B-0B89-48EA-A1EA-6DC270C89438/download — HTTP 200，application/x-zip-compressed，119473 bytes；https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/6D9C7F00-3E4C-4FC7-BEDB-28D70FF96FEE/resource/7291A312-3B33-4D15-8AB0-FD253093F2A3/download — HTTP 200，application/x-zip-compressed，7623891 bytes；https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/6DF57930-81CC-42D2-AFA6-F483A6B1B28B/resource/F69667EA-EFD6-4748-BA5F-95CB3AD9FD53/download — HTTP 200，application/x-zip-compressed，392839 bytes
- 資料集 24305：標題=歷年犯罪資料統計數據；更新頻率=每年（詮釋資料 Frequency=1、unittime=「年」；modifiedDate 2026-12-16）；下載網址=https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/618AFF0F-3D58-4FD3-818D-B8E279BCF436/resource/64E87E4B-0B89-48EA-A1EA-6DC270C89438/download；格式=ZIP（119473 bytes；內含 14 個 .ods 試算表與 file.csv、manifest.csv、schema-file.csv 三個 UTF-8 索引檔；ZIP 條目檔名為 Big5 編碼而非 UTF-8，ods 內容 XML 為 UTF-8）；欄位=案類別、強盜、搶奪、強制性交、汽車竊盜、住宅竊盜、毒品、機車竊盜（案類別欄下以「總 計」領起發生數、破獲數、破獲率三列）；筆數=最新檔 114年_CIBSR20220.ods 僅 Sheet2 一表 3 列數據列（發生數、破獲數、破獲率各 1 列涵蓋 7 案類）；期間=民國 101 年至 114 年（每年 1 檔，檔內標示「中華民國114年1月至114年12月」，年份為民國年）；地區=僅全國；範例=114年總計發生數：強盜130、搶奪118、強制性交79、汽車竊盜911、住宅竊盜5870、毒品47487、機車竊盜3838；紀錄對應=一筆紀錄＝民國年度＋案類：標題如「114年住宅竊盜」，期間取檔名與檔內標示之年度，穩定 external id 用 24305-年度-案類，14 年×7 案類約 98 筆（發生/破獲/破獲率為同一紀錄的三個數值）
- 資料集 13166：標題=犯罪資料統計數據；更新頻率=每 7 日（詮釋資料 Frequency=7、unittime=「日」；modifiedDate 2026-12-30；說明註明為每週初步統計異動檔，正式數字以年度刑案統計為準）；下載網址=https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/6D9C7F00-3E4C-4FC7-BEDB-28D70FF96FEE/resource/7291A312-3B33-4D15-8AB0-FD253093F2A3/download；格式=ZIP（7623891 bytes；內含 467 個週期 .ods 與 file.csv、manifest.csv、schema-file.csv 三個 UTF-8 索引檔；詮釋資料標示 resourceCharacterEncoding=其他；ZIP 條目檔名為 Big5 編碼而非 UTF-8，ods 內容 XML 為 UTF-8）；欄位=（分機關表「20192週」）機關別（首欄無標題）、全般刑案、暴力合計、故意殺人、強(海)盜、搶奪、擄人勒贖、強制性交、恐嚇取財、重傷害、竊盜合計、重大竊盜、普通竊盜、汽車竊盜、機車竊盜、其他刑案，每案類下分發生合計、當期發生、補報發生、破獲合計、破當期、破積案、補報破獲、破獲率（同檔另有全國「總表」「20220」「21375-住宅」等表）；筆數=每週 1 檔共 467 檔；最新檔（115年12月21日至115年12月27日資料.ods）「20192週」表 38 列數據列（總計＋37 個機關/縣市）；期間=民國 107 年 1 月 1 日至 115 年 12 月 27 日（週檔，檔名與檔內標示皆民國年）；地區=每列一機關或縣市（總計、六都、臺灣省各縣市、福建省金門縣連江縣、署所屬機關），臺中市寫作「臺中市」；範例=115年12月21日至27日臺中市：全般刑案發生合計1266、當期發生547、補報發生719、破獲合計962、破獲率12.80；紀錄對應=一筆紀錄＝週期間＋機關別＋案類：標題如「115年12月21日至27日臺中市全般刑案」，期間取檔名起訖日期，穩定 external id 用 13166-週起始日-機關-案類，467 週×38 機關×15 案類（約 26 萬筆，可只存縣市層級）
- 資料集 176408：標題=失蹤人口統計；更新頻率=每年（詮釋資料 Frequency=1、unittime=「年」；modifiedDate 2026-12-17）；下載網址=https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/6DF57930-81CC-42D2-AFA6-F483A6B1B28B/resource/F69667EA-EFD6-4748-BA5F-95CB3AD9FD53/download；格式=ZIP（392839 bytes；內含 1 個 .ods（right4_15_譯 失蹤人口.ods）與 file.csv、manifest.csv、schema-file.csv 三個 UTF-8 索引檔；ZIP 條目檔名為 Big5 編碼而非 UTF-8；ods 內有尋齡、原住民、歷年未尋及英文版等表）；欄位=（尋齡表，表頭三列：第一列組名、第二列性別、第三列發生數/查獲數）首欄年月別/機關別無標題，其後30欄實體順序：總計發生數、總計查獲數、男發生數、男查獲數、女發生數、女查獲數，再接幼童、兒童(含幼童)、少年、18-23歲成年、24歲以上成年(含老人)、老人6個年齡組，每組4欄依序為男發生數、男查獲數、女發生數、女查獲數（總計、男、女三組各佔2欄、直跨前兩列表頭列，無性別次層）；筆數=尋齡表資料列 415（年度列 31、每年度下機關/縣市列合計 264、月份列 120）；期間=民國 84 年至 114 年（年度列，年份為民國年），另有 105 年 1 月至 114 年 12 月之月份列；地區=每年度之下列 24 個機關/縣市（含總計、六都、臺灣省各縣市、福建省金門縣連江縣），臺中市寫作「臺中市」；範例=114年臺中市：總計發生2,963、查獲2,905（男發生1,650、女發生1,313）；紀錄對應=一筆紀錄＝年月別＋機關別：標題如「114年臺中市失蹤人口統計」，期間取列首欄之年度或年月，穩定 external id 用 176408-年月別-機關別，全國 31 年列＋120 月列＋264 機關列共約 415 筆
- 建議下一步：接進每日同步：先接 13166（犯罪資料統計數據）：三資料集中唯一含縣市分列的犯罪統計、每 7 日更新、「20192週」表列頭即含臺中市，已確認能力為每週初步統計（可回答「臺中市上週全般刑案或竊盜發生幾件」類問題）；年度總數問題尚需訂定當期發生與補報發生的彙計政策，且官方註明正式數字以年度刑案統計為準，接入時網站應標示為初步統計；24305 僅全國年度總計、176408 為失蹤人口，列為後續接入
