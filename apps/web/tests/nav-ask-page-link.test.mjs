import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("header 問一句 links to the standalone chat page /national/ask/", () => {
  assert.ok(
    frame.includes('{ href: "/national/ask/", label: "問一句" }'),
    "sharedNav 問一句 entry points at /national/ask/",
  );
  assert.ok(
    !frame.includes("/national/#national-question"),
    "old /national/#national-question link is gone from the header",
  );
  assert.ok(
    frame.includes('normalized === "/national/ask"'),
    "aria-current marks 問一句 current on the chat page",
  );
});

test("問一句 stays an internal nav entry", () => {
  const start = frame.indexOf("const sharedNav = [");
  assert.ok(start >= 0, "sharedNav block found");
  const end = frame.indexOf("];", start);
  assert.ok(end >= 0, "sharedNav block end found");
  const block = frame.slice(start, end);
  const entry = block.split("\n").find((line) => line.includes("問一句"));
  assert.ok(entry, "問一句 entry present inside sharedNav");
  assert.ok(!entry.includes("external"), "問一句 has no external flag so it renders via Link");
});

test("chat page exists as a real page", () => {
  assert.ok(askPage.includes("export default function"), "national/ask/page.js exports a page component");
});
