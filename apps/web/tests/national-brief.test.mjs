import assert from "node:assert/strict";
import test from "node:test";
import { buildBriefUrl, validateBriefResponse } from "../lib/national-brief.js";

const response = () => ({ brief: { week: "2026-11-30", created_at: "2026-11-30T01:02:03.000Z", ai: true, model: "MiniMax-M2.7", notice: "請覆核", items: [{ heading: "議題", summary: "摘要", records: [{ id: 1, title: "標題", jurisdiction: "臺中市", kind: "bill", event_date: null, official_url: "https://example.org/a" }] }] } });

test("brief URL follows gateway rules", () => {
  assert.equal(buildBriefUrl("https://example.org/base/query/"), "https://example.org/base/national/brief");
  assert.equal(buildBriefUrl("http://localhost:1234/query"), "http://localhost:1234/national/brief");
  for (const url of ["", "http://example.org", "https://user:pass@example.org", "https://example.org/?x=1", "https://example.org/#x"]) assert.throws(() => buildBriefUrl(url));
});

test("week must be a valid Monday", () => {
  for (const week of ["2026-11-29", "2026-12-01", "2026-02-30"]) {
    const value = response();
    value.brief.week = week;
    assert.throws(() => validateBriefResponse(value));
  }
  assert.equal(validateBriefResponse(response()).brief.week, "2026-11-30");
});

test("validates contract and sanitizes unsafe URLs", () => {
  assert.deepEqual(validateBriefResponse({ brief: null }), { brief: null });
  assert.deepEqual(validateBriefResponse(response()), response());
  const unsafe = response(); unsafe.brief.items[0].records[0].official_url = "javascript:alert(1)";
  assert.equal(validateBriefResponse(unsafe).brief.items[0].records[0].official_url, null);
  for (const mutate of [
    x => { x.brief.created_at = "November 30, 2026"; },
    x => { x.brief.created_at = "2026-11-30"; },
    x => { x.brief.created_at = "2026-02-30T01:02:03Z"; },
    x => { x.brief.items[0].records[0].official_url = 42; },
    x => { x.brief.items[0].records[0].official_url = null; },
    x => { x.brief.week = "2026-2-30"; },
    x => { x.brief.ai = "true"; },
    x => { x.brief.items = {}; },
    x => { x.brief.model = "other"; },
    x => { delete x.brief.items[0].records[0].event_date; },
  ]) { const value = response(); mutate(value); assert.throws(() => validateBriefResponse(value)); }
  assert.throws(() => validateBriefResponse({}));
});

test("rejects a week that is not a Monday", () => {
  for (const week of ["2026-12-06", "2026-12-08"]) {
    const json = response();
    json.brief.week = week;
    assert.throws(() => validateBriefResponse(json), /INVALID_RESPONSE/);
  }
});
