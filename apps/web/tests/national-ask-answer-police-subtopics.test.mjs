import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildAskAnswer, POLICE_SUBTOPIC_TERMS } from "../../../workers/query-gateway/src/national-answer.js";

const SUBTOPIC_RECORDS = [
  { id: 1, title: "加強詐騙防制" },
  { id: 2, title: "詐騙車手查緝與監視器" },
  { id: 3, title: "增設監視器" },
  { id: 4, title: "公園綠化" },
];
const POLICE_OPTIONS = { total: 4, total_capped: false, filters: { jurisdiction: "臺中市", topic: "police" } };

test("POLICE_SUBTOPIC_TERMS mirrors the terms array in national/police-terms.json", async () => {
  const json = JSON.parse(await readFile(new URL("../../../national/police-terms.json", import.meta.url), "utf8"));
  assert.deepEqual(POLICE_SUBTOPIC_TERMS, json.terms);
});

test("buildAskAnswer adds a police sub-topic breakdown to the count sentence", () => {
  const answer = buildAskAnswer(SUBTOPIC_RECORDS, POLICE_OPTIONS);
  assert.deepEqual(answer.sentences[0], {
    text: "共找到 4 筆符合條件的紀錄，本頁列出 4 筆。本頁紀錄標題涉及的警政詞：詐騙 2 筆、監視器 2 筆（一筆可能涉及多個詞）。",
    record_ids: [1, 2, 3, 4],
  });
});

test("buildAskAnswer caps the breakdown at five terms and reports the matched total", () => {
  const records = ["警察", "治安", "詐騙", "毒品", "酒駕", "竊盜"].map((title, index) => ({ id: index + 1, title }));
  const answer = buildAskAnswer(records, { total: 6, total_capped: false, filters: { jurisdiction: "臺中市", topic: "police" } });
  assert.ok(answer.sentences[0].text.endsWith(
    "本頁紀錄標題涉及的警政詞：警察 1 筆、治安 1 筆、詐騙 1 筆、毒品 1 筆、酒駕 1 筆等 6 個詞（一筆可能涉及多個詞）。"));
});

test("buildAskAnswer skips the breakdown without the police topic filter", () => {
  const answer = buildAskAnswer(SUBTOPIC_RECORDS, { total: 4, total_capped: false, filters: { jurisdiction: "臺中市" } });
  assert.equal(answer.sentences[0].text, "共找到 4 筆符合條件的紀錄，本頁列出 4 筆。");
});

test("buildAskAnswer skips the breakdown when no title matches any term", () => {
  const records = [{ id: 1, title: "公園綠化" }, { id: 2, title: "路燈" }];
  const answer = buildAskAnswer(records, { total: 2, total_capped: false, filters: { jurisdiction: "臺中市", topic: "police" } });
  assert.ok(!answer.sentences[0].text.includes("警政詞"));
});

test("buildAskAnswer adds no sentence for the breakdown", () => {
  const withTopic = buildAskAnswer(SUBTOPIC_RECORDS, POLICE_OPTIONS);
  const withoutTopic = buildAskAnswer(SUBTOPIC_RECORDS, { total: 4, total_capped: false, filters: { jurisdiction: "臺中市" } });
  assert.equal(withTopic.sentences.length, withoutTopic.sentences.length);
});
