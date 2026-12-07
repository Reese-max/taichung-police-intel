import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, lySessionStart } from "../../../workers/query-gateway/src/national-answer.js";

test("lySessionStart derives the session opening month from term and period", () => {
  assert.deepEqual(lySessionStart("第11屆第6會期 202110001"), { year: 2026, month: 9 });
  assert.deepEqual(lySessionStart("第11屆第1會期 B1"), { year: 2024, month: 2 });
  assert.deepEqual(lySessionStart("第10屆第8會期 B4"), { year: 2023, month: 9 });
  assert.deepEqual(lySessionStart("第11屆第5會期第3次會議"), { year: 2026, month: 2 });
});

test("lySessionStart returns null for out-of-range or non-session case numbers", () => {
  assert.equal(lySessionStart("第6屆第1會期 X"), null);
  assert.equal(lySessionStart("第11屆第9會期 X"), null);
  assert.equal(lySessionStart("第11屆第0會期 X"), null);
  assert.equal(lySessionStart("第4屆第8次定期大會議員提案 第1號"), null);
  assert.equal(lySessionStart(null), null);
  assert.equal(lySessionStart(123), null);
});

test("buildAskAnswer states the session start month for undated LY records", () => {
  const answer = buildAskAnswer([
    { id: 1, jurisdiction: "立法院", title: "詐欺犯罪危害防制條例修正草案", case_number: "第11屆第6會期 202110001" },
  ], { term_sorted: true });
  const sentence = answer.sentences.find(entry => entry.text.includes("會期始於"));
  assert.deepEqual(sentence, {
    text: "本頁紀錄都沒有標示日期，已依屆次與會期由新到舊排列；最前面 1 筆：立法院「詐欺犯罪危害防制條例修正草案」（案號 第11屆第6會期 202110001，會期始於 2026 年 9 月）。請以官方連結確認時間。",
    record_ids: [1],
  });
});

test("buildAskAnswer does not state a session start for non-LY jurisdictions", () => {
  const answer = buildAskAnswer([
    { id: 2, jurisdiction: "高雄市", title: "t", case_number: "第11屆第6會期 X" },
  ]);
  assert.equal(answer.sentences.some(entry => entry.text.includes("會期始於")), false);
});
