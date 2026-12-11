import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");

test("desktop chat column clears the fixed conversation history sidebar", () => {
  const marker = "@media (min-width: 1100px) {";
  assert.equal(css.split(marker).length - 1, 1, "expected exactly one @media (min-width: 1100px) block");
  const start = css.indexOf(marker);
  const end = css.indexOf("\n}", start);
  assert.notEqual(end, -1, "media block is not closed");
  const block = css.slice(start, end);
  assert.ok(
    block.includes(".national-chat { margin-left: max(252px, calc((100vw - 760px) / 2)); }"),
    "media block is missing the .national-chat margin-left override",
  );
  assert.ok(
    block.includes(".national-chat-history { position: fixed; top: 96px; left: 16px; width: 220px;"),
    "media block is missing the fixed .national-chat-history sidebar rule",
  );
  assert.ok(css.includes("max-width: 1099px"), "CSS is missing the max-width: 1099px mobile breakpoint");
});
