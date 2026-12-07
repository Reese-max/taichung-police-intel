import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer names up to three records when no record has a date", () => {
  const answer = buildAskAnswer([
    { id: 11, jurisdiction: "高雄市", title: "加強詐騙防制宣導", case_number: "第4屆第1次定期大會 第12號", proposer: "王小明", outcome: "照案通過" },
    { id: 12, jurisdiction: "高雄市", title: "增設路口監視器" },
    { id: 13, jurisdiction: "立法院", title: "   ", case_number: "第11屆第2會期 B300" },
    { id: 14, jurisdiction: "高雄市", title: "第四筆不列出" },
  ]);
  assert.equal(answer.sentences.length, 3);
  assert.deepEqual(answer.sentences[2], {
    text: "本頁紀錄都沒有標示日期；本頁前 3 筆：高雄市「加強詐騙防制宣導」（案號 第4屆第1次定期大會 第12號，屆期始於 2022 年 12 月，提案人 王小明，結果 照案通過）；高雄市「增設路口監視器」；立法院「（無標題）」（案號 第11屆第2會期 B300，會期始於 2024 年 9 月）。請以官方連結確認時間。",
    record_ids: [11, 12, 13],
  });
});

test("buildAskAnswer names a single undated record", () => {
  assert.deepEqual(buildAskAnswer([{ id: 5, title: "單筆" }]).sentences[2], {
    text: "本頁紀錄都沒有標示日期；本頁前 1 筆：「單筆」。請以官方連結確認時間。",
    record_ids: [5],
  });
});

test("buildAskAnswer does not emit the undated sentence when a record is dated", () => {
  const answer = buildAskAnswer([
    { id: 1, jurisdiction: "臺中市", event_date: "2026-01-01" },
    { id: 2, jurisdiction: "臺中市" },
  ]);
  assert.equal(answer.sentences.some(sentence => sentence.text.startsWith("本頁紀錄都沒有標示日期")), false);
});
