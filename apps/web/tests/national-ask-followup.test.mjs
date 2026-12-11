import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildAskBody, standaloneQuestionNote, validateAskResponse } from "../lib/national-search.js";

test("builds a trimmed question with up to three valid previous questions", () => {
  assert.deepEqual(buildAskBody("  臺中市詐騙質詢 "), { question: "臺中市詐騙質詢" });
  assert.deepEqual(buildAskBody("那高雄呢？", undefined), { question: "那高雄呢？" });
  assert.deepEqual(buildAskBody("那高雄呢？", "x"), { question: "那高雄呢？" });
  assert.deepEqual(buildAskBody("那高雄呢？", ["臺中市詐騙質詢"]), { question: "那高雄呢？", history: [{ question: "臺中市詐騙質詢" }] });
  assert.deepEqual(buildAskBody("q", ["一", "二", "三", "四"]).history, [{ question: "二" }, { question: "三" }, { question: "四" }]);
  assert.deepEqual(buildAskBody("q", [" ", 5, null, "字".repeat(201), "a\0b", "  甲 "]).history, [{ question: "甲" }]);
  assert.equal(Object.hasOwn(buildAskBody("q", [" ", null]), "history"), false);
});

test("retains only valid standalone questions", () => {
  const base = { parser: { kind: "rules" }, filters: { q: "詐騙" }, notice: "n", records: [] };
  assert.equal(validateAskResponse({ ...base, standalone_question: " 高雄市詐騙質詢 " }).standalone_question, "高雄市詐騙質詢");
  for (const value of ["", 5, "字".repeat(201)]) {
    assert.equal(Object.hasOwn(validateAskResponse({ ...base, standalone_question: value }), "standalone_question"), false);
  }
  assert.equal(Object.hasOwn(validateAskResponse(base), "standalone_question"), false);
});

test("only describes a different standalone question", () => {
  assert.equal(standaloneQuestionNote("那高雄呢？", "高雄市詐騙質詢"), "已理解為：「高雄市詐騙質詢」");
  assert.equal(standaloneQuestionNote("臺中市詐騙質詢", " 臺中市詐騙質詢 "), "");
  assert.equal(standaloneQuestionNote("x", undefined), "");
  assert.equal(standaloneQuestionNote("x", "  "), "");
});

test("page connects follow-up history and the submitted question", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  for (const text of ["buildAskBody(text, previous)", "standaloneQuestionNote(results.question, results.standalone_question)", "setAskHistory([])", "national-followup", "setResults({ ...data, filters })", "question: text"]) {
    assert.ok(page.includes(text), `missing ${text}`);
  }
  assert.ok(page.includes("const data = { ...validateAskResponse(json), question: text };"));
  const json = { parser: { kind: "rules" }, filters: {}, notice: "n", records: [], standalone_question: "臺中市詐騙質詢" };
  const data = { ...validateAskResponse(json), question: " 臺中市詐騙質詢 " };
  assert.equal(standaloneQuestionNote(data.question, data.standalone_question), "");
});
