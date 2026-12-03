import assert from "node:assert/strict";
import test from "node:test";
import {
  TRIAL_STORAGE_KEY,
  TRIAL_TASKS,
  addTrial,
  formatDuration,
  parseTrials,
  summarizeTrials,
  trialsToCsv,
} from "../lib/trial-timer.js";

const firstTask = TRIAL_TASKS[0].id;
const secondTask = TRIAL_TASKS[1].id;
const now = new Date("2026-12-03T01:02:03.000Z");

test("trial constants expose stable storage key and valid preset tasks", () => {
  assert.equal(TRIAL_STORAGE_KEY, "govintel-trial-v1");
  assert.ok(TRIAL_TASKS.length >= 3);
  assert.equal(new Set(TRIAL_TASKS.map(task => task.id)).size, TRIAL_TASKS.length);
  for (const task of TRIAL_TASKS) {
    assert.match(task.id, /^[a-z0-9-]+$/);
    assert.equal(typeof task.label, "string");
    assert.ok(task.label.length > 0);
  }
});

test("formatDuration rounds and formats minutes or hours", () => {
  assert.equal(formatDuration(0), "0:00");
  assert.equal(formatDuration(75), "1:15");
  assert.equal(formatDuration(75.5), "1:16");
  assert.equal(formatDuration(3599), "59:59");
  assert.equal(formatDuration(3600), "1:00:00");
  assert.equal(formatDuration(3725), "1:02:05");
});

test("addTrial appends immutable normalized entries and validates input", () => {
  const entries = [];
  const added = addTrial(entries, { task: firstTask, mode: "manual", seconds: 75.4, note: "  筆記  " }, now);
  assert.notEqual(added, entries);
  assert.deepEqual(entries, []);
  assert.deepEqual(added, [{
    task: firstTask,
    mode: "manual",
    seconds: 75,
    note: "  筆記  ",
    at: "2026-12-03T01:02:03.000Z",
  }]);
  assert.deepEqual(Object.keys(added[0]), ["task", "mode", "seconds", "note", "at"]);

  for (const input of [
    { task: "missing", mode: "manual", seconds: 1, note: "" },
    { task: firstTask, mode: "both", seconds: 1, note: "" },
    { task: firstTask, mode: "manual", seconds: 0, note: "" },
    { task: firstTask, mode: "manual", seconds: 86401, note: "" },
    { task: firstTask, mode: "manual", seconds: Number.NaN, note: "" },
    { task: firstTask, mode: "manual", seconds: "10", note: "" },
    { task: firstTask, mode: "manual", seconds: 10, note: null },
  ]) assert.throws(() => addTrial([], input, now));
});

test("addTrial cuts notes to 200 characters and caps entries at 500", () => {
  const longNote = "一二三四五六七八九十".repeat(25);
  const added = addTrial([], { task: firstTask, mode: "system", seconds: 1, note: longNote }, now);
  assert.equal(Array.from(added[0].note).length, 200);

  const existing = Array.from({ length: 500 }, (_, index) => ({
    task: firstTask,
    mode: "manual",
    seconds: index + 1,
    note: "",
    at: now.toISOString(),
  }));
  const capped = addTrial(existing, { task: secondTask, mode: "system", seconds: 20, note: "" }, now);
  assert.equal(capped.length, 500);
  assert.equal(capped[0].seconds, 2);
  assert.equal(capped.at(-1).seconds, 20);
});

test("parseTrials returns valid stored entries and drops bad data", () => {
  assert.deepEqual(parseTrials(null), []);
  assert.deepEqual(parseTrials("not json"), []);
  assert.deepEqual(parseTrials("{}"), []);
  const valid = { task: firstTask, mode: "manual", seconds: 60, note: "ok", at: "2026-12-03T01:02:03.000Z" };
  const parsed = parseTrials(JSON.stringify([
    valid,
    { ...valid, task: "bad" },
    { ...valid, mode: "bad" },
    { ...valid, seconds: 0 },
    { ...valid, seconds: 86401 },
    { ...valid, note: 3 },
    { ...valid, at: "not a date" },
    null,
  ]));
  assert.deepEqual(parsed, [valid]);
});

test("summarizeTrials uses task order, medians, and savedPercent", () => {
  const entries = [
    { task: secondTask, mode: "manual", seconds: 100, note: "", at: now.toISOString() },
    { task: firstTask, mode: "manual", seconds: 100, note: "", at: now.toISOString() },
    { task: firstTask, mode: "manual", seconds: 200, note: "", at: now.toISOString() },
    { task: firstTask, mode: "system", seconds: 50, note: "", at: now.toISOString() },
    { task: firstTask, mode: "system", seconds: 100, note: "", at: now.toISOString() },
    { task: secondTask, mode: "manual", seconds: 300, note: "", at: now.toISOString() },
  ];
  const rows = summarizeTrials(entries);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].task, firstTask);
  assert.deepEqual(rows[0].manual, { count: 2, median: 150 });
  assert.deepEqual(rows[0].system, { count: 2, median: 75 });
  assert.equal(rows[0].savedPercent, 50);
  assert.equal(rows[1].task, secondTask);
  assert.deepEqual(rows[1].manual, { count: 2, median: 200 });
  assert.deepEqual(rows[1].system, { count: 0, median: null });
  assert.equal(rows[1].savedPercent, null);
});

test("trialsToCsv emits BOM, CRLF rows, labels, and safe escaping", () => {
  const entries = [
    { task: firstTask, mode: "manual", seconds: 75, note: "=cmd", at: "2026-12-03T01:02:03.000Z" },
    { task: secondTask, mode: "system", seconds: 20, note: "有,逗號 \"引號\"\n換行", at: "2026-12-03T02:03:04.000Z" },
  ];
  const csv = trialsToCsv(entries);
  assert.ok(csv.startsWith("\uFEFF時間,工作,方式,秒數,備註\r\n"));
  assert.ok(csv.includes(`2026-12-03T01:02:03.000Z,${TRIAL_TASKS[0].label},人工逐站查,75,'=cmd\r\n`));
  assert.ok(csv.includes(`2026-12-03T02:03:04.000Z,${TRIAL_TASKS[1].label},用議政雷達,20,"有,逗號 ""引號""\n換行"`));
  for (const dangerous of ["=x", "+x", "-x", "@x", "\tx", "\rx"]) {
    assert.ok(trialsToCsv([{ ...entries[0], note: dangerous }]).includes(`'${dangerous}`), dangerous);
  }
});
