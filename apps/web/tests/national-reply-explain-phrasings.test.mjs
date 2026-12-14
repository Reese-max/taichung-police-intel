import test from "node:test";
import assert from "node:assert/strict";

const { asksAboutReply } = await import(new URL("../../../workers/query-gateway/src/national-reply-gap.js", import.meta.url));
const { asksHowPoliceAnswered, leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));

test("asksAboutReply treats 怎麼說明, 如何說明, 怎麼說 and 答詢 as reply questions", () => {
  assert.equal(asksAboutReply("臺中市警察局對監視器質詢在審查會上怎麼說明？"), true);
  assert.equal(asksAboutReply("局長當時如何說明？"), true);
  assert.equal(asksAboutReply("警察局長怎麼說？"), true);
  assert.equal(asksAboutReply("警察局 答詢 時提到什麼？"), true);
  assert.equal(asksAboutReply("桃園市警察局如何說明酒駕取締？"), true);
});

test("asksAboutReply still rejects 說服, 說明會 and non-questions", () => {
  assert.equal(asksAboutReply("這是怎麼回事"), false);
  assert.equal(asksAboutReply("議案統計"), false);
  assert.equal(asksAboutReply("如何說服民眾配合臨檢"), false);
  assert.equal(asksAboutReply("說明會在哪裡舉行"), false);
  assert.equal(asksAboutReply(null), false);
});

test("asksHowPoliceAnswered treats 怎麼說明 as a reply question", () => {
  assert.equal(asksHowPoliceAnswered("臺中市警察局對監視器質詢在審查會上怎麼說明？"), true);
});

test("leadTemplateAnswer leads with the latest police reply for 怎麼說明 phrasing", () => {
  const result = leadTemplateAnswer(
    [{ text: "共找到 1 筆。", record_ids: [] }, { text: "警察局答復時間軸：x", record_ids: [2] }],
    [{ id: 2, kind: "council_qa", event_date: "2026-05-10", proposer: "李大華", title: "路口監視器", outcome: "本局已編列預算增設路口監視器", authority: "警察局" }],
    [], {},
    "臺中市警察局對監視器質詢在審查會上怎麼說明？"
  );
  assert.ok(result[0].text.startsWith("警察局最近一次答復在 2026-05-10"));
});
