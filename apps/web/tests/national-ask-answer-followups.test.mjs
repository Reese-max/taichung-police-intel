import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, FOLLOWUP_PHRASES, FOLLOWUP_NOTE }
  from "../../../workers/query-gateway/src/national-answer.js";

const RECORDS = [
  { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "王明哲議員問警察局：監視器何時補齊", event_date: "2026-05-20", proposer: "王明哲", authority: "警察局吳局長敬田", outcome: "本局將於年底前完成，會後 提供書面資料" },
  { id: 2, kind: "council_qa", jurisdiction: "臺中市", title: "李大華議員問警察局：詐騙", event_date: "2026-06-01", proposer: "李大華", authority: null, outcome: "已成立專案小組" },
  { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: "張議員問警察局：路燈", proposer: "", authority: "", outcome: "將送市府研究辦理" },
  { id: 4, kind: "bill", jurisdiction: "臺中市", title: "路燈案", event_date: "2026-07-01", outcome: "送市府研究辦理" },
];

test("buildAskAnswer lists council_qa answers containing follow-up commitments", () => {
  const answer = buildAskAnswer(RECORDS, { total: 4, asks_interpellation: true, filters: {} });
  const sentence = answer.sentences.find(entry => entry.text.startsWith("答復中含會後追蹤承諾"));
  assert.deepEqual(sentence, {
    text: "答復中含會後追蹤承諾的 2 筆（依日期由新到舊列前 2 筆）："
      + "2026-05-20 王明哲議員問，警察局吳局長敬田答「本局將於年底前完成，會後 提供書面資料」（承諾用語：會後提供、書面資料）；"
      + "日期未標示 警察局答「將送市府研究辦理」（承諾用語：送市府研究、研究辦理）。"
      + FOLLOWUP_NOTE,
    record_ids: [1, 3],
  });
});

test("buildAskAnswer shows only the first 3 follow-up records", () => {
  const records = [
    { id: 1, kind: "council_qa", jurisdiction: "臺中市", title: "甲", event_date: "2026-01-01", outcome: "會後提供資料" },
    { id: 2, kind: "council_qa", jurisdiction: "臺中市", title: "乙", event_date: "2026-03-01", outcome: "會後提供資料" },
    { id: 3, kind: "council_qa", jurisdiction: "臺中市", title: "丙", event_date: "2026-02-01", outcome: "會後提供資料" },
    { id: 4, kind: "council_qa", jurisdiction: "臺中市", title: "丁", event_date: "2026-04-01", outcome: "會後提供資料" },
  ];
  const answer = buildAskAnswer(records, { total: 4, asks_interpellation: true, filters: {} });
  const sentence = answer.sentences.find(entry => entry.text.startsWith("答復中含會後追蹤承諾"));
  assert.ok(sentence.text.startsWith("答復中含會後追蹤承諾的 4 筆（依日期由新到舊列前 3 筆）："));
  assert.deepEqual(sentence.record_ids, [4, 2, 3]);
});

test("buildAskAnswer pushes no follow-up sentence when nothing matches", () => {
  const answer = buildAskAnswer([RECORDS[1]], { total: 1, asks_interpellation: true, filters: {} });
  assert.ok(answer.sentences.every(sentence => !sentence.text.startsWith("答復中含會後追蹤承諾")));
});

test("buildAskAnswer keeps the as_of sentence last", () => {
  const records = RECORDS.map(record => ({ ...record, fetched_at: "2026-06-02T00:00:00Z" }));
  const answer = buildAskAnswer(records, { total: 4, asks_interpellation: true, filters: {} });
  assert.ok(answer.sentences.at(-1).text.startsWith("這些紀錄最近一次同步於"));
  assert.ok(answer.sentences.at(-2).text.startsWith("答復中含會後追蹤承諾"));
});

test("FOLLOWUP_PHRASES is frozen and its first ten entries mirror national/followup.py", () => {
  assert.ok(Object.isFrozen(FOLLOWUP_PHRASES));
  assert.equal(FOLLOWUP_PHRASES.length, 16);
  assert.equal(FOLLOWUP_PHRASES[0], "會後提供");
  assert.equal(FOLLOWUP_PHRASES.at(-1), "另行提供");
});
