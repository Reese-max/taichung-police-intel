import assert from "node:assert/strict";
import test from "node:test";
import { emptyResultHintSentence, EMPTY_COVERAGE_NOTE, LAW_ORDER_SUGGESTION, STATS_BULLETIN_SUGGESTION, UNCOVERED_LAW_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("LAW_ORDER_SUGGESTION points at the police law orders the site collects", () => {
  assert.equal(LAW_ORDER_SUGGESTION, "改問「警政署最近發布了哪些法規命令？」查看本站收錄的警政署法規命令與法規草案預告標題與日期");
  assert.ok(LAW_ORDER_SUGGESTION.includes("警政署最近發布了哪些法規命令？"));
});

test("emptyResultHintSentence suggests law orders for law questions", () => {
  assert.deepEqual(emptyResultHintSentence({}, "酒駕罰則是什麼"), {
    text: "可以改這樣問：寫出轄區（例如臺中市）、議員姓名或具體主題（例如酒駕、詐騙）；" + LAW_ORDER_SUGGESTION + "。" + UNCOVERED_LAW_NOTE + EMPTY_COVERAGE_NOTE,
    record_ids: [],
  });
});

test("emptyResultHintSentence suggests law orders for article-only phrasing", () => {
  const hint = emptyResultHintSentence({ q: "第35條" }, "道路交通管理處罰條例第35條");
  assert.ok(hint.text.startsWith("可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「第35條」）；" + LAW_ORDER_SUGGESTION + "。"));
});

test("emptyResultHintSentence puts the law suggestion before the stats suggestion", () => {
  assert.ok(emptyResultHintSentence({}, "法規與統計").text.includes(LAW_ORDER_SUGGESTION + "；" + STATS_BULLETIN_SUGGESTION));
});

test("emptyResultHintSentence skips the law suggestion when already filtering law kinds", () => {
  assert.ok(!emptyResultHintSentence({ kind: "police_law_order" }, "酒駕罰則是什麼").text.includes(LAW_ORDER_SUGGESTION));
  assert.ok(!emptyResultHintSentence({ kind: "police_law_draft" }, "酒駕罰則是什麼").text.includes(LAW_ORDER_SUGGESTION));
});

test("emptyResultHintSentence adds no law suggestion for non-law or missing questions", () => {
  assert.ok(!emptyResultHintSentence({ q: "詐騙" }, "臺中市交通改善").text.includes(LAW_ORDER_SUGGESTION));
  assert.ok(!emptyResultHintSentence({ q: "詐騙" }).text.includes(LAW_ORDER_SUGGESTION));
});
