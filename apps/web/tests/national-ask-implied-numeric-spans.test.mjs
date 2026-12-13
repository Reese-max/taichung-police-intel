import assert from "node:assert/strict";
import test from "node:test";
import { impliedDateRange } from "../../../workers/query-gateway/src/national-ask.js";

test("implied date ranges parse numeric month, week and year spans", () => {
  const day = "2026-12-07";
  assert.deepEqual(impliedDateRange("近6個月臺中市詐騙質詢", day), { from: "2026-06-10", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("過去6個月", day), { from: "2026-06-10", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("最近6個月", day), { from: "2026-06-10", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近６個月", day), { from: "2026-06-10", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近四個月", day), { from: "2026-08-09", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近12個月", day), { from: "2025-12-12", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近十二個月", day), { from: "2025-12-12", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近三個月", day), { from: "2026-09-08", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近4週", day), { from: "2026-11-09", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("過去六週", day), { from: "2026-10-26", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近10年", day), { from: "2016-12-09", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("過去十年", day), { from: "2016-12-09", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("近兩年", day), { from: "2024-12-07", to: "2026-12-07" });
  assert.deepEqual(impliedDateRange("過去50年", day), {});
});
