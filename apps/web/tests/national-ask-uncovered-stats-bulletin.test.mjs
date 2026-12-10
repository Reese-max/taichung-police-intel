import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { uncoveredSourceSentence, UNCOVERED_LAW_NOTE, UNCOVERED_STATS_NOTE, UNCOVERED_STATS_BULLETIN_NOTE, UNCOVERED_RECORDS_NOTE, UNCOVERED_RECORDS_WITH_BULLETIN_NOTE } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("statistics question with a stats_bulletin record points at the bulletin", () => {
  assert.deepEqual(
    uncoveredSourceSentence("去年詐騙統計", [{ id: 7, kind: "council_qa" }, { id: 9, kind: "stats_bulletin" }]),
    { text: UNCOVERED_STATS_BULLETIN_NOTE, record_ids: [9] },
  );
});

test("law and statistics question with a bulletin keeps the law note", () => {
  assert.deepEqual(
    uncoveredSourceSentence("酒駕罰則與犯罪率", [{ id: 3, kind: "stats_bulletin" }]),
    { text: UNCOVERED_LAW_NOTE + UNCOVERED_STATS_BULLETIN_NOTE, record_ids: [3] },
  );
});

test("bulletin record_ids keep input order, drop duplicates and cap at five", () => {
  const records = [1, 2, 3, 4, 5, 6, 7, 1].map(id => ({ id, kind: "stats_bulletin" }));
  assert.deepEqual(uncoveredSourceSentence("去年詐騙統計", records).record_ids, [1, 2, 3, 4, 5]);
});

test("bulletin records with unusable ids are skipped", () => {
  const records = [{ id: "4", kind: "stats_bulletin" }, { id: 0, kind: "stats_bulletin" }, { id: 1.5, kind: "stats_bulletin" }, null];
  assert.deepEqual(uncoveredSourceSentence("去年詐騙統計", records), { text: UNCOVERED_STATS_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] });
});

test("statistics questions without bulletin records keep the old wording", () => {
  const expected = { text: UNCOVERED_STATS_NOTE + UNCOVERED_RECORDS_NOTE, record_ids: [] };
  assert.deepEqual(uncoveredSourceSentence("去年詐騙統計", [{ id: 1, kind: "council_qa" }]), expected);
  assert.deepEqual(uncoveredSourceSentence("去年詐騙統計"), expected);
  assert.deepEqual(uncoveredSourceSentence("去年詐騙統計", "x"), expected);
});

test("law-only question with a bulletin still uses the records note", () => {
  assert.deepEqual(
    uncoveredSourceSentence("酒駕罰則是什麼", [{ id: 1, kind: "stats_bulletin" }]),
    { text: UNCOVERED_LAW_NOTE + UNCOVERED_RECORDS_WITH_BULLETIN_NOTE, record_ids: [1] },
  );
});

test("questions without uncovered keywords stay silent", () => {
  assert.equal(uncoveredSourceSentence("臺中市交通改善", [{ id: 1, kind: "stats_bulletin" }]), null);
});

test("bulletin note keeps the marker prefix the web page looks for", () => {
  assert.ok(UNCOVERED_STATS_BULLETIN_NOTE.startsWith("本站目前還沒有收錄警政統計數字"));
});

test("national-ask passes the result records to uncoveredSourceSentence", async () => {
  const source = await readFile(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("uncoveredSourceSentence(question, result.records)"));
});
