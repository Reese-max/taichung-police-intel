import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { councilQaLatestDaySentence, LATEST_DAY_PREFIX } from "../../../workers/query-gateway/src/national-forecast.js";

const A = {
  id: 1, kind: "council_qa", jurisdiction: "臺中市", authority: "警察局",
  proposer: "吳佩芸", event_date: "2026-10-01", case_number: "第4屆第5次定期會 市政總質詢",
  title: "吳佩芸議員問警察局：路口監視器增設", outcome: "本局將評估增設路口監視器",
};
const B = {
  id: 2, kind: "council_qa", jurisdiction: "臺中市", authority: "警察局",
  proposer: "王小明", event_date: "2026-11-20", case_number: "第4屆第5次定期會 市政總質詢",
  title: "王小明議員問警察局：詐騙案件", outcome: "本局已加強查緝詐騙",
};
const C = {
  id: 3, kind: "council_qa", jurisdiction: "臺中市", authority: "警察局",
  proposer: "吳佩芸", event_date: "2026-09-01", case_number: "第4屆第5次定期會 業務質詢",
  title: "吳佩芸議員問警察局：警力配置", outcome: "本局持續檢討警力",
};

test("councilQaLatestDaySentence scopes the latest day to the named councilor", () => {
  const result = councilQaLatestDaySentence([A, B], { councilor: "吳佩芸" });
  assert.ok(result.text.startsWith(LATEST_DAY_PREFIX));
  assert.ok(result.text.includes("（只計吳佩芸議員）"));
  assert.ok(result.text.includes("2026-10-01"));
  assert.ok(!result.text.includes("2026-11-20"));
  assert.deepEqual(result.record_ids, [1]);
});

test("councilQaLatestDaySentence without a councilor keeps the newest day overall", () => {
  const result = councilQaLatestDaySentence([A, B], {});
  assert.ok(result.text.includes("2026-11-20"));
  assert.ok(!result.text.includes("只計"));
  assert.deepEqual(result.record_ids, [2]);
});

test("councilQaLatestDaySentence with an unmatched councilor is unchanged", () => {
  assert.deepEqual(
    councilQaLatestDaySentence([A, B], { councilor: "陳大文" }),
    councilQaLatestDaySentence([A, B], {}));
});

test("councilQaLatestDaySentence applies meeting type inside the councilor scope", () => {
  const result = councilQaLatestDaySentence([A, B, C], { councilor: "吳佩芸", meetingType: "業務質詢" });
  assert.ok(result.text.includes("2026-09-01"));
  assert.ok(result.text.includes("（只計吳佩芸議員）"));
  assert.deepEqual(result.record_ids, [3]);
});

test("councilQaLatestDaySentence treats a null councilor as no councilor", () => {
  assert.deepEqual(
    councilQaLatestDaySentence([A, B], { councilor: null }),
    councilQaLatestDaySentence([A, B], {}));
});

test("national-ask passes the asked councilor name into the latest day sentence", async () => {
  const source = await readFile(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.match(source, /councilQaLatestDaySentence\(result\.records, \{[^}]*councilor: councilorName/);
});
