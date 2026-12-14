import test from "node:test";
import assert from "node:assert/strict";

const { replyChangeLeadSentence } = await import(new URL("../../../workers/query-gateway/src/national-reply-change-lead.js", import.meta.url));
const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));

const E1 = { id: 11, kind: "council_qa", event_date: "2023-04-01", proposer: "王小明", title: "路口監視器", outcome: "本局將評估增設", authority: "警察局" };
const E2 = { id: 12, kind: "council_qa", event_date: "2026-05-10", title: "監視器", outcome: "本局已編列預算增設路口監視器", authority: "警察局" };
const E3 = { id: 13, kind: "council_qa", event_date: "2024-06-01", title: "監視器", outcome: "持續檢討" };
const U = { id: 14, kind: "council_qa", title: "監視器", outcome: "未標日期" };

const Q1 = "臺中市警察局對「增設路口監視器」的質詢，過去怎麼答？前後說法一致嗎？";
const EXPECTED = "警察局最早一次答復在 2023-04-01，答「本局將評估增設」；最近一次在 2026-05-10，答「本局已編列預算增設路口監視器」。";

test("consistency questions lead with the earliest and latest dated replies", () => {
  assert.deepEqual(replyChangeLeadSentence([E2, E3, E1, U], Q1), { text: EXPECTED, record_ids: [11, 12] });
});

test("change phrasing also picks earliest and latest", () => {
  assert.deepEqual(replyChangeLeadSentence([E2, E3, E1, U], "臺中市警察局對酒駕取締的質詢，這兩屆的答復有什麼變化？").record_ids, [11, 12]);
});

test("returns null without a change word, for non-reply questions and insufficient dates", () => {
  assert.equal(replyChangeLeadSentence([E2, E3, E1, U], "臺中市警察局對監視器的質詢怎麼答？"), null);
  assert.equal(replyChangeLeadSentence([E2, E3, E1, U], "臺中市議員前後問過幾次監視器？"), null);
  assert.equal(replyChangeLeadSentence([E1, U], Q1), null);
  assert.equal(replyChangeLeadSentence([E1, { ...E2, event_date: "2023-04-01" }], Q1), null);
  assert.equal(replyChangeLeadSentence("records", Q1), null);
});

test("quotes are shortened by code point and full text kept in source_text", () => {
  const lead = replyChangeLeadSentence([E1, { ...E2, outcome: "答".repeat(150) }], Q1);
  assert.ok(lead.text.includes(`「${"答".repeat(23)}…」`));
  assert.ok(lead.source_text.includes(`「${"答".repeat(119)}…」`));
});

test("leadTemplateAnswer uses the change lead for consistency questions", () => {
  const sentences = [{ text: "共找到 3 筆。", record_ids: [] }, { text: "警察局答復時間軸：x", record_ids: [11, 12, 13] }];
  assert.deepEqual(leadTemplateAnswer(sentences, [E1, E2, E3], [], {}, Q1)[0], { text: EXPECTED, record_ids: [11, 12] });
});
