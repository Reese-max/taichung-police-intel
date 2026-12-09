import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");

test("nav links to the external news dashboard after internal destinations", () => {
  assert.ok(
    frame.includes('const NEWS_DASHBOARD_URL = "https://taiwan-intel-dashboard.pages.dev/";'),
    "NEWS_DASHBOARD_URL constant present",
  );

  const navStart = frame.indexOf('<nav aria-label="主要導覽">');
  assert.ok(navStart >= 0, "nav start found");
  const navEnd = frame.indexOf("</nav>", navStart);
  assert.ok(navEnd >= 0, "nav end found");
  const navSlice = frame.slice(navStart, navEnd);

  const anchor = '<a href={NEWS_DASHBOARD_URL} target="_blank" rel="noreferrer">警政新聞儀表板</a>';
  assert.ok(navSlice.includes(anchor), "external anchor inside nav");
  assert.ok(
    navSlice.indexOf(anchor) > navSlice.indexOf("destinations.map("),
    "anchor comes after internal destinations",
  );

  assert.doesNotMatch(frame, /\["https:\/\/taiwan-intel-dashboard/, "URL is not inside the destinations array");

  const aboutIndex = frame.indexOf('["/about/", "關於"]');
  assert.ok(aboutIndex >= 0, "/about/ entry present");
  assert.equal(aboutIndex, frame.lastIndexOf('["/about/", "關於"]'), "/about/ entry appears exactly once");
});
