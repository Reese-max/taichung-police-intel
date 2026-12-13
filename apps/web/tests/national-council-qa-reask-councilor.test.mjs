import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

import { councilQaFollowupReaskSentence, REASK_PREFIX, REASK_NOTE } from "../../../workers/query-gateway/src/national-forecast.js";

const A = { id: 1, kind: "council_qa", proposer: "王明哲", event_date: "2026-03-01", title: "王明哲議員問警察局：路口監視器故障", outcome: "將於會後提供監視器維修清單" };
const B = { id: 2, kind: "council_qa", proposer: "王明哲", event_date: "2026-05-20", title: "王明哲議員問警察局：監視器修好了嗎", outcome: "已修復八成" };
const C = { id: 5, kind: "council_qa", proposer: "李大華", event_date: "2026-04-01", title: "李大華議員問警察局：詐騙案件", outcome: "會後提供詐騙統計" };
const D = { id: 6, kind: "council_qa", proposer: "李大華", event_date: "2026-06-01", title: "李大華議員問警察局：詐騙車手", outcome: "持續查緝" };

test("reask sentence scopes commitment pairs to the named councilor", () => {
  assert.deepEqual(councilQaFollowupReaskSentence([A, B, C, D], { councilor: "王明哲" }), {
    text: REASK_PREFIX + "只計王明哲議員，王明哲議員 2026-03-01 獲答「將於會後提供監視器維修清單」（承諾用語：會後提供），之後 2026-05-20 再問「監視器」。" + REASK_NOTE,
    record_ids: [1, 2],
  });
});

test("reask sentence scoped to a councilor does not fall back to other councilors' pairs", () => {
  assert.deepEqual(councilQaFollowupReaskSentence([A, C, D], { councilor: "王明哲" }), {
    text: REASK_PREFIX + "只計王明哲議員，本頁 1 筆含承諾用語的答復，查不到同一議員之後再問同一警政詞的紀錄。" + REASK_NOTE,
    record_ids: [1],
  });
});

test("reask sentence stays unscoped without a matching councilor", () => {
  const expected = {
    text: REASK_PREFIX + "李大華議員 2026-04-01 獲答「會後提供詐騙統計」（承諾用語：會後提供），之後 2026-06-01 再問「詐騙」；王明哲議員 2026-03-01 獲答「將於會後提供監視器維修清單」（承諾用語：會後提供），之後 2026-05-20 再問「監視器」。" + REASK_NOTE,
    record_ids: [5, 6, 1, 2],
  };
  for (const options of [undefined, null, {}, { councilor: "" }, { councilor: null }, { councilor: "陳一二" }]) {
    assert.deepEqual(councilQaFollowupReaskSentence([A, B, C, D], options), expected);
  }
});

test("national-ask passes the named councilor to the reask sentence", () => {
  const source = fs.readFileSync(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
  assert.ok(source.includes("councilQaFollowupReaskSentence(result.records, { councilor: councilorName })"));
});
