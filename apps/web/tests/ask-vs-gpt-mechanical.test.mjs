import assert from "node:assert/strict";
import test from "node:test";

const { questionDateWindow, checkSiteRecords } = await import(new URL("../../../eval/ask-vs-gpt/mechanical.mjs", import.meta.url));

const now = new Date("2026-12-07T02:00:00Z");

test("questionDateWindow extracts Taipei date windows from time phrases", () => {
  assert.deepEqual(questionDateWindow("臺中市議會今年總共有幾件跟詐騙有關的提案？", now), { from: "2026-01-01", to: "2026-12-07", phrase: "今年" });
  assert.deepEqual(questionDateWindow("高雄市議會最近對詐騙有什麼提案？", now), { from: "2025-12-07", to: "2026-12-07", phrase: "最近" });
  assert.deepEqual(questionDateWindow("臺北市議會近三個月有哪些交通安全的提案？", now), { from: "2026-09-08", to: "2026-12-07", phrase: "近三個月" });
  assert.deepEqual(questionDateWindow("近半年的提案", now), { from: "2026-06-07", to: "2026-12-07", phrase: "近半年" });
  assert.deepEqual(questionDateWindow("過去兩週的質詢", now), { from: "2026-11-23", to: "2026-12-07", phrase: "過去兩週" });
  assert.deepEqual(questionDateWindow("新竹市議會對電動自行車有什麼提案？", now), null);
  assert.deepEqual(questionDateWindow("今年", new Date("2026-12-31T17:00:00Z")), { from: "2027-01-01", to: "2027-01-01", phrase: "今年" });
});

const w = { from: "2026-01-01", to: "2026-12-07" };
const mixed = [
  { id: 1, official_url: "https://a.gov.tw/1", event_date: "2026-11-01" },
  { id: 2, official_url: "https://a.gov.tw/2", event_date: "2020-01-01" },
  { id: 3, official_url: "https://a.gov.tw/3", event_date: null },
];

test("checkSiteRecords classifies records against the window", () => {
  assert.deepEqual(checkSiteRecords(mixed, w), { cited: 3, missing_id: 0, bad_url: 0, in_window: 1, out_of_window: 1, undated: 1, date_check: "fail", fabricated: false });
});

test("checkSiteRecords treats window bounds as inclusive", () => {
  const r = checkSiteRecords([
    { id: 5, official_url: "https://a.gov.tw/5", event_date: "2026-01-01T00:00:00Z" },
    { id: 6, official_url: "https://a.gov.tw/6", event_date: "2026-12-07" },
  ], w);
  assert.equal(r.date_check, "pass");
  assert.equal(r.in_window, 2);
});

test("checkSiteRecords with null window skips the date check", () => {
  const r = checkSiteRecords(mixed, null);
  assert.equal(r.in_window, 0);
  assert.equal(r.out_of_window, 0);
  assert.equal(r.undated, 0);
  assert.equal(r.date_check, "not_applicable");
});

test("checkSiteRecords handles empty and non-array records", () => {
  assert.deepEqual(checkSiteRecords([], w), { cited: 0, missing_id: 0, bad_url: 0, in_window: 0, out_of_window: 0, undated: 0, date_check: "no_records", fabricated: false });
  assert.equal(checkSiteRecords(undefined, null).cited, 0);
});

test("checkSiteRecords flags fabricated ids and urls", () => {
  const r = checkSiteRecords([
    { id: "4", official_url: "http://a.gov.tw/4", event_date: "2026-05-01" },
    { id: 7, official_url: "https://", event_date: "2026-05-01" },
  ], w);
  assert.equal(r.missing_id, 1);
  assert.equal(r.bad_url, 2);
  assert.equal(r.fabricated, true);
});
