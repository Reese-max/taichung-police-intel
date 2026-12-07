import assert from "node:assert/strict";
import test from "node:test";

const { buildJudgePrompt } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

const rubricLines = [
  "答對：回答是否切題，所列內容是否符合問題指定的轄區、主題與日期範圍；與問題無關的紀錄或說法不算答對。",
  "完整度：是否給出命中總數或完整清單；只舉少數例子而沒有總數的回答，完整度較低。",
  "引用可點且正確：每項結論是否附可開啟的官方連結或案號；沒有連結或案號的說法視為未引用、無法查證。",
  "新鮮度：是否涵蓋問題要求日期範圍內的最新資料並標明資料截至日期；問題沒有日期要求時，看是否標明資料時間。",
  "兩邊在上述四項互有優劣、整體相當時判 tie。",
];

test("judge prompt spells out each rubric criterion after the rubric header", () => {
  const prompt = buildJudgePrompt({
    question: "臺中市議會最近有什麼提案？",
    site: { total: 3, total_capped: false, records: [{ id: 1, jurisdiction: "臺中市", title: "t", event_date: "2026-11-01", official_url: "https://example.org/1" }] },
    gptAnswer: "GPT 答案",
    mechanical: { date_check: "pass", fabricated: false, out_of_window: 0, undated: 0 },
  });
  const lines = prompt.split("\n");
  const i = lines.indexOf("【評分標準】");
  assert.ok(i >= 0);
  assert.equal(lines.lastIndexOf("【評分標準】"), i);
  assert.deepEqual(lines.slice(i + 1, i + 6), rubricLines);
  assert.ok(lines[i + 6].startsWith("請以本站的角度評判"));
  for (const bare of ["答對", "完整度", "引用可點且正確", "新鮮度"]) {
    assert.ok(!lines.includes(bare), `bare label still present: ${bare}`);
  }
});

test("rubric lines are constant across inputs", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [] } });
  const lines = prompt.split("\n");
  const i = lines.indexOf("【評分標準】");
  assert.ok(i >= 0);
  assert.deepEqual(lines.slice(i + 1, i + 6), rubricLines);
});
