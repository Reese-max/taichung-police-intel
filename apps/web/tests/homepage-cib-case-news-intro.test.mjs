import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");

const NEW_INTRO =
  "給警察同仁的公開資料查詢：議員問過警察局什麼、警察局怎麼答、警政署新聞稿、刑事局破案快訊、打詐執行成效、憲法法庭判決、大法官解釋、開放資料集、警政署法規命令與法規草案預告、立法院議案、政府採購與警政署警政統計通報，用一句話就能查；每筆結果都附官方原文連結，官方未提供日期者會註明。追蹤條件只存在這台瀏覽器。";

test("homepage intro <p> lists all record types including 刑事局破案快訊", () => {
  assert.ok(
    frame.includes("<p>" + NEW_INTRO + "</p>"),
    "intro paragraph lists every record type including 刑事局破案快訊"
  );
});

test("homepage intro places 刑事局破案快訊 between 警政署新聞稿 and 打詐執行成效", () => {
  assert.ok(
    frame.includes("警政署新聞稿、刑事局破案快訊、打詐執行成效"),
    "intro mentions 刑事局破案快訊 in the new ordering"
  );
});

test("homepage intro mentions 刑事局破案快訊 exactly once", () => {
  const start = frame.indexOf("<p>給警察同仁");
  assert.notEqual(start, -1, "intro paragraph found");
  const end = frame.indexOf("</p>", start);
  assert.notEqual(end, -1, "intro paragraph closes");
  const introParagraph = frame.slice(start, end);
  assert.equal(
    introParagraph.split("刑事局破案快訊").length - 1,
    1,
    "刑事局破案快訊 appears exactly once in the intro paragraph"
  );
});

test("homepage intro no longer uses the old ordering without 刑事局破案快訊", () => {
  assert.ok(
    !frame.includes("警察局怎麼答、警政署新聞稿、打詐執行成效"),
    "old ordering without 刑事局破案快訊 removed"
  );
});
