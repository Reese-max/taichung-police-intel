import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { buildAskBody, standaloneQuestionNote, validateAskResponse } from "../lib/national-search.js";

test("buildAskBody trims questions and omits empty history", () => {
  assert.deepEqual(buildAskBody("  臺中市詐騙質詢 "), { question: "臺中市詐騙質詢" });
  assert.deepEqual(buildAskBody("那高雄呢？", undefined), { question: "那高雄呢？" });
  assert.deepEqual(buildAskBody("那高雄呢？", "x"), { question: "那高雄呢？" });
  assert.deepEqual(buildAskBody("那高雄呢？", ["臺中市詐騙質詢"]), {
    question: "那高雄呢？", history: [{ question: "臺中市詐騙質詢" }],
  });
  assert.deepEqual(buildAskBody("q", ["一", "二", "三", "四"]).history, [
    { question: "二" }, { question: "三" }, { question: "四" },
  ]);
  assert.deepEqual(buildAskBody("q", [" ", 5, null, "字".repeat(201), "a\0b", "  甲 "]).history, [{ question: "甲" }]);
  assert.equal(Object.hasOwn(buildAskBody("q", [" ", null]), "history"), false);
});

test("validateAskResponse keeps only valid standalone questions", () => {
  const base = { parser: { kind: "rules" }, filters: { q: "詐騙" }, notice: "n", records: [] };
  assert.equal(validateAskResponse({ ...base, standalone_question: " 高雄市詐騙質詢 " }).standalone_question, "高雄市詐騙質詢");
  for (const value of ["", 5, "字".repeat(201)]) {
    assert.equal(Object.hasOwn(validateAskResponse({ ...base, standalone_question: value }), "standalone_question"), false);
  }
  assert.equal(Object.hasOwn(validateAskResponse(base), "standalone_question"), false);
});

test("standaloneQuestionNote describes rewritten questions", () => {
  assert.equal(standaloneQuestionNote("那高雄呢？", "高雄市詐騙質詢"), "已理解為：「高雄市詐騙質詢」");
  assert.equal(standaloneQuestionNote("臺中市詐騙質詢", " 臺中市詐騙質詢 "), "");
  assert.equal(standaloneQuestionNote("x", undefined), "");
  assert.equal(standaloneQuestionNote("x", "  "), "");
});

test("national page wires follow-up history and standalone question", async () => {
  const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
  assert.match(page, /const data = \{ \.\.\.validateAskResponse\(json\), question: text \};/);
  const json = { parser: { kind: "rules" }, filters: { q: "詐騙" }, notice: "n", records: [] };
  const question = "臺中市詐騙質詢";
  const result = { ...validateAskResponse({ ...json, standalone_question: question }), question };
  assert.equal(standaloneQuestionNote(result.question, result.standalone_question), "");
  const followup = { ...validateAskResponse({ ...json, standalone_question: "高雄市詐騙質詢" }), question: "那高雄呢？" };
  assert.equal(standaloneQuestionNote(followup.question, followup.standalone_question), "已理解為：「高雄市詐騙質詢」");
  for (const text of ["buildAskBody(text, previous)", "standaloneQuestionNote(results.question, results.standalone_question)", "setAskHistory([])", "national-followup", "setResults({ ...data, filters })"]) {
    assert.ok(page.includes(text), `missing ${text}`);
  }
});
