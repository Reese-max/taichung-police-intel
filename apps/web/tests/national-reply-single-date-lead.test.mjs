import test from "node:test";
import assert from "node:assert/strict";

const { replyChangeLeadSentence } = await import(new URL("../../../workers/query-gateway/src/national-reply-change-lead.js", import.meta.url));
const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));

const E1 = { id: 11, kind: "council_qa", event_date: "2023-04-01", proposer: "王小明", title: "路口監視器", outcome: "本局將評估增設", authority: "警察局" };
const E2 = { id: 12, kind: "council_qa", event_date: "2023-04-01T09:00:00", title: "監視器", outcome: "持續檢討" };
const U = { id: 14, kind: "council_qa", title: "監視器", outcome: "未標日期" };

const Q1 = "臺中市警察局對「增設路口監視器」的質詢，過去怎麼答？前後說法一致嗎？";
const SINGLE = "警察局在本頁只有 2023-04-01 這一天的答復，無法比對前後說法是否一致；當天答「本局將評估增設」。";

test("a single dated reply says the comparison cannot be made", () => {
  assert.deepEqual(replyChangeLeadSentence([E1, U], Q1), { text: SINGLE, record_ids: [11] });
});

test("several replies sharing one day still cannot be compared", () => {
  const lead = replyChangeLeadSentence([E1, E2], Q1);
  assert.equal(lead.text, SINGLE);
  assert.deepEqual(lead.record_ids, [11, 12]);
});

test("the authority name comes from the first candidate and defaults to 警察局", () => {
  assert.ok(replyChangeLeadSentence([{ ...E1, authority: undefined }], Q1).text.startsWith("警察局在本頁只有 "));
  assert.ok(replyChangeLeadSentence([{ ...E1, authority: "臺中市政府警察局" }], Q1).text.startsWith("臺中市政府警察局在本頁只有 "));
});

test("a long same-day outcome is shortened in text and kept in source_text", () => {
  const lead = replyChangeLeadSentence([{ ...E1, outcome: "答".repeat(150) }], Q1);
  assert.ok(lead.text.includes(`「${"答".repeat(23)}…」`));
  assert.ok(lead.source_text.includes(`「${"答".repeat(119)}…」`));
});

test("record_ids list every same-day candidate up to five", () => {
  const records = [1, 2, 3, 4, 5, 6, 7].map(id => ({ ...E1, id }));
  assert.deepEqual(replyChangeLeadSentence(records, Q1).record_ids, [1, 2, 3, 4, 5]);
});

test("still null without dated replies, a change word, or a reply question", () => {
  assert.equal(replyChangeLeadSentence([U], Q1), null);
  assert.equal(replyChangeLeadSentence([E1], "臺中市警察局對監視器的質詢怎麼答？"), null);
  assert.equal(replyChangeLeadSentence([E1], "臺中市議員前後問過幾次監視器？"), null);
});

test("leadTemplateAnswer uses the single-day lead for consistency questions", () => {
  const sentences = [{ text: "共找到 2 筆。", record_ids: [] }, { text: "警察局答復時間軸：x", record_ids: [11] }];
  assert.equal(leadTemplateAnswer(sentences, [E1, U], [], {}, Q1)[0].text, SINGLE);
});
