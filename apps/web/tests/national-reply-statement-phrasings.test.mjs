import test from "node:test";
import assert from "node:assert/strict";

const { asksAboutReply } = await import(new URL("../../../workers/query-gateway/src/national-reply-gap.js", import.meta.url));
const { asksHowPoliceAnswered, leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));

test("asksAboutReply treats police-subject statement phrasings as reply questions", () => {
  assert.equal(asksAboutReply("臺中市警察局長對詐騙說了什麼？"), true);
  assert.equal(asksAboutReply("警方對路口監視器的立場是什麼？"), true);
  assert.equal(asksAboutReply("桃園市警察局怎麼表示酒駕取締？"), true);
  assert.equal(asksAboutReply("局長在議會講過哪些警力不足的話？"), true);
  assert.equal(asksAboutReply("警察局對警察宿舍有何表示"), true);
  assert.equal(asksAboutReply("警方 態度 如何"), true);
});

test("asksAboutReply still rejects councilor statements, non-statements and non-questions", () => {
  assert.equal(asksAboutReply("議員說了什麼？"), false);
  assert.equal(asksAboutReply("王大明議員在警察局業務質詢說了什麼？"), false);
  assert.equal(asksAboutReply("警察局長是誰？"), false);
  assert.equal(asksAboutReply("說明會在哪裡舉行"), false);
  assert.equal(asksAboutReply("這是怎麼回事"), false);
  assert.equal(asksAboutReply("議案統計"), false);
  assert.equal(asksAboutReply(null), false);
});

test("asksHowPoliceAnswered treats 局長說了什麼 phrasing as a reply question", () => {
  assert.equal(asksHowPoliceAnswered("臺中市警察局長對詐騙說了什麼？"), true);
});

test("leadTemplateAnswer leads with the latest police reply for 警方立場 phrasing", () => {
  const result = leadTemplateAnswer(
    [{ text: "共找到 1 筆。", record_ids: [] }, { text: "警察局答復時間軸：x", record_ids: [2] }],
    [{ id: 2, kind: "council_qa", event_date: "2026-05-10", proposer: "李大華", title: "路口監視器", outcome: "本局已編列預算增設路口監視器", authority: "警察局" }],
    [], {},
    "警方對路口監視器的立場是什麼？"
  );
  assert.ok(result[0].text.startsWith("警察局最近一次答復在 2026-05-10"));
});
