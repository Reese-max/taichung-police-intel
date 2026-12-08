import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BILL_REVIEW_DATES_PREFIX, BILL_REVIEW_DATES_NOTE,
  txgBillReviewSession, councilBillReviewDatesSentence,
} from "../../../workers/query-gateway/src/national-forecast.js";

const bill = { source_id: "N-COUNCIL-TXG", kind: "bill", jurisdiction: "臺中市", event_date: null };
const records = [
  { ...bill, id: 1, case_number: "第4屆 第8次 定期會 第99號" },
  { ...bill, id: 2, case_number: "第4屆 第7次 定期會 第12號" },
  { ...bill, id: 3, case_number: "第4屆第8次定期會 第100號" },
  { ...bill, id: 4, case_number: "第4屆 第8次 定期會 第101號", event_date: "2026-08-06" },
  { ...bill, id: 5, source_id: "N-COUNCIL-TPE", case_number: "第4屆 第8次 定期會 第1號" },
  { ...bill, id: 6, source_id: "N-COUNCIL-TXG-QA", kind: "council_qa", case_number: "第4屆第8次定期會 業務質詢", event_date: "2026-08-06" },
  { ...bill, id: 7, case_number: "臨時提案" },
];
const target = { session: "第4屆第8次定期會", record_ids: [1, 3] };
const lead = "本頁 2 筆第4屆第8次定期會議案可參考同會期審查場次：本站收錄的「各委員會審查議案」議事錄日期為 ";

test("selects the most common undated Taichung bill session, breaking ties by input order", () => {
  assert.deepEqual(txgBillReviewSession(records), target);
  assert.deepEqual(txgBillReviewSession([records[1], records[0]]), { session: "第4屆第7次定期會", record_ids: [2] });
  for (const input of [null, [], records.slice(3)]) assert.equal(txgBillReviewSession(input), null);
});

test("summarizes distinct review days and preserves evidence IDs", () => {
  assert.deepEqual(councilBillReviewDatesSentence(target, [
    { day: "2026-08-06", id: 50 }, { day: "2026-08-03", id: 40 },
    { day: "bad", id: 9 }, { day: "2026-08-04", id: "x" }, null,
  ]), {
    text: BILL_REVIEW_DATES_PREFIX + lead + "2026-08-03 至 2026-08-06（共 2 個會議日）。" + BILL_REVIEW_DATES_NOTE,
    record_ids: [1, 3, 40, 50],
  });
  assert.deepEqual(councilBillReviewDatesSentence(target, [{ day: "2026-08-06", id: 50 }]), {
    text: BILL_REVIEW_DATES_PREFIX + lead + "2026-08-06。" + BILL_REVIEW_DATES_NOTE,
    record_ids: [1, 3, 50],
  });
  assert.deepEqual(councilBillReviewDatesSentence(target, [{ day: "2026-08-06", id: 50 }, { day: "2026-08-06", id: 1 }]).record_ids, [1, 3]);
  assert.equal(councilBillReviewDatesSentence(null, []), null);
  assert.equal(councilBillReviewDatesSentence(target, []), null);
  assert.equal(councilBillReviewDatesSentence(target, [null, { day: "bad", id: 9 }]), null);
});

test("ask handler queries review dates immediately after catalog councilors", () => {
  const source = readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("txgBillReviewSession(result.records)"));
  assert.ok(source.includes("councilBillReviewDatesSentence("));
  assert.ok(source.includes('" 各委員會審查議案"'));
  assert.match(source, /if \(catalogCouncilors !== null\) answer\.sentences\.splice\(1, 0, catalogCouncilors\);\s+const reviewTarget = txgBillReviewSession\(result\.records\);/);
  assert.ok(source.indexOf("const reviewTarget =") < source.indexOf("const replyGap ="));
});
