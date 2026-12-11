import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const layout = await readFile(new URL("../app/national/ask/layout.js", import.meta.url), "utf8");
const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("national ask layout exports the dedicated browser tab title", () => {
  assert.ok(layout.includes("export const metadata"));
  assert.ok(layout.includes('title: "問一句｜警察工作知識查詢"'));
  assert.ok(layout.includes("description:"));
  assert.ok(layout.includes("官方公開紀錄"));
});

test("national ask layout is a pass-through server component", () => {
  assert.ok(layout.includes("export default function NationalAskLayout({ children })"));
  assert.ok(layout.includes("return children;"));
  assert.ok(!layout.includes("use client"));
});

test("national ask page stays a client component without a metadata export", () => {
  assert.ok(page.startsWith('"use client";'));
  assert.ok(!page.includes("export const metadata"));
});
