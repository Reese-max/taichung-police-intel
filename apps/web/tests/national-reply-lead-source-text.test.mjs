import test from "node:test";
import assert from "node:assert/strict";

const { leadTemplateAnswer } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));
const sentences = [{ text: "共找到 1 筆。", record_ids: [] }, { text: "警察局答復時間軸：x", record_ids: [9] }];
const question = "臺中市警察局對監視器的質詢怎麼答？";
const lead = record => leadTemplateAnswer(sentences, [record], [], {}, question)[0];
const base = { id: 9, kind: "council_qa", event_date: "2026-05-10", proposer: "李大華", title: "路口監視器", outcome: "本局已編列預算增設路口監視器", authority: "警察局" };

test("source_text carries the full police reply while text stays clipped", () => {
  const result = lead({ ...base, title: "題".repeat(30), outcome: "答".repeat(100) });
  assert.equal(result.text, `警察局最近一次答復在 2026-05-10，李大華議員問「${"題".repeat(19)}…」時答「${"答".repeat(39)}…」。`);
  assert.equal(result.source_text, `警察局最近一次答復在 2026-05-10，李大華議員問「${"題".repeat(30)}」時答「${"答".repeat(100)}」。`);
  assert.deepEqual(result.record_ids, [9]);
});

test("source_text caps the reply at 120 chars and the title at 60", () => {
  const result = lead({ ...base, title: "題".repeat(70), outcome: "答".repeat(130) });
  assert.ok(result.source_text.includes(`「${"答".repeat(119)}…」`));
  assert.ok(result.source_text.includes(`「${"題".repeat(59)}…」`));
});

test("omits source_text when the lead is not clipped", () => {
  const result = lead(base);
  assert.equal(Object.hasOwn(result, "source_text"), false);
  assert.equal(result.text, "警察局最近一次答復在 2026-05-10，李大華議員問「路口監視器」時答「本局已編列預算增設路口監視器」。");
});

test("delimiter cut still applies inside source_text", () => {
  const result = lead({ ...base, title: "題".repeat(70), outcome: "原文，保留！\n後續" + "字".repeat(60) });
  assert.ok(result.source_text.includes("時答「原文，保留！」"));
});
