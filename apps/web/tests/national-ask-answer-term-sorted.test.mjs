import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

const records = [
  { id: 1, jurisdiction: "高雄市", title: "加強詐騙防制宣導", case_number: "第4屆第1次定期大會 第12號" },
  { id: 2, jurisdiction: "高雄市", title: "增設路口監視器" },
];

test("buildAskAnswer says undated records are ordered newest term and session first when term_sorted", () => {
  assert.deepEqual(
    buildAskAnswer(records, { term_sorted: true }).sentences
      .find(sentence => sentence.text.includes("已依屆次與會期由新到舊排列")),
    {
      text: "本頁紀錄都沒有標示日期，已依屆次與會期由新到舊排列；最前面 2 筆：高雄市「加強詐騙防制宣導」（案號 第4屆第1次定期大會 第12號，屆期始於 2022 年 12 月）；高雄市「增設路口監視器」。請以官方連結確認時間。",
      record_ids: [1, 2],
    });
});

test("buildAskAnswer keeps the plain undated text unless term_sorted is strictly true", () => {
  const expected = {
    text: "本頁紀錄都沒有標示日期；本頁前 2 筆：高雄市「加強詐騙防制宣導」（案號 第4屆第1次定期大會 第12號，屆期始於 2022 年 12 月）；高雄市「增設路口監視器」。請以官方連結確認時間。",
    record_ids: [1, 2],
  };
  for (const answer of [buildAskAnswer(records), buildAskAnswer(records, { term_sorted: "true" })]) {
    assert.deepEqual(answer.sentences.find(sentence => sentence.text.startsWith("本頁紀錄都沒有標示日期")), expected);
    assert.equal(answer.sentences.some(sentence => sentence.text.includes("已依屆次與會期由新到舊排列")), false);
  }
});

test("buildAskAnswer does not mention term order when a listed record is dated", () => {
  const answer = buildAskAnswer([...records, { id: 3, jurisdiction: "高雄市", title: "新案", event_date: "2026-11-01" }], { term_sorted: true });
  assert.equal(answer.sentences.some(sentence => sentence.text.includes("已依屆次與會期由新到舊排列")), false);
});

test("handleNationalAsk tracks term sorting and passes term_sorted to buildAskAnswer", async () => {
  const source = await readFile(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("term_sorted: termSorted"));
  assert.ok(source.includes("termSorted = true"));
});
