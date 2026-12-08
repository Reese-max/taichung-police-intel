import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { prioritizeCouncilQaSentences } from "../../../workers/query-gateway/src/national-forecast.js";

const sentence = (text, id) => ({ text, record_ids: [id] });

test("council_qa sentences move right after the count sentence", () => {
  const input = [
    sentence("共找到 9 筆紀錄。", 1),
    sentence("查詢條件：q=test。本頁紀錄的轄區分布：臺中市 9 筆。", 2),
    sentence("日期最新的 3 筆：2026-06-01。", 3),
    sentence("質詢問答（依日期由新到舊）：…", 4),
    sentence("答復中含會後追蹤承諾的 1 筆（依日期由新到舊列前 1 筆）：…", 5),
    sentence("依本頁質詢問答排序，議員較常問警察局的警政詞：詐騙 1 筆。", 6),
    sentence("依本頁質詢問答，提問議員與質詢日期：王明哲 1 筆。", 7),
    sentence("警察局答復時間軸（依日期由舊到新，共 2 筆）：…", 8),
    sentence("這些紀錄最近一次同步於 2026-12-08（資料截至日期）。", 9),
  ];
  const result = prioritizeCouncilQaSentences(input);
  assert.deepEqual(result.map(entry => entry.text), [
    "共找到 9 筆紀錄。",
    "質詢問答（依日期由新到舊）：…",
    "答復中含會後追蹤承諾的 1 筆（依日期由新到舊列前 1 筆）：…",
    "依本頁質詢問答，提問議員與質詢日期：王明哲 1 筆。",
    "依本頁質詢問答排序，議員較常問警察局的警政詞：詐騙 1 筆。",
    "警察局答復時間軸（依日期由舊到新，共 2 筆）：…",
    "查詢條件：q=test。本頁紀錄的轄區分布：臺中市 9 筆。",
    "日期最新的 3 筆：2026-06-01。",
    "這些紀錄最近一次同步於 2026-12-08（資料截至日期）。",
  ]);
  const order = [0, 3, 4, 6, 5, 7, 1, 2, 8];
  result.forEach((entry, index) => assert.equal(entry, input[order[index]]));
  assert.deepEqual(input.map(entry => entry.record_ids[0]), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
});

test("sentences without matching prefixes keep order in a new array", () => {
  const input = [
    sentence("共找到 1 筆紀錄。", 1),
    sentence("這些紀錄最近一次同步於 2026-12-08（資料截至日期）。", 2),
  ];
  const result = prioritizeCouncilQaSentences(input);
  assert.deepEqual(result, input);
  assert.notEqual(result, input);
});

test("short arrays and non-arrays are returned unchanged", () => {
  const single = [sentence("共找到 1 筆紀錄。", 1)];
  assert.equal(prioritizeCouncilQaSentences(single), single);
  assert.equal(prioritizeCouncilQaSentences(null), null);
});

test("a leading council_qa sentence stays at index 0", () => {
  const input = [
    sentence("質詢問答（依日期由新到舊）：…", 1),
    sentence("依本頁質詢問答，提問議員與質詢日期：王明哲 1 筆。", 2),
    sentence("這些紀錄最近一次同步於 2026-12-08（資料截至日期）。", 3),
  ];
  const result = prioritizeCouncilQaSentences(input);
  assert.equal(result[0], input[0]);
  assert.deepEqual(result.map(entry => entry.record_ids[0]), [1, 2, 3]);
});

test("national-ask prioritizes council_qa sentences before replying", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("answer.sentences = prioritizeCouncilQaSentences(answer.sentences)"));
});
