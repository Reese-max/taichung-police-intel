import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";
import { leadTemplateAnswer } from "../../../workers/query-gateway/src/national-lead.js";
import { chatAnswerSources, chatLeadFirstAnswer } from "../lib/national-chat.js";

const qa = { id: 1, kind: "council_qa", jurisdiction: "臺中市", proposer: "林議員", title: "議員就詐騙質詢警察局" + "內容".repeat(40), outcome: "警察局答覆" + "內容".repeat(40), event_date: "2026-08-31" };
const bill = { id: 2, kind: "bill", jurisdiction: "立法院", title: "警察職權行使法第八條修正草案" };
for (const [name, records, options] of [
  ["council Q&A", [qa], { asks_interpellation: true }],
  ["undated bills with dropped range", [bill], { dropped_range: { from: "2025-12-14", to: "2026-12-14" } }],
  ["mixed records", [qa, bill], {}],
]) {
  test(name + " opens with a short cited answer", () => {
    const built = buildAskAnswer(records, options);
    const answer = { kind: "template", sentences: leadTemplateAnswer(built.sentences, records) };
    const rendered = chatAnswerSources(chatLeadFirstAnswer(answer), records);
    const lead = rendered.sentences[0];
    assert.ok(Array.from(lead.text).length <= 80);
    assert.doesNotMatch(lead.text, /查詢調整|查詢條件|期間查不到/);
    for (const match of lead.text.matchAll(/「([^」]*)」/g)) assert.ok(Array.from(match[1]).length <= 40);
    assert.ok(lead.refs.length > 0);
    assert.ok(answer.sentences[0].record_ids.every(id => records.some(row => row.id === id)));
    if (records.includes(qa)) {
      const excerpt = answer.sentences.find(s => s.text.startsWith("質詢問答"));
      for (const match of excerpt.text.matchAll(/「([^」]*)」/g)) assert.ok(Array.from(match[1]).length <= 40);
      assert.equal(rendered.sources.find(source => source.id === qa.id).outcome, qa.outcome);
    }
    if (options.dropped_range) assert.ok(answer.sentences.slice(2).some(s => s.text.includes("期間查不到")));
  });
}

test("no results still start with what was not found", () => {
  const answer = buildAskAnswer([]);
  assert.equal(leadTemplateAnswer(answer.sentences, [])[0].text, "查不到符合條件的紀錄。");
});
