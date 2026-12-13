import assert from "node:assert/strict";
import test from "node:test";

const { KIND_LABELS, siteRecordLines, buildJudgePrompt } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));
const { askSite } = await import(new URL("../../../eval/ask-vs-gpt/run.mjs", import.meta.url));

const record = { id: 7, jurisdiction: "臺中市", case_number: "A1", event_date: "2026-11-01", title: "加強詐騙防制", official_url: "https://tccc.gov.tw/7", kind: "bill", outcome: "通過" };
const line = "[7] 臺中市 | A1 | 2026-11-01 | 加強詐騙防制 | https://tccc.gov.tw/7 | 類型 議會議案 | 結果 通過";

test("KIND_LABELS is a frozen label map", () => {
  assert.equal(KIND_LABELS.bill, "議會議案");
  assert.equal(KIND_LABELS.ly_interp, "立法院質詢");
  assert.equal(Object.isFrozen(KIND_LABELS), true);
});

test("record line appends kind label and outcome", () => {
  assert.deepEqual(siteRecordLines([record]), [line]);
});

test("kind without outcome appends only the kind label", () => {
  const [l] = siteRecordLines([{ id: 9, jurisdiction: "立法院", kind: "ly_interp" }]);
  assert.ok(l.endsWith(" | 類型 立法院質詢"));
  assert.ok(!l.includes("結果"));
});

test("unknown kind falls back to raw value and outcome is truncated to 120 chars", () => {
  const [l] = siteRecordLines([{ id: 10, kind: "foo", outcome: "x".repeat(130) }]);
  assert.ok(l.includes(" | 類型 foo"));
  assert.ok(l.includes(` | 結果 ${"x".repeat(120)}`));
  assert.ok(!l.includes("x".repeat(121)));
});

test("records without kind/outcome produce the unchanged line", () => {
  assert.deepEqual(siteRecordLines([{ id: 8 }]), ["[8] - | - | - | - | -"]);
});

test("judge prompt shows kind/outcome but never personal fields", () => {
  const prompt = buildJudgePrompt({ question: "q", site: { records: [{ ...record, proposer: "王小明" }] } });
  assert.ok(prompt.includes(line));
  assert.ok(!prompt.includes("王小明"));
});

test("askSite keeps kind and trimmed outcome, drops personal fields and empty values", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({
    parser: { kind: "llm" },
    records: [
      { id: 3, title: "t", jurisdiction: "臺中市", official_url: "https://example.org/3", kind: "bill", outcome: " 通過 ", proposer: "王小明" },
      { id: 4, title: "u", official_url: "https://example.org/4", kind: "", outcome: null },
    ],
  }), { status: 200 });
  const site = await askSite("q", { gatewayUrl: "https://gw.example", fetchImpl });
  assert.equal(site.records[0].kind, "bill");
  assert.equal(site.records[0].outcome, "通過");
  assert.ok(!("proposer" in site.records[0]));
  assert.ok(!("kind" in site.records[1]));
  assert.ok(!("outcome" in site.records[1]));
});
