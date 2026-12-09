import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");

test("main nav leads with the shared header items", () => {
  const sharedItems = [
    '{ href: "/national/", label: "查詢" }',
    '{ href: "/national/#national-question", label: "問一句" }',
    '{ href: "/national/?kind=council_qa", label: "議會備詢" }',
    '{ href: NEWS_DASHBOARD_URL, label: "新聞", external: true }',
    '{ href: NEWS_DASHBOARD_URL, label: "地圖", external: true }',
  ];
  let lastIndex = -1;
  for (const item of sharedItems) {
    const index = frame.indexOf(item);
    assert.ok(index >= 0, `shared nav item present: ${item}`);
    assert.ok(index > lastIndex, `shared nav items in order: ${item}`);
    lastIndex = index;
  }

  const urlIndex = frame.indexOf("const NEWS_DASHBOARD_URL = ");
  const sharedNavIndex = frame.indexOf("const sharedNav = [");
  assert.ok(urlIndex >= 0, "NEWS_DASHBOARD_URL constant present");
  assert.ok(sharedNavIndex >= 0, "sharedNav constant present");
  assert.ok(urlIndex < sharedNavIndex, "sharedNav is declared below NEWS_DASHBOARD_URL");

  const navStart = frame.indexOf('<nav aria-label="主要導覽">');
  assert.ok(navStart >= 0, "nav start found");
  const navEnd = frame.indexOf("</nav>", navStart);
  assert.ok(navEnd >= 0, "nav end found");
  const navSlice = frame.slice(navStart, navEnd);

  assert.ok(navSlice.includes("sharedNav.map("), "nav renders sharedNav first");
  assert.ok(
    navSlice.includes('destinations.filter(([href]) => href !== "/national/").map('),
    "destinations skips /national/",
  );
  assert.ok(
    navSlice.indexOf("sharedNav.map(") < navSlice.indexOf("destinations.filter("),
    "sharedNav renders before destinations",
  );
  assert.ok(!navSlice.includes("警政新聞儀表板"), "old news dashboard label removed");
  assert.ok(!navSlice.includes('target="_blank"'), "no target=_blank inside nav");

  assert.match(frame, /\["\/national\/", "全國資料"\]/, "destinations array keeps the /national/ entry");
});
