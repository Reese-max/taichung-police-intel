import assert from "node:assert/strict";
import test from "node:test";
import { splitKeyword } from "../../../workers/query-gateway/src/national-ask.js";

test("splitKeyword drops question and reply-phrasing words", () => {
  assert.equal(splitKeyword("警察局怎麼答復詐騙"), null);
  const split = splitKeyword("局長怎麼答復監視器路燈");
  assert.equal(typeof split, "string");
  const parts = split.split(" ");
  assert.ok(parts.length >= 2);
  assert.ok(parts.includes("路燈"));
  for (const part of parts) {
    assert.ok(!part.includes("怎麼"));
    assert.ok(!part.includes("答復"));
    assert.ok(!part.includes("局長"));
  }
});

test("splitKeyword keeps topical words", () => {
  const split = splitKeyword("監視器路燈");
  assert.equal(typeof split, "string");
  assert.ok(split.split(" ").includes("路燈"));
  assert.equal(splitKeyword("詐騙"), null);
});
