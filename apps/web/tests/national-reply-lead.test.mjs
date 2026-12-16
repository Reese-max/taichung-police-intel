import test from "node:test";
import assert from "node:assert/strict";

const { leadTemplateAnswer, asksHowPoliceAnswered } = await import(new URL("../../../workers/query-gateway/src/national-lead.js", import.meta.url));
const A = { id: 1, kind: "council_qa", event_date: "2025-03-01", proposer: "王小明", title: "監視器增設", outcome: "將持續檢討", authority: "警察局" };
const B = { id: 2, kind: "council_qa", event_date: "2026-05-10", proposer: "李大華議員", title: "路口監視器", outcome: "本局已編列預算增設路口監視器", authority: "警察局" };
const sentences = [{ text: "共找到 2 筆。", record_ids: [] }, { text: "警察局答復時間軸：x", record_ids: [1, 2] }];
const question = "臺中市警察局對監視器的質詢怎麼答？";
const lead = (records, q = question) => leadTemplateAnswer(sentences, records, [], {}, q)[0];

test("latest police reply leads with its cited record", () => {
  assert.deepEqual(lead([A, B]), { text: "警察局最近一次答復在 2026-05-10，李大華議員問「路口監視器」時答「本局已編列預算增設路口監視器」。", record_ids: [2] });
});

test("reply gaps, other questions and four-argument calls retain the summary", () => {
  assert.ok(lead([A, B], "哪些監視器質詢還查不到答復？").text.startsWith("本頁有 2 筆議會"));
  assert.ok(lead([A, B], "哪些議員問過監視器？").text.startsWith("本頁有 2 筆議會"));
  assert.ok(leadTemplateAnswer(sentences, [A, B], [], {})[0].text.startsWith("本頁有 2 筆議會"));
});

test("reply and title are shortened by code point", () => {
  const text = lead([{ ...B, outcome: "答".repeat(60), title: "題".repeat(30) }]).text;
  assert.ok(text.includes(`「${"答".repeat(39)}…」`));
  assert.ok(text.includes(`「${"題".repeat(19)}…」`));
});

test("undated replies and bills retain appropriate leads", () => {
  assert.equal(lead([{ id: 3, kind: "council_qa", title: "酒駕", outcome: "加強取締" }]).text, "警察局最近一次答復在 日期未標示，被問到「酒駕」時答「加強取締」。");
  assert.equal(lead([{ id: 4, kind: "bill", title: "增設監視器案", outcome: "通過" }]).text, "本頁 1 筆議會議案紀錄只收審查結果，未收錄警察局對這些議案的說明或答復內容；最近一筆是 日期未標示「增設監視器案」，結果「通過」。");
});

test("detects reply questions while excluding gaps and non-strings", () => {
  assert.equal(asksHowPoliceAnswered("怎麼答"), true);
  assert.equal(asksHowPoliceAnswered("還沒有明確答復的有哪些"), false);
  assert.equal(asksHowPoliceAnswered(null), false);
});

test("preserves page order on date ties and quotes verbatim up to delimiters", () => {
  const first = { ...A, event_date: "2026-05-10T12:00:00", title: " 題，目「後續 ", outcome: " 原文，保留！\n後續 " };
  assert.deepEqual(lead([first, B]), { text: "警察局最近一次答復在 2026-05-10，王小明議員問「題，目」時答「原文，保留！」。", record_ids: [1] });
  assert.ok(lead([{ ...A, outcome: "  " }]).text.startsWith("本頁有 1 筆議會"));
});
