import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { councilWrittenTopicSentence, WRITTEN_TOPIC_PREFIX, WRITTEN_TOPIC_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const records = [
  { id: 1, kind: "council_written_interpellation", title: "建請加強詐騙宣導", proposer: "徐立信", event_date: "2026-03-01" },
  { id: 2, kind: "council_written_interpellation", title: "詐騙車手查緝成效", proposer: "王大明", event_date: "2026-05-10" },
  { id: 3, kind: "council_written_interpellation", title: "路口監視器故障", proposer: "徐立信", event_date: "2026-04-02" },
  { id: 4, kind: "council_qa", title: "李議員問警察局：酒駕取締", event_date: "2026-06-01" },
  { id: 5, kind: "council_transcript", title: "警消衛環部門業務質詢 酒駕", event_date: "2026-06-02" },
  { id: 6, kind: "council_written_interpellation", title: "警察局員警超勤", proposer: "王大明", event_date: null },
];

test("ranks written titles and optionally scopes to a councilor", () => {
  const unscoped = {
    text: WRITTEN_TOPIC_PREFIX + "詐騙 2 筆（最近 2026-05-10）、員警 1 筆、監視器 1 筆（最近 2026-04-02）。最常見的「詐騙」最近一筆依據：2026-05-10「詐騙車手查緝成效」。" + WRITTEN_TOPIC_NOTE,
    record_ids: [1, 2, 3, 6],
  };
  assert.deepEqual(councilWrittenTopicSentence(records), unscoped);
  assert.deepEqual(councilWrittenTopicSentence(records, { councilor: "徐立信" }), {
    text: WRITTEN_TOPIC_PREFIX + "（只計徐立信議員的 2 筆）詐騙 1 筆（最近 2026-03-01）、監視器 1 筆（最近 2026-04-02）。最常見的「詐騙」最近一筆依據：2026-03-01「建請加強詐騙宣導」。" + WRITTEN_TOPIC_NOTE,
    record_ids: [1, 3],
  });
  assert.deepEqual(councilWrittenTopicSentence(records, { councilor: "林小明" }), unscoped);
});

test("ignores invalid, unrelated, and generic-only records", () => {
  for (const input of [null, [], [records[3], records[4]], [{ id: 7, kind: "council_written_interpellation", title: "警察局人事", event_date: "2026-01-01" }]]) {
    assert.equal(councilWrittenTopicSentence(input), null);
  }
});

test("national ask passes the councilor to the written topic ranking", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilWrittenTopicSentence(result.records, { councilor: councilorName })"));
});
