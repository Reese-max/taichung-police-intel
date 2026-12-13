import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { councilQaRepeatSentence, REPEAT_PREFIX, REPEAT_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：詐騙案件增加", event_date: "2026-03-01", case_number: "第4屆第7次定期會 業務質詢" },
  { id: 2, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：詐騙宣導成效", event_date: "2026-06-01", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 3, kind: "council_qa", proposer: "李大華", title: "李大華議員問警察局：監視器故障", event_date: "2026-02-01", case_number: "第4屆第7次定期會 業務質詢" },
  { id: 4, kind: "council_qa", proposer: "李大華", title: "李大華議員問警察局：監視器增設", event_date: "2026-09-01", case_number: "第4屆第8次定期會 業務質詢" },
  { id: 5, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：酒駕取締", event_date: "2026-04-01", case_number: "第4屆第7次定期會 市政總質詢" },
  { id: 6, kind: "council_qa", proposer: "王明哲", title: "王明哲議員問警察局：酒駕宣導", event_date: "2026-08-01", case_number: "第4屆第8次定期會 市政總質詢" },
  { id: 7, kind: "council_qa", proposer: "陳小美", title: "陳小美議員問警察局：毒品", event_date: "2026-05-01", case_number: "第4屆第8次定期會 業務質詢" },
];

test("repeat sentence limits the pool to the named councilor", () => {
  assert.deepEqual(councilQaRepeatSentence(records, { councilor: "王明哲" }), {
    text: REPEAT_PREFIX + "（只計王明哲議員的 4 筆）王明哲問「酒駕」2 次（2026-08-01、2026-04-01）、王明哲問「詐騙」2 次（2026-06-01、2026-03-01）。" + REPEAT_NOTE,
    record_ids: [1, 2, 5, 6],
  });
});

test("repeat sentence combines councilor and meeting-type scoping", () => {
  assert.deepEqual(councilQaRepeatSentence(records, { councilor: "王明哲", meetingType: "業務質詢" }), {
    text: REPEAT_PREFIX + "（只計王明哲議員、案號含「業務質詢」的 2 筆）王明哲問「詐騙」2 次（2026-06-01、2026-03-01）。" + REPEAT_NOTE,
    record_ids: [1, 2],
  });
});

test("repeat sentence keeps the councilor scope when the meeting type has no repeat", () => {
  assert.deepEqual(councilQaRepeatSentence(records, { councilor: "王明哲", meetingType: "工作報告" }), {
    text: REPEAT_PREFIX + "（只計王明哲議員的 4 筆）王明哲問「酒駕」2 次（2026-08-01、2026-04-01）、王明哲問「詐騙」2 次（2026-06-01、2026-03-01）。" + REPEAT_NOTE,
    record_ids: [1, 2, 5, 6],
  });
});

test("repeat sentence stays unscoped without a usable councilor", () => {
  const expected = {
    text: REPEAT_PREFIX + "李大華問「監視器」2 次（2026-09-01、2026-02-01）、王明哲問「酒駕」2 次（2026-08-01、2026-04-01）、王明哲問「詐騙」2 次（2026-06-01、2026-03-01）。" + REPEAT_NOTE,
    record_ids: [1, 2, 3, 4, 5, 6],
  };
  for (const options of [undefined, {}, { councilor: "" }, { councilor: null }, { councilor: "陳一二" }, { councilor: "陳小美" }]) {
    assert.deepEqual(councilQaRepeatSentence(records, options), expected);
  }
});

test("ask handler passes the asked councilor to the repeat sentence", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaRepeatSentence(result.records, { meetingType: meetingTypeFromQuestion(question), councilor: councilorName })"));
});
