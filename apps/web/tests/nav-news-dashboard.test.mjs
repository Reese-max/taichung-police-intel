import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");

test("news dashboard URL stays a shared constant outside the destinations array", () => {
  assert.ok(
    frame.includes('const NEWS_DASHBOARD_URL = "https://taiwan-intel-dashboard.pages.dev/";'),
    "NEWS_DASHBOARD_URL constant present",
  );

  assert.doesNotMatch(frame, /\["https:\/\/taiwan-intel-dashboard/, "URL is not inside the destinations array");

  const aboutIndex = frame.indexOf('["/about/", "關於"]');
  assert.ok(aboutIndex >= 0, "/about/ entry present");
  assert.equal(aboutIndex, frame.lastIndexOf('["/about/", "關於"]'), "/about/ entry appears exactly once");
});
