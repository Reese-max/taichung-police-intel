import assert from "node:assert/strict";
import test from "node:test";
import { verifyLlmAnswerSentences } from "../../../workers/query-gateway/src/national-ask.js";

const R1 = { id: 1, event_date: "2026-03-05T00:00:00", jurisdiction: "臺中市", title: "詐騙防制質詢", outcome: "警察局答復將加強宣導，已破獲35件", case_number: "第4屆第3次定期會" };
const R2 = { id: 2, event_date: "2026-04-10", jurisdiction: "臺中市", title: "交通改善", outcome: null, case_number: "" };

const one = item => verifyLlmAnswerSentences([item], [R1, R2]);

test("verifyLlmAnswerSentences keeps sentences citing an allowed ROC year", () => {
  assert.deepEqual(one({ text: "115年警察局答復已破獲35件。", record_ids: [1] }),
    [{ text: "115年警察局答復已破獲35件。", record_ids: [1] }]);
  assert.deepEqual(one({ text: "民國115年3月警察局答復將加強宣導。", record_ids: [1] }),
    [{ text: "民國115年3月警察局答復將加強宣導。", record_ids: [1] }]);
  assert.deepEqual(one({ text: "臺中市議會115年度審議交通改善案。", record_ids: [2] }),
    [{ text: "臺中市議會115年度審議交通改善案。", record_ids: [2] }]);
});

test("verifyLlmAnswerSentences still drops wrong ROC years, bare numbers, and wrong dates", () => {
  assert.equal(one({ text: "114年警察局答復已破獲35件。", record_ids: [1] }), null);
  assert.equal(one({ text: "警察局答復已破獲115件。", record_ids: [1] }), null);
  assert.equal(one({ text: "115年3月6日警察局答復將加強宣導。", record_ids: [1] }), null);
});
