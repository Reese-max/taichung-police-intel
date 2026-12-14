import assert from "node:assert/strict";
import test from "node:test";

import { councilQaTopicSentence, councilWrittenTopicSentence }
  from "../../../workers/query-gateway/src/national-forecast.js";

test("council_qa topic sentence appends the police reply after the basis title", () => {
  const result = councilQaTopicSentence([
    {
      id: 1, kind: "council_qa", title: "李大華議員問警察局：詐騙車手",
      event_date: "2026-06-01", authority: "臺中市政府警察局",
      outcome: "本局將持續加強查緝詐騙車手。",
    },
  ]);
  assert.equal(
    result.text.includes("最常見的「詐騙」最近一筆依據：2026-06-01「李大華議員問警察局：詐騙車手」，臺中市政府警察局答「本局將持續加強查緝詐騙車手。」。"),
    true);
});

test("council_qa topic sentence falls back to 警察局 as the answering authority", () => {
  const result = councilQaTopicSentence([
    {
      id: 1, kind: "council_qa", title: "李大華議員問警察局：詐騙車手",
      event_date: "2026-06-01", outcome: "本局將持續加強查緝詐騙車手。",
    },
  ]);
  assert.equal(result.text.includes("，警察局答「本局將持續加強查緝詐騙車手。」。"), true);
});

test("council_qa topic sentence clips the police reply at 120 chars", () => {
  const result = councilQaTopicSentence([
    {
      id: 1, kind: "council_qa", title: "李大華議員問警察局：詐騙車手",
      event_date: "2026-06-01", outcome: "甲".repeat(130),
    },
  ]);
  assert.equal(result.text.includes(`答「${"甲".repeat(120)}…」`), true);
});

test("council_qa topic sentence appends the reply to an undated basis", () => {
  const result = councilQaTopicSentence([
    {
      id: 7, kind: "council_qa", title: "陳小美議員問警察局：監視器故障",
      event_date: null, outcome: "已報修",
    },
  ]);
  assert.equal(
    result.text.includes("最常見的「監視器」依據：「陳小美議員問警察局：監視器故障」（日期未標示），警察局答「已報修」。"),
    true);
});

test("council_qa topic sentence omits the reply when the outcome is blank", () => {
  const result = councilQaTopicSentence([
    {
      id: 1, kind: "council_qa", title: "李大華議員問警察局：詐騙車手",
      event_date: "2026-06-01", outcome: "   ",
    },
  ]);
  assert.equal(result.text.includes("答「"), false);
});

test("council_qa topic sentence keeps a 50-char basis title whole", () => {
  const title = "丙議員問警察局：" + "詐".repeat(40) + "詐騙";
  const result = councilQaTopicSentence([
    { id: 1, kind: "council_qa", title, event_date: "2026-01-01" },
  ]);
  assert.equal(result.text.includes(`「${title}」`), true);
});

test("council written topic sentence keeps a 58-char basis title whole", () => {
  const title = "建請加強詐騙宣導" + "說明".repeat(25);
  const result = councilWrittenTopicSentence([
    { id: 3, kind: "council_written_interpellation", title, event_date: "2026-05-10" },
  ]);
  assert.equal(result.text.includes(`「${title}」`), true);
  assert.equal(result.text.includes("…"), false);
});
