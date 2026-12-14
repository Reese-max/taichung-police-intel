import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAnswerSentences } from "../../../eval/ask-vs-gpt/mechanical.mjs";

const R1 = { id: 1, event_date: "2026-03-05T00:00:00", jurisdiction: "臺中市", title: "詐騙防制質詢", outcome: "警察局答復將加強宣導，已破獲35件", case_number: "第4屆第3次定期會" };
const R2 = { id: 2, event_date: "2026-04-10", jurisdiction: "臺中市", title: "交通改善", outcome: "預計2027年1月1日完工", case_number: "" };
const check = (text, ids) => checkAnswerSentences({ kind: "llm", sentences: [{ text, record_ids: ids }] }, [R1, R2]);

test("accepts ROC year matching the cited record's Gregorian year", () => {
  assert.deepEqual(check("115年警察局答復已破獲35件。", [1]), { uncited_sentences: 0, unsupported_tokens: 0 });
  assert.deepEqual(check("民國115年3月警察局答復將加強宣導。", [1]), { uncited_sentences: 0, unsupported_tokens: 0 });
  assert.deepEqual(check("臺中市議會115年度審議交通改善案。", [2]), { uncited_sentences: 0, unsupported_tokens: 0 });
  assert.deepEqual(check("交通改善預計116年完工。", [2]), { uncited_sentences: 0, unsupported_tokens: 0 });
  assert.deepEqual(check("１１５年警察局答復已破獲35件。", [1]), { uncited_sentences: 0, unsupported_tokens: 0 });
});

test("still counts ROC years and bare numbers not backed by a cited record", () => {
  assert.deepEqual(check("114年警察局答復已破獲35件。", [1]), { uncited_sentences: 0, unsupported_tokens: 1 });
  assert.deepEqual(check("警察局答復已破獲115件。", [1]), { uncited_sentences: 0, unsupported_tokens: 1 });
  assert.deepEqual(check("115年3月6日警察局答復將加強宣導。", [1]), { uncited_sentences: 0, unsupported_tokens: 1 });
  assert.deepEqual(check("116年警察局答復已破獲35件。", [1]), { uncited_sentences: 0, unsupported_tokens: 1 });
});
