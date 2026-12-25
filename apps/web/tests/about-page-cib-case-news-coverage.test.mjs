import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const source = await readFile(new URL("../app/about/page.js", import.meta.url), "utf8");

test("about lede lists CIB case news dataset", () => {
  const start = source.indexOf('className="about-lede"');
  assert.ok(start >= 0, "about-lede paragraph exists");
  const lede = source.slice(start, source.indexOf("</p>", start));

  assert.ok(lede.includes("刑事局破案快訊"), "lede mentions 刑事局破案快訊");
  assert.ok(
    lede.indexOf("憲法法庭判決與大法官解釋") < lede.indexOf("刑事局破案快訊"),
    "刑事局破案快訊 comes after 憲法法庭判決與大法官解釋",
  );
  assert.ok(
    lede.includes("大法官解釋、刑事局破案快訊，不必分別打開每個機關網站"),
    "lede contains the exact new wording",
  );
  assert.ok(
    lede.includes("官方未提供日期者會註明"),
    "lede still notes missing official dates",
  );
  assert.ok(!lede.includes("議政雷達"), "lede does not mention 議政雷達");
});
