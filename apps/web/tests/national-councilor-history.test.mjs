import assert from "node:assert/strict";
import test from "node:test";

import { councilQaCouncilorSentence, COUNCILOR_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

test("councilor sentence lists councilors by count with their question dates", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "王明哲", event_date: "2026-05-20" },
    { id: 2, kind: "council_qa", proposer: "李大華", event_date: "2026-06-01" },
    { id: 3, kind: "council_qa", proposer: " 王明哲 ", event_date: "2026-06-03" },
    { id: 4, kind: "bill", proposer: "王明哲", event_date: "2026-07-01" },
    { id: 5, kind: "council_qa", proposer: "陳小美", event_date: null },
  ];
  assert.deepEqual(councilQaCouncilorSentence(records), {
    text: "依本頁質詢問答，提問議員與質詢日期：王明哲 2 筆（2026-06-03、2026-05-20）、李大華 1 筆（2026-06-01）、陳小美 1 筆（日期未標示）。" + COUNCILOR_NOTE,
    record_ids: [1, 2, 3, 5],
  });
});

test("councilor sentence dedupes dates and marks more than three dates", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "甲", event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", proposer: "甲", event_date: "2026-02-01" },
    { id: 3, kind: "council_qa", proposer: "甲", event_date: "2026-02-01" },
    { id: 4, kind: "council_qa", proposer: "甲", event_date: "2026-03-01" },
    { id: 5, kind: "council_qa", proposer: "甲", event_date: "2026-04-01" },
  ];
  const result = councilQaCouncilorSentence(records);
  assert.equal(result.text, "依本頁質詢問答，提問議員與質詢日期：甲 5 筆（2026-04-01、2026-03-01、2026-02-01等 4 個日期）。" + COUNCILOR_NOTE);
  assert.deepEqual(result.record_ids, [1, 2, 3, 4, 5]);
});

test("councilor sentence shows at most five councilors", () => {
  const names = ["甲", "乙", "丙", "丁", "戊", "己"];
  const records = names.map((proposer, index) => ({
    id: index + 1, kind: "council_qa", proposer, event_date: `2026-0${index + 1}-01`,
  }));
  const result = councilQaCouncilorSentence(records);
  assert.match(result.text, /等 6 位議員。/);
  assert.equal(result.record_ids.length, 5);
});

test("councilor sentence is null without usable council_qa proposers", () => {
  assert.equal(councilQaCouncilorSentence(null), null);
  assert.equal(councilQaCouncilorSentence([]), null);
  assert.equal(councilQaCouncilorSentence([{ id: 1, kind: "bill", proposer: "王明哲" }]), null);
  assert.equal(councilQaCouncilorSentence([
    { id: 1, kind: "council_qa", event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", proposer: "   ", event_date: "2026-01-02" },
  ]), null);
});
