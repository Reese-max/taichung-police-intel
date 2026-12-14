import test from "node:test";
import assert from "node:assert/strict";

const { figuresLeadSentence } = await import(new URL("../../../workers/query-gateway/src/national-figures-lead.js", import.meta.url));
const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));

const F1 = { id: 21, kind: "council_qa", event_date: "2025-03-01", proposer: "王小明", title: "監視器", outcome: "本局將評估增設", authority: "警察局" };
const F2 = { id: 22, kind: "council_qa", event_date: "2024-08-15", title: "監視器", outcome: "本局預計115年底前增設30支監視器", authority: "臺中市政府警察局" };
const F3 = { id: 23, kind: "council_qa", event_date: "2023-01-10", title: "監視器", outcome: "已完成120處路口" };
const F4 = { id: 24, kind: "council_qa", event_date: "2026-01-01", title: "監視器", outcome: "持續檢討" };
const F5 = { id: 25, kind: "council_qa", title: "監視器", outcome: "增設50支" };

const Q = "臺中市警察局對監視器的質詢答復有提到具體數字或時程嗎？";
const EXPECTED = { text: "臺中市政府警察局最近一次提到數字或時程的答復在 2024-08-15，答「本局預計115年底前增設30支監視器」，提到「115年底」「30支」。", record_ids: [22] };

test("figure questions lead with the latest dated reply that cites a figure", () => {
  assert.deepEqual(figuresLeadSentence([F1, F2, F3, F4, F5], Q), EXPECTED);
});

test("returns null without a figure word, for non-reply questions, without dated figures, or non-array records", () => {
  assert.equal(figuresLeadSentence([F1, F2, F3, F4, F5], "臺中市警察局對監視器的質詢怎麼答？"), null);
  assert.equal(figuresLeadSentence([F1, F2, F3, F4, F5], "臺中市議員問過監視器的數字嗎？"), null);
  assert.equal(figuresLeadSentence([F1, F4, F5], Q), null);
  assert.equal(figuresLeadSentence("records", Q), null);
});

test("quotes are shortened by code point and full text kept in source_text", () => {
  const lead = figuresLeadSentence([{ ...F2, outcome: "30支" + "答".repeat(150) }], Q);
  assert.ok(lead.text.includes(`「30支${"答".repeat(36)}…」`));
  assert.ok(lead.source_text.includes(`「30支${"答".repeat(116)}…」`));
});

test("leadTemplateAnswer uses the figures lead for figure questions", () => {
  const sentences = [{ text: "共找到 5 筆。", record_ids: [] }, { text: "答復摘錄中提到的數字與時程：x", record_ids: [22, 23] }];
  assert.deepEqual(leadTemplateAnswer(sentences, [F1, F2, F3, F4, F5], [], {}, Q)[0], EXPECTED);
});

test("the reply-change lead still wins for consistency questions", () => {
  const sentences = [{ text: "共找到 5 筆。", record_ids: [] }, { text: "答復摘錄中提到的數字與時程：x", record_ids: [22, 23] }];
  const lead = leadTemplateAnswer(sentences, [F1, F2, F3, F4, F5], [], {}, "臺中市警察局對監視器的答復前後一致嗎？提到的數字有變嗎？")[0];
  assert.deepEqual(lead.record_ids, [23, 24]);
});
