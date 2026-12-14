import test from "node:test";
import assert from "node:assert/strict";

const { pledgeLeadSentence } = await import(new URL("../../../workers/query-gateway/src/national-pledge-lead.js", import.meta.url));
const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));

const A = { id: 1, kind: "council_qa", event_date: "2025-03-01", proposer: "王小明", title: "監視器", outcome: "本局會後提供書面資料", authority: "警察局" };
const B = { id: 2, kind: "council_qa", event_date: "2026-05-10", title: "路口監視器", outcome: "本局已增設監視器" };
const C = { id: 3, kind: "council_qa", event_date: "2026-01-02", proposer: "陳美玲議員", title: "警察宿舍整建", outcome: "將於會後提供整建時程", authority: "警察局" };
const D = { id: 4, kind: "council_qa", event_date: "2026-09-01", title: "交通事故", outcome: "本局會加強路口巡邏" };

const qFollowup = "臺中市警察局在最近一次業務質詢中，答應會後提供哪些資料給哪位議員？";
const qImprovement = "桃園市警察局長在工作報告中承諾要改善的事項有哪些？";
const qReply = "臺中市警察局對監視器的質詢怎麼答？";
const qReask = "臺中市警察局過去承諾過的事，議員後來有再追問嗎？";

test("pledgeLeadSentence leads with latest follow-up pledge record", () => {
  assert.deepEqual(pledgeLeadSentence([A, B, C], qFollowup), {
    text: "警察局最近一次答應會後追蹤在 2026-01-02，陳美玲議員問「警察宿舍整建」時答「將於會後提供整建時程」（承諾用語：會後提供）。",
    record_ids: [3],
  });
});

test("pledgeLeadSentence leads with latest improvement pledge record", () => {
  assert.deepEqual(pledgeLeadSentence([B, D], qImprovement), {
    text: "警察局最近一次答應改善在 2026-09-01，被問到「交通事故」時答「本局會加強路口巡邏」（承諾用語：會加強）。",
    record_ids: [4],
  });
});

test("pledgeLeadSentence returns null for non-pledge questions and invalid inputs", () => {
  assert.equal(pledgeLeadSentence([A, B, C], qReply), null);
  assert.equal(pledgeLeadSentence([A, B, C], qReask), null);
  assert.equal(pledgeLeadSentence([B], qFollowup), null);
  assert.equal(pledgeLeadSentence(null, qFollowup), null);
});

test("pledgeLeadSentence clips text and source_text by code point", () => {
  const longC = { ...C, outcome: "會後提供" + "資".repeat(150) };
  const result = pledgeLeadSentence([longC], qFollowup);
  assert.ok(result.text.includes(`「會後提供${"資".repeat(35)}…」`));
  assert.ok(result.source_text.includes(`「會後提供${"資".repeat(115)}…」`));
});

test("leadTemplateAnswer puts pledge lead first and keeps intent sentence after", () => {
  const sentences = [
    { text: "共找到 3 筆。", record_ids: [] },
    { text: "答復中含會後追蹤承諾的 2 筆：x", record_ids: [1, 3] },
  ];
  const result = leadTemplateAnswer(sentences, [A, B, C], [], {}, qFollowup);
  assert.deepEqual(result[0], {
    text: "警察局最近一次答應會後追蹤在 2026-01-02，陳美玲議員問「警察宿舍整建」時答「將於會後提供整建時程」（承諾用語：會後提供）。",
    record_ids: [3],
  });
  assert.ok(result[1].text.startsWith("答復中含會後追蹤承諾"));
});