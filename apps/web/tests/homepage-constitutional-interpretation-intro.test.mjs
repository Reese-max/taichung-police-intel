import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const askLayout = await readFile(new URL("../app/national/ask/layout.js", import.meta.url), "utf8");

const NEW_INTRO =
  "給警察同仁的公開資料查詢：議員問過警察局什麼、警察局怎麼答、警政署新聞稿、刑事局破案快訊、打詐執行成效、憲法法庭判決、大法官解釋、開放資料集、警政署法規命令與法規草案預告、立法院議案、政府採購與警政署警政統計通報，用一句話就能查；每筆結果都附官方原文連結，官方未提供日期者會註明。追蹤條件只存在這台瀏覽器。";
const NEW_DESCRIPTION =
  "用一句話查議會質詢與答復、立法院議案、政府採購、警政統計通報、警政署新聞稿、打詐執行成效、開放資料集、警政署法規命令、法規草案預告、憲法法庭判決與大法官解釋，回答只依官方公開紀錄並附原文連結；對話紀錄只存在這個瀏覽器。";

test("homepage intro <p> lists all record types including 大法官解釋", () => {
  assert.ok(
    frame.includes("<p>" + NEW_INTRO + "</p>"),
    "intro paragraph lists every record type including 大法官解釋"
  );
});

test("homepage intro places 大法官解釋 between 憲法法庭判決 and 開放資料集", () => {
  assert.ok(
    frame.includes("憲法法庭判決、大法官解釋、開放資料集"),
    "intro mentions 大法官解釋 in the new ordering"
  );
});

test("homepage intro mentions 大法官解釋 and 憲法法庭判決 exactly once each", () => {
  const start = frame.indexOf("<p>給警察同仁");
  assert.notEqual(start, -1, "intro paragraph found");
  const end = frame.indexOf("</p>", start);
  assert.notEqual(end, -1, "intro paragraph closes");
  const introParagraph = frame.slice(start, end);
  assert.equal(
    introParagraph.split("大法官解釋").length - 1,
    1,
    "大法官解釋 appears exactly once in the intro paragraph"
  );
  assert.equal(
    introParagraph.split("憲法法庭判決").length - 1,
    1,
    "憲法法庭判決 appears exactly once in the intro paragraph"
  );
});

test("homepage intro no longer uses the old ordering without 大法官解釋", () => {
  assert.ok(
    !frame.includes("打詐執行成效、憲法法庭判決、開放資料集"),
    "old ordering without 大法官解釋 removed"
  );
});

test("/national/ask/ metadata description lists all record types including 大法官解釋", () => {
  assert.ok(
    askLayout.includes('description: "' + NEW_DESCRIPTION + '"'),
    "ask layout description lists every record type including 大法官解釋"
  );
});

test("/national/ask/ metadata description no longer uses the old ending", () => {
  assert.ok(
    !askLayout.includes("法規草案預告與憲法法庭判決，回答只依官方公開紀錄"),
    "old description ending removed"
  );
});

test("/national/ask/ metadata keeps its title", () => {
  assert.ok(
    askLayout.includes('title: "問一句｜警察工作知識查詢"'),
    "ask layout title unchanged"
  );
});
