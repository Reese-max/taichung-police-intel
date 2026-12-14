import assert from "node:assert/strict";
import test from "node:test";

import { councilQaTopicSentence, FORECAST_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

test("council_qa topic sentence quotes the newest dated record behind the top term", () => {
  const result = councilQaTopicSentence([
    { id: 1, kind: "council_qa", title: "王明哲議員問警察局：詐騙案件增加怎麼辦", event_date: "2026-05-20" },
    { id: 2, kind: "council_qa", title: "李大華議員問警察局：詐騙車手與毒品", event_date: "2026-06-01" },
  ]);
  assert.equal(
    result.text.includes("最常見的「詐騙」最近一筆依據：2026-06-01「李大華議員問警察局：詐騙車手與毒品」。"),
    true);
  assert.equal(result.text.endsWith(FORECAST_NOTE), true);
});

test("council_qa topic sentence marks an undated basis record", () => {
  assert.deepEqual(councilQaTopicSentence([
    { id: 7, kind: "council_qa", title: "陳小美議員問警察局：監視器故障", event_date: null },
  ]), {
    text: "依本頁質詢問答排序，議員較常問警察局的警政詞：監視器 1 筆。最常見的「監視器」依據：「陳小美議員問警察局：監視器故障」（日期未標示）。" + FORECAST_NOTE,
    record_ids: [7],
  });
});

test("council_qa topic sentence breaks basis date ties by input order", () => {
  const result = councilQaTopicSentence([
    { id: 10, kind: "council_qa", title: "甲議員問警察局：詐騙一", event_date: "2026-03-01" },
    { id: 11, kind: "council_qa", title: "乙議員問警察局：詐騙二", event_date: "2026-03-01" },
  ]);
  assert.equal(result.text.includes("最常見的「詐騙」最近一筆依據：2026-03-01「甲議員問警察局：詐騙一」。"), true);
});

test("council_qa topic sentence clips a long basis title at 120 chars", () => {
  const title = "丙議員問警察局：" + "詐".repeat(120) + "詐騙";
  const result = councilQaTopicSentence([
    { id: 1, kind: "council_qa", title, event_date: "2026-01-01" },
  ]);
  assert.equal(result.text.includes(`「${title.slice(0, 120)}…」`), true);
});
