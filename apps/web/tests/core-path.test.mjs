import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const about = await readFile(new URL("../app/about/page.js", import.meta.url), "utf8");
const weekly = await readFile(new URL("../app/weekly/page.js", import.meta.url), "utf8");

test("homepage intro links to /about/ and forbids /trial/", () => {
  assert.match(frame, /<Link href="\/about\/">第一次使用？看三分鐘導覽<\/Link>/);
  assert.doesNotMatch(frame, /\/trial\//);
});

test("about actions div includes /weekly/ link with correct text", () => {
  const actionsStart = about.indexOf('className="about-actions"');
  assert.ok(actionsStart >= 0, "about-actions div found");
  const actionsEnd = about.indexOf("</div>", actionsStart);
  assert.ok(actionsEnd >= 0, "closing </div> found");
  const actionsHtml = about.slice(actionsStart, actionsEnd + 6);
  assert.ok(actionsHtml.includes('href="/weekly/"'), "href=/weekly/ present");
  assert.ok(actionsHtml.includes("看本週警政議題"), "看本週警政議題 text present");
});

test("weekly page has filtered national link, trial link, and no bare /national/ link", () => {
  assert.ok(weekly.includes('href="/national/?topic=police"'), "filtered national link present");
  assert.ok(weekly.includes("只看警政相關"), "只看警政相關 text present");
  assert.ok(weekly.includes('href="/trial/"'), "trial link present");
  assert.ok(weekly.includes("效益計時試用"), "效益計時試用 text present");
  assert.doesNotMatch(weekly, /href="\/national\/"/, "unfiltered /national/ link is gone");
});
