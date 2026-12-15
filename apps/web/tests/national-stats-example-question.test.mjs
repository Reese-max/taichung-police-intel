import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { buildAskPath } from "../lib/national-search.js";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");

const start = page.indexOf("const EXAMPLE_QUESTIONS = [");
const block = start === -1 ? "" : page.slice(start, page.indexOf("];", start) + 2);

test("national page has the police statistics example question", () => {
  assert.ok(page.includes('{ label: "警政統計", question: "警政署最近的警政統計通報公布了哪些統計？" },'));
});

test("example questions block lists exactly eleven entries", () => {
  assert.notEqual(start, -1);
  assert.equal((block.match(/question: "/g) || []).length, 11);
});

test("police law order is the last example question", () => {
  const statsIndex = block.indexOf('label: "警政統計"');
  const procurementIndex = block.indexOf('label: "政府採購"');
  const lawOrderIndex = block.indexOf('label: "警政署法規命令"');
  assert.ok(statsIndex >= 0, 'missing label "警政統計"');
  assert.ok(procurementIndex >= 0, 'missing label "政府採購"');
  assert.ok(lawOrderIndex >= 0, 'missing label "警政署法規命令"');
  assert.ok(statsIndex > procurementIndex);
  assert.equal(lawOrderIndex, block.lastIndexOf('label: "'), '警政署法規命令 must be the last entry');
});

test("buildAskPath encodes the statistics question", () => {
  const question = "警政署最近的警政統計通報公布了哪些統計？";
  assert.equal(buildAskPath(question), "/national/?ask=" + encodeURIComponent(question));
});
