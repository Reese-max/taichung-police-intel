import assert from "node:assert/strict";
import test from "node:test";

import { councilQaRepeatSentence, REPEAT_NOTE, COUNCIL_QA_SENTENCE_PREFIXES } from "../../../workers/query-gateway/src/national-forecast.js";

test("repeat sentence lists councilors who asked the same police term on different dates", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：詐騙案件增加", event_date: "2026-03-01" },
    { id: 2, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：詐騙宣導成效", event_date: "2026-06-01" },
    { id: 3, kind: "council_qa", proposer: " 王明哲 ", title: "王明哲議員問警察局：詐騙集團", event_date: "2026-06-01" },
    { id: 4, kind: "council_qa", proposer: "李大華", title: "李大華議員問警察局：監視器故障", event_date: "2026-02-01" },
    { id: 5, kind: "council_qa", proposer: "李大華", title: "李大華議員問警察局：監視器增設", event_date: "2026-09-01" },
    { id: 6, kind: "council_qa", proposer: "陳小美", title: "陳小美議員問警察局：酒駕", event_date: "2026-01-01" },
    { id: 7, kind: "bill", proposer: "陳小美", title: "酒駕", event_date: "2026-05-01" },
  ];
  assert.deepEqual(councilQaRepeatSentence(records), {
    text: "依本頁質詢問答，同一議員在不同日期重複問的警政詞：李大華問「監視器」2 次（2026-09-01、2026-02-01）、王明哲問「詐騙」2 次（2026-06-01、2026-03-01）。" + REPEAT_NOTE,
    record_ids: [1, 2, 3, 4, 5],
  });
});

test("repeat sentence shows at most three groups and marks more than three dates", () => {
  const records = [
    { id: 1, kind: "council_qa", proposer: "甲", title: "甲議員問警察局：詐騙宣導", event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", proposer: "甲", title: "甲議員問警察局：詐騙宣導", event_date: "2026-02-01" },
    { id: 3, kind: "council_qa", proposer: "甲", title: "甲議員問警察局：詐騙宣導", event_date: "2026-03-01" },
    { id: 4, kind: "council_qa", proposer: "甲", title: "甲議員問警察局：詐騙宣導", event_date: "2026-04-01" },
    { id: 5, kind: "council_qa", proposer: "乙", title: "乙議員問警察局：毒品防制", event_date: "2026-05-01" },
    { id: 6, kind: "council_qa", proposer: "乙", title: "乙議員問警察局：毒品防制", event_date: "2026-06-01" },
    { id: 7, kind: "council_qa", proposer: "丙", title: "丙議員問警察局：酒駕取締", event_date: "2026-05-01" },
    { id: 8, kind: "council_qa", proposer: "丙", title: "丙議員問警察局：酒駕取締", event_date: "2026-07-01" },
    { id: 9, kind: "council_qa", proposer: "丁", title: "丁議員問警察局：監視器", event_date: "2026-01-01" },
    { id: 10, kind: "council_qa", proposer: "丁", title: "丁議員問警察局：監視器", event_date: "2026-02-01" },
  ];
  const result = councilQaRepeatSentence(records);
  assert.match(result.text, /等 4 個日期/);
  assert.match(result.text, /等 4 組。/);
  assert.deepEqual(result.record_ids, [1, 2, 3, 4, 5, 6, 7, 8]);
});

test("repeat sentence is null without repeated dates for the same term", () => {
  assert.equal(councilQaRepeatSentence(null), null);
  assert.equal(councilQaRepeatSentence([]), null);
  assert.equal(councilQaRepeatSentence([
    { id: 1, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：詐騙", event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：詐騙集團", event_date: "2026-01-01" },
  ]), null);
  assert.equal(councilQaRepeatSentence([
    { id: 1, kind: "council_qa", title: "王明哲議員問警察局：詐騙", event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", proposer: "   ", title: "王明哲議員問警察局：詐騙", event_date: "2026-02-01" },
  ]), null);
  assert.equal(councilQaRepeatSentence([
    { id: 1, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：詐騙", event_date: null },
    { id: 2, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：詐騙", event_date: "未標示" },
  ]), null);
});

test("repeat sentence ignores the police term in the title prefix", () => {
  assert.equal(councilQaRepeatSentence([
    { id: 1, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：一般預算案", event_date: "2026-01-01" },
    { id: 2, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：一般預算案", event_date: "2026-02-01" },
  ]), null);
});

test("repeat prefix precedes the bill referral prefix at the end of the list", () => {
  assert.equal(COUNCIL_QA_SENTENCE_PREFIXES.length, 7);
  assert.equal(COUNCIL_QA_SENTENCE_PREFIXES[5], "依本頁質詢問答，同一議員在不同日期重複問的警政詞：");
  assert.equal(COUNCIL_QA_SENTENCE_PREFIXES[6], "決議送市府研究辦理的議案");
});
