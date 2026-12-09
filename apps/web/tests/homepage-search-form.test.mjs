import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { filtersFromQuery } from "../lib/national-search.js";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/govintel.css", import.meta.url), "utf8");

test("homepage intro has a GET search form that opens /national/?q=", () => {
  assert.ok(
    frame.includes('<form className="govintel-home-search" role="search" action={`${basePath}/national/`} method="get">'),
    "form submits GET to ${basePath}/national/"
  );
});

test("homepage search form has labelled keyword input and submit button", () => {
  for (const text of [
    '<label htmlFor="govintel-home-q">查官方資料</label>',
    'id="govintel-home-q"',
    'name="q"',
    "maxLength={1000}",
    "required",
    '<button type="submit">查詢</button>',
  ]) {
    assert.ok(frame.includes(text), `form includes ${text}`);
  }
});

test("search form sits inside the homepage intro before the dashboard", () => {
  const introStart = frame.indexOf('className="govintel-intro"');
  const formIndex = frame.indexOf('className="govintel-home-search"');
  const dashboardIndex = frame.indexOf("<V2DailyDashboard />");
  assert.ok(introStart >= 0, "govintel-intro section found");
  assert.ok(introStart < formIndex, "form is inside the intro");
  assert.ok(formIndex < dashboardIndex, "form appears before the dashboard");
});

test("homepage search form styles keep a 44px touch target", () => {
  assert.ok(css.includes(".govintel-home-search"), "govintel-home-search rules exist");
  assert.ok(
    /\.govintel-home-search input \{[^}]*min-height: 44px/.test(css),
    ".govintel-home-search input rule sets min-height: 44px"
  );
});

test("/national/ reads the keyword the form submits", () => {
  const filters = filtersFromQuery("?q=" + encodeURIComponent("酒駕 取締"));
  assert.equal(filters.q, "酒駕 取締");
});
