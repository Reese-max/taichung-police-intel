import assert from "node:assert/strict";
import test from "node:test";

import { councilCatalogSpeakerSentence, CATALOG_COUNCILOR_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

test("catalog speaker sentence merges councilors from every record on the newest day", () => {
  const records = [
    { id: 1, kind: "council_transcript", jurisdiction: "高雄市", proposer: "王小明、李大華", event_date: "2026-09-23", title: "第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢" },
    { id: 2, kind: "council_transcript", jurisdiction: "高雄市", proposer: "陳小美、王小明", event_date: "2026-09-23", title: "第4屆第8次定期大會第23次會議--市政總質詢" },
    { id: 3, kind: "council_transcript", jurisdiction: "高雄市", proposer: "林大同", event_date: "2026-05-01", title: "較舊會議" },
  ];
  assert.deepEqual(councilCatalogSpeakerSentence(records), {
    text: "依本頁議會目錄紀錄（共 3 筆），列名議員與日期：王小明 2 筆（2026-09-23）、李大華 1 筆（2026-09-23）、陳小美 1 筆（2026-09-23）、林大同 1 筆（2026-05-01）。日期最新的是 2026-09-23 共 2 筆紀錄（「第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢」等），當天列名議員：王小明、李大華、陳小美。" + CATALOG_COUNCILOR_NOTE,
    record_ids: [1, 2, 3],
  });
});

test("catalog speaker sentence caps same-day councilor names at ten and counts the rest", () => {
  const names = ["陳一", "王二", "李三", "張四", "劉五", "林六", "黃七", "吳八", "蔡九", "鄭十", "謝十一", "許十二"];
  const records = names.map((proposer, index) => ({
    id: index + 1, kind: "council_transcript", proposer, event_date: "2026-09-23", title: "定期大會會議",
  }));
  const result = councilCatalogSpeakerSentence(records);
  assert.ok(result.text.includes("當天列名議員：陳一、王二、李三、張四、劉五、林六、黃七、吳八、蔡九、鄭十等 12 位。"));
  assert.deepEqual(result.record_ids, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
});

test("catalog speaker sentence keeps the single latest record wording", () => {
  const result = councilCatalogSpeakerSentence([
    { id: 1, kind: "council_transcript", proposer: "王小明", event_date: "2026-09-23", title: "定期大會會議" },
  ]);
  assert.ok(result.text.includes("日期最新的一筆是 2026-09-23「定期大會會議」，列名議員：王小明。"));
  assert.deepEqual(result.record_ids, [1]);
});
