import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const page = await readFile(new URL("../app/national/page.js", import.meta.url), "utf8");
const label = page.indexOf("改問新問題");
const button = label < 0 ? "" : page.slice(page.lastIndexOf("<button", label), label + "改問新問題</button>".length);

test("「改問新問題」does not let an in-flight ask restore the cleared history", () => {
  assert.ok(button.includes("改問新問題"), "missing the 改問新問題 reset button");
  const disabledWhileLoading = /disabled=\{[^}]*state === "loading"[^}]*\}/.test(button);
  const marksReset = /\w+\.current \+= 1[\s\S]*setAskHistory\(\[\]\)|setAskHistory\(\[\]\)[\s\S]*\w+\.current \+= 1/.test(button);
  const guardsHistoryWrite = /\.current === \w+\)\s*setAskHistory\(|setAskHistory\(\w+\.current === \w+ \?/.test(page);
  assert.ok(
    disabledWhileLoading || (marksReset && guardsHistoryWrite),
    "the reset must disable the button while an ask is loading, or stamp a marker that ask() checks before setAskHistory",
  );
});

test("reset button still clears the follow-up history itself", () => {
  assert.ok(button.includes("改問新問題"), "missing the 改問新問題 reset button");
  assert.match(button, /setAskHistory\(\[\]\)/);
});
