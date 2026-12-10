import assert from "node:assert/strict";
import test from "node:test";
import { emptyResultHintSentence, PRESS_RELEASE_KIND_SUGGESTION, STATS_BULLETIN_KIND_SUGGESTION, EMPTY_COVERAGE_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("emptyResultHintSentence suggests dropping the press release kind limit", () => {
  assert.deepEqual(emptyResultHintSentence({ kind: "police_press_release" }, "警政署最近的新聞稿"),
    { text: "可以改這樣問：" + PRESS_RELEASE_KIND_SUGGESTION + "。" + EMPTY_COVERAGE_NOTE, record_ids: [] });
});

test("emptyResultHintSentence appends the press release kind suggestion after keyword suggestions", () => {
  assert.equal(emptyResultHintSentence({ q: "詐騙", kind: "police_press_release" }, "警政署詐騙新聞稿").text,
    "可以改這樣問：換較短的關鍵字或同義詞（原關鍵字「詐騙」）；" + PRESS_RELEASE_KIND_SUGGESTION + "。" + EMPTY_COVERAGE_NOTE);
});

test("emptyResultHintSentence suggests dropping the stats bulletin kind limit", () => {
  const { text } = emptyResultHintSentence({ kind: "stats_bulletin" }, "警政署最近的警政統計通報有哪些？");
  assert.ok(text.includes(STATS_BULLETIN_KIND_SUGGESTION));
  assert.ok(!text.includes(PRESS_RELEASE_KIND_SUGGESTION));
});

test("emptyResultHintSentence adds no kind suggestion without a press release or stats bulletin kind", () => {
  const withoutKind = emptyResultHintSentence({ q: "酒駕" }, "酒駕").text;
  assert.ok(!withoutKind.includes(PRESS_RELEASE_KIND_SUGGESTION));
  assert.ok(!withoutKind.includes(STATS_BULLETIN_KIND_SUGGESTION));
  const otherKind = emptyResultHintSentence({ q: "酒駕", kind: "other" }, "酒駕").text;
  assert.ok(!otherKind.includes(PRESS_RELEASE_KIND_SUGGESTION));
  assert.ok(!otherKind.includes(STATS_BULLETIN_KIND_SUGGESTION));
});
