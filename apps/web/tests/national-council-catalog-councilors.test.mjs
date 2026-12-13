import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilCatalogSpeakerSentence, CATALOG_COUNCILOR_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

test("catalog speaker sentence lists councilors named on council catalog records with their dates", () => {
  const records = [
    { id: 1, kind: "council_transcript", jurisdiction: "高雄市", proposer: "王小明、李大華", event_date: "2026-09-23", title: "第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢" },
    { id: 2, kind: "council_transcript", proposer: "王小明", event_date: "2025-09-23", title: "第4屆第6次定期大會第20次會議--警消衛環部門業務報告與質詢" },
    { id: 3, kind: "council_qa", proposer: "王小明", event_date: "2026-10-01", title: "王小明議員問警察局：詐騙" },
    { id: 4, kind: "council_written_interpellation", proposer: "陳小美", title: "陳小美議員個人書面質詢及答復" },
  ];
  assert.deepEqual(councilCatalogSpeakerSentence(records), {
    text: "依本頁議會目錄紀錄（共 3 筆），列名議員與日期：王小明 2 筆（2026-09-23、2025-09-23）、李大華 1 筆（2026-09-23）、陳小美 1 筆（日期未標示）。日期最新的一筆是 2026-09-23「第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢」，列名議員：王小明、李大華。" + CATALOG_COUNCILOR_NOTE,
    record_ids: [1, 2, 4],
  });
});

test("catalog speaker sentence splits proposers on every separator and dedupes within a record", () => {
  const result = councilCatalogSpeakerSentence([
    { id: 1, kind: "council_transcript", proposer: "張三豐，李四光,王小明、王小明", event_date: "2026-09-23", title: "定期大會會議" },
  ]);
  assert.ok(result.text.includes("張三豐 1 筆"));
  assert.ok(result.text.includes("李四光 1 筆"));
  assert.ok(result.text.includes("王小明 1 筆"));
});

test("catalog speaker sentence caps the shown list at five councilors", () => {
  const records = ["陳一", "王二", "李三", "張四", "劉五", "林六", "黃七"].map((name, index) => ({
    id: index + 1, kind: "council_transcript", proposer: name, event_date: `2026-01-0${index + 1}`, title: "定期大會會議",
  }));
  assert.ok(councilCatalogSpeakerSentence(records).text.includes("等 7 位議員"));
});

test("catalog speaker sentence is null without eligible records", () => {
  assert.equal(councilCatalogSpeakerSentence(null), null);
  assert.equal(councilCatalogSpeakerSentence([]), null);
  assert.equal(councilCatalogSpeakerSentence([
    { id: 1, kind: "council_qa", proposer: "王小明", event_date: "2026-10-01", title: "王小明議員問警察局：詐騙" },
  ]), null);
  assert.equal(councilCatalogSpeakerSentence([
    { id: 1, kind: "council_transcript", proposer: "  ", event_date: "2026-09-23", title: "定期大會會議" },
  ]), null);
});

test("national-ask includes the catalog councilor sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilCatalogSpeakerSentence(result.records, question)"));
});
