import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, councilTermStart } from "../../../workers/query-gateway/src/national-answer.js";

test("councilTermStart maps a council term number to its December start", () => {
  assert.deepEqual(councilTermStart("高雄市", "第4屆第8次定期大會議員提案 第12號"), { year: 2022, month: 12 });
  assert.deepEqual(councilTermStart("臺北市", "第13屆結案 案號5"), { year: 2018, month: 12 });
  assert.deepEqual(councilTermStart("基隆市", "第18屆第7次定期會"), { year: 2014, month: 12 });
  assert.deepEqual(councilTermStart("桃園市", "第1屆第1次定期會"), { year: 2014, month: 12 });
  assert.deepEqual(councilTermStart("高雄市", "第5屆第1次定期大會"), { year: 2026, month: 12 });
});

test("councilTermStart returns null for unknown councils, missing term numbers and out-of-range years", () => {
  for (const [jurisdiction, caseNumber] of [
    ["臺中市", "第1屆第1次定期會"],
    ["高雄市", "第6屆"],
    ["臺北市", "未結案 案號1"],
    ["立法院", "第11屆第2會期 B300"],
    ["屏東縣", "第20屆第1次定期會"],
    ["toString", "第1屆"],
    [null, "第4屆"],
    ["高雄市", null],
  ]) {
    assert.equal(councilTermStart(jurisdiction, caseNumber), null, `${jurisdiction} ${caseNumber}`);
  }
});

test("buildAskAnswer shows 屆期始於 next to an undated council record", () => {
  assert.equal(
    buildAskAnswer([{ id: 1, jurisdiction: "高雄市", title: "加強詐騙防制宣導", case_number: "第4屆第8次定期大會議員提案 第12號" }]).sentences[2].text,
    "本頁紀錄都沒有標示日期；本頁前 1 筆：高雄市「加強詐騙防制宣導」（案號 第4屆第8次定期大會議員提案 第12號，屆期始於 2022 年 12 月）。請以官方連結確認時間。",
  );
});

test("buildAskAnswer shows 屆期始於 next to a dated council record", () => {
  assert.equal(
    buildAskAnswer([{ id: 2, jurisdiction: "臺北市", title: "路口監視器", case_number: "第13屆結案 案號5", event_date: "2019-03-01" }]).sentences[2].text,
    "日期最新的一筆是臺北市「路口監視器」（2019-03-01，案號 第13屆結案 案號5，屆期始於 2018 年 12 月）。",
  );
});

test("buildAskAnswer does not show 屆期始於 for councils outside the map or 立法院", () => {
  const answer = buildAskAnswer([
    { id: 3, jurisdiction: "屏東縣", title: "甲", case_number: "第20屆第1次定期會" },
    { id: 4, jurisdiction: "立法院", title: "乙", case_number: "第11屆第2會期 B300" },
  ]);
  assert.equal(answer.sentences.some(sentence => sentence.text.includes("屆期始於")), false);
  assert.equal(answer.sentences.some(sentence => sentence.text.includes("會期始於 2024 年 9 月")), true);
});
