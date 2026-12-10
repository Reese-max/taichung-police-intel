import assert from "node:assert/strict";
import test from "node:test";
import { emptyResultHintSentence, STATS_BULLETIN_SUGGESTION, UNCOVERED_STATS_NOTE, EMPTY_COVERAGE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("emptyResultHintSentence suggests asking for stats bulletins when a statistics question finds nothing", () => {
  const result = emptyResultHintSentence({}, "去年詐騙統計");
  assert.equal(result.text,
    "可以改這樣問：寫出轄區（例如臺中市）、議員姓名或具體主題（例如酒駕、詐騙）；" + STATS_BULLETIN_SUGGESTION + "。" + UNCOVERED_STATS_NOTE + EMPTY_COVERAGE_NOTE);
  assert.deepEqual(result.record_ids, []);
});

test("emptyResultHintSentence appends the stats bulletin suggestion after filter suggestions", () => {
  assert.equal(emptyResultHintSentence({ q: "竊盜", jurisdiction: "臺中市" }, "臺中市竊盜犯罪率").text,
    "可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「竊盜」）；拿掉轄區「臺中市」改查全國；" + STATS_BULLETIN_SUGGESTION + "。" + UNCOVERED_STATS_NOTE + EMPTY_COVERAGE_NOTE);
});

test("emptyResultHintSentence does not suggest stats bulletins when already asking for them", () => {
  const { text } = emptyResultHintSentence({ kind: "stats_bulletin" }, "警政署最近的警政統計通報有哪些？");
  assert.ok(!text.includes(STATS_BULLETIN_SUGGESTION));
});

test("emptyResultHintSentence does not suggest stats bulletins for non-statistics or missing questions", () => {
  assert.ok(!emptyResultHintSentence({ q: "詐騙" }, "臺中市交通改善").text.includes(STATS_BULLETIN_SUGGESTION));
  assert.ok(!emptyResultHintSentence({ q: "詐騙" }).text.includes(STATS_BULLETIN_SUGGESTION));
});
