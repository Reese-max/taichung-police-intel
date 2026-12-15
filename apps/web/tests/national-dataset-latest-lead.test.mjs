import { test } from "node:test";
import assert from "node:assert/strict";
import { datasetLatestLeadSentence, applyOfficialLatestLead } from "../../../workers/query-gateway/src/national-official-lead.js";

const datasetRecords = [
  { id: 1, kind: "dataset", title: "內政部警政署歷年重大交通事故地點資料", authority: "內政部警政署", case_number: "每月", event_date: "2026-10-01" },
  { id: 2, kind: "dataset", title: "臺中市酒駕取締資料", authority: "臺中市政府警察局", case_number: "", event_date: "2026-11-01T00:00:00Z" },
  { id: 3, kind: "dataset", title: "不定期資料", authority: "", case_number: "不定期", event_date: null },
  { id: 4, kind: "dataset", title: "交通資料", event_date: "2026-09-01" },
];

test("dataset latest lead sorts dated desc then undated, shows authority and update frequency", () => {
  assert.deepEqual(datasetLatestLeadSentence(datasetRecords), {
    text: "本頁有 4 筆開放資料集，依詮釋資料更新時間由新到舊列前 3 筆：2026-11-01「臺中市酒駕取締資料」（臺中市政府警察局）；2026-10-01「內政部警政署歷年重大交通事故地點資料」（內政部警政署，更新頻率 每月）；2026-09-01「交通資料」。",
    record_ids: [2, 1, 4],
  });
});

test("dataset latest lead marks undated records as 日期未標示 after dated ones", () => {
  assert.deepEqual(datasetLatestLeadSentence([datasetRecords[2]]), {
    text: "本頁有 1 筆開放資料集，依詮釋資料更新時間由新到舊列前 1 筆：日期未標示「不定期資料」（更新頻率 不定期）。",
    record_ids: [3],
  });
});

test("dataset latest lead strips 「」 and truncates a 45-character title to 39 plus ellipsis", () => {
  const inner = "一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五六七八九十一二三四五";
  assert.equal(Array.from(inner).length, 45);
  const lead = datasetLatestLeadSentence([{ id: 7, kind: "dataset", title: `「${inner}」`, event_date: "2026-12-01" }]);
  const shown = Array.from(inner).slice(0, 39).join("") + "…";
  assert.deepEqual(lead, { text: `本頁有 1 筆開放資料集，依詮釋資料更新時間由新到舊列前 1 筆：2026-12-01「${shown}」。`, record_ids: [7] });
});

test("dataset latest lead dedupes by id keeping the first occurrence", () => {
  const lead = datasetLatestLeadSentence([
    { id: 1, kind: "dataset", title: "第一筆", event_date: "2026-10-01" },
    { id: 1, kind: "dataset", title: "重複", event_date: "2026-12-01" },
  ]);
  assert.equal(lead.record_ids.length, 1);
  assert.deepEqual(lead.record_ids, [1]);
  assert.ok(lead.text.includes("第一筆"));
  assert.ok(!lead.text.includes("重複"));
  assert.ok(lead.text.startsWith("本頁有 1 筆開放資料集"));
});

test("dataset latest lead returns null for ineligible input", () => {
  assert.equal(datasetLatestLeadSentence(null), null);
  assert.equal(datasetLatestLeadSentence("records"), null);
  assert.equal(datasetLatestLeadSentence([]), null);
  assert.equal(datasetLatestLeadSentence([{ id: 1, kind: "council_qa", title: "質詢", event_date: "2026-12-09" }]), null);
  assert.equal(datasetLatestLeadSentence([{ id: 1, kind: "dataset", title: "  ", event_date: "2026-12-09" }]), null);
  assert.equal(datasetLatestLeadSentence([{ id: "1", kind: "dataset", title: "資料", event_date: "2026-12-09" }]), null);
});

test("applyOfficialLatestLead falls back to the dataset lead when no official kind matches", () => {
  const tail = { text: "其他", record_ids: [1] };
  const sentences = [{ text: "相關紀錄包括「x」。", record_ids: [1] }, tail];
  const result = applyOfficialLatestLead(sentences, datasetRecords);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], {
    text: "本頁有 4 筆開放資料集，依詮釋資料更新時間由新到舊列前 3 筆：2026-11-01「臺中市酒駕取締資料」（臺中市政府警察局）；2026-10-01「內政部警政署歷年重大交通事故地點資料」（內政部警政署，更新頻率 每月）；2026-09-01「交通資料」。",
    record_ids: [2, 1, 4],
  });
  assert.strictEqual(result[1], tail);
});

test("applyOfficialLatestLead prefers the official lead on mixed pages", () => {
  const sentences = [{ text: "相關紀錄包括「x」。" }];
  const result = applyOfficialLatestLead(sentences, [
    { id: 5, kind: "police_law_order", title: "辦法", event_date: "2026-12-01" },
    { id: 1, kind: "dataset", title: "資料", event_date: "2026-12-05" },
  ]);
  assert.ok(result[0].text.startsWith("本頁日期最新的官方紀錄："));
});

test("applyOfficialLatestLead preserves unmatched input by identity", () => {
  const other = [{ text: "本頁有 3 筆議會質詢問答。", record_ids: [1] }, { text: "其他" }];
  assert.strictEqual(applyOfficialLatestLead(other, datasetRecords), other);
});
