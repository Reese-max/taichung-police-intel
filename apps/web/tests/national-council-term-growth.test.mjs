import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { TERM_GROWTH_PREFIX, TERM_GROWTH_NOTE, asksTermGrowth, councilTermGrowthSentence } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 6, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-11-10", title: "路口監視器增設" },
  { id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-01-10", title: "加強取締酒駕" },
  { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-02-10", title: "酒駕累犯處置" },
  { id: 3, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-03-10", title: "詐騙案件統計" },
  { id: 4, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-09-10", title: "反詐宣導與詐騙防制" },
  { id: 5, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-10-10", title: "詐騙車手查緝" },
  { id: 7, kind: "council_written_interpellation", jurisdiction: "臺北市", title: "詐騙" },
  null,
];

test("councilTermGrowthSentence ranks police terms that grew most from the older half to the newer half", () => {
  assert.deepEqual(councilTermGrowthSentence(records), {
    text: TERM_GROWTH_PREFIX + "本頁有日期的 6 筆紀錄分成較舊 3 筆（至 2026-03-10）與較新 3 筆（2026-09-10 起），標題出現次數增加最多的警政詞：詐騙 1→2 筆（+1）、反詐 0→1 筆（+1）、監視器 0→1 筆（+1）。" + TERM_GROWTH_NOTE,
    record_ids: [4, 5, 6],
  });
});

test("councilTermGrowthSentence returns null with only 3 dated records", () => {
  assert.equal(councilTermGrowthSentence([records[1], records[2], records[3]]), null);
  assert.equal(councilTermGrowthSentence([records[1], records[2], records[3], records[6], records[7]]), null);
});

test("councilTermGrowthSentence returns null when no term grows", () => {
  assert.equal(councilTermGrowthSentence([
    { id: 1, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-01-10", title: "加強取締酒駕" },
    { id: 2, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-02-10", title: "酒駕累犯處置" },
    { id: 3, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-03-10", title: "酒駕防制宣導" },
    { id: 9, kind: "council_written_interpellation", jurisdiction: "臺北市", event_date: "2026-12-01", title: "其他" },
  ]), null);
});

test("councilTermGrowthSentence returns null for non-array input", () => {
  assert.equal(councilTermGrowthSentence(null), null);
  assert.equal(councilTermGrowthSentence(undefined), null);
  assert.equal(councilTermGrowthSentence("records"), null);
});

test("asksTermGrowth detects questions about which police topic increased the most", () => {
  assert.equal(asksTermGrowth("臺北市議會最近書面質詢數量增加最多的警政主題是什麼？"), true);
  assert.equal(asksTermGrowth("警力增加了嗎"), false);
  assert.equal(asksTermGrowth(null), false);
});

test("national-ask computes the term-growth sentence after intent promotion", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  const growthIndex = source.indexOf("councilTermGrowthSentence(result.records)");
  const promoteIndex = source.indexOf("promoteCouncilQaIntentSentence(answer.sentences, question)");
  assert.ok(growthIndex !== -1);
  assert.ok(promoteIndex !== -1);
  assert.ok(growthIndex > promoteIndex);
});
