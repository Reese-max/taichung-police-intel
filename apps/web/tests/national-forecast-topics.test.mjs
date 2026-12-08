import assert from "node:assert/strict";
import test from "node:test";

import { councilQaTopicSentence, FORECAST_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

test("council_qa topic sentence ranks terms by count with latest dates", () => {
  const records = [
    { id: 1, kind: "council_qa", title: "王明哲議員問警察局：詐騙案件增加怎麼辦", event_date: "2026-05-20" },
    { id: 2, kind: "council_qa", title: "李大華議員問警察局：詐騙車手與毒品", event_date: "2026-06-01" },
    { id: 3, kind: "council_qa", title: "陳小美議員問警察局：監視器故障", event_date: null },
    { id: 4, kind: "bill", title: "詐騙防制自治條例", event_date: "2026-07-01" },
  ];
  assert.deepEqual(councilQaTopicSentence(records), {
    text: "依本頁質詢問答排序，議員較常問警察局的警政詞：詐騙 2 筆（最近 2026-06-01）、毒品 1 筆（最近 2026-06-01）、監視器 1 筆。最常見的「詐騙」最近一筆依據：2026-06-01「李大華議員問警察局：詐騙車手與毒品」。" + FORECAST_NOTE,
    record_ids: [1, 2, 3],
  });
});

test("council_qa topic sentence ignores the title prefix", () => {
  assert.equal(councilQaTopicSentence([
    { id: 1, kind: "council_qa", title: "王明哲議員問警察局：公園路燈" },
  ]), null);
});

test("council_qa topic sentence is null without council_qa records", () => {
  assert.equal(councilQaTopicSentence([{ id: 1, kind: "bill", title: "詐騙防制" }]), null);
  assert.equal(councilQaTopicSentence(null), null);
});

test("council_qa topic sentence caps the list at three terms", () => {
  const result = councilQaTopicSentence([
    { id: 1, kind: "council_qa", title: "甲議員問警察局：詐騙毒品酒駕竊盜", event_date: "2026-01-02" },
  ]);
  assert.equal(result.text.startsWith(
    "依本頁質詢問答排序，議員較常問警察局的警政詞：詐騙 1 筆（最近 2026-01-02）、毒品 1 筆（最近 2026-01-02）、酒駕 1 筆（最近 2026-01-02）等 4 個詞。"
  ), true);
  assert.deepEqual(result.record_ids, [1]);
});
