import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { reaskLeadSentence, applyReaskLead } from "../../../workers/query-gateway/src/national-reask-lead.js";

const A = { id: 1, kind: "council_qa", title: "吳佩芸議員問警察局：增設路口監視器", proposer: "吳佩芸", event_date: "2026-03-01", outcome: "會後提供各分局設置清單" };
const B = { id: 2, kind: "council_qa", title: "吳佩芸議員問警察局：路口監視器故障", proposer: "吳佩芸", event_date: "2026-06-01", outcome: "已修復" };
const C = { id: 3, kind: "council_qa", title: "張三豐議員問警察局：詐騙車手", proposer: "張三豐", event_date: "2026-04-01", outcome: "本局將提供議員書面資料" };
const question = "臺中市警察局過去承諾過的事，議員後來有再追問嗎？";

test("reask lead answers yes with the newest commitment and its later dates", () => {
  assert.deepEqual(reaskLeadSentence([A, B, C], question), {
    text: "有，本頁 1 筆含承諾用語的答復之後，同一議員又再問了同一警政詞；最近一筆是吳佩芸議員 2026-03-01 獲答「會後提供各分局設置清單」後，2026-06-01再問「監視器」。",
    record_ids: [1, 2],
  });
});

test("reask lead scoped to a named councilor reports no later question", () => {
  assert.deepEqual(reaskLeadSentence([A, B, C], "張三豐議員被承諾後有再追問嗎？"), {
    text: "依本頁紀錄查不到：只計張三豐議員，1 筆含承諾用語的答復之後，都沒有同一議員再問同一警政詞的紀錄；市府後續辦理情形不在本站公開資料內。",
    record_ids: [3],
  });
});

test("non-reask intents and no-commitment input return null", () => {
  assert.equal(reaskLeadSentence([A, B, C], "臺中市警察局答應會後提供哪些資料？"), null);
  assert.equal(reaskLeadSentence([B], question), null);
  assert.equal(reaskLeadSentence([A, B], null), null);
  assert.equal(reaskLeadSentence(null, question), null);
});

test("long quotes truncate in text and stay full in source_text", () => {
  const E = { ...A, outcome: "會後提供" + "甲".repeat(50) };
  const lead = reaskLeadSentence([E, B], question);
  assert.ok(lead.text.includes(`「會後提供${"甲".repeat(35)}…」`));
  assert.ok(lead.source_text.includes("會後提供" + "甲".repeat(50)));
});

test("apply replaces generic lead or prepends and preserves nonmatching input", () => {
  const generic = [{ text: "本頁有 3 筆議會質詢問答。", record_ids: [1] }, { text: "x", record_ids: [2] }];
  const replaced = applyReaskLead(generic, [A, B, C], question);
  assert.equal(replaced.length, 2);
  assert.deepEqual(replaced[0].record_ids, [1, 2]);
  const other = [{ text: "共找到 3 筆。", record_ids: [1] }, { text: "x", record_ids: [2] }];
  const prepended = applyReaskLead(other, [A, B, C], question);
  assert.equal(prepended.length, 3);
  assert.deepEqual(prepended[0].record_ids, [1, 2]);
  assert.strictEqual(applyReaskLead(other, [A, B, C], "臺中市警察局答應會後提供哪些資料？"), other);
  assert.equal(applyReaskLead(null, [A, B, C], question), null);
});

test("national-ask wires the reask lead into template answers", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("from \"./national-reask-lead.js\""));
  assert.ok(source.includes("applyReaskLead(answer.sentences, result.records, question)"));
});
