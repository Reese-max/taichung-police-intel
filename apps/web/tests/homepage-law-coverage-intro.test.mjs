import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const askLayout = await readFile(new URL("../app/national/ask/layout.js", import.meta.url), "utf8");

const INTRO_TEXT =
  "給警察同仁的公開資料查詢：議員問過警察局什麼、警察局怎麼答、警政署新聞稿、刑事局破案快訊、打詐執行成效、憲法法庭判決、大法官解釋、開放資料集、警政署法規命令與法規草案預告、立法院議案、政府採購與警政署警政統計通報，用一句話就能查；每筆結果都附官方原文連結，官方未提供日期者會註明。追蹤條件只存在這台瀏覽器。";
const ASK_DESCRIPTION =
  "用一句話查議會質詢與答復、立法院議案、政府採購、警政統計通報、警政署新聞稿、打詐執行成效、開放資料集、警政署法規命令、法規草案預告、憲法法庭判決與大法官解釋，回答只依官方公開紀錄並附原文連結；對話紀錄只存在這個瀏覽器。";

test("homepage intro <p> lists NPA law orders and law drafts", () => {
  assert.ok(
    frame.includes("<p>" + INTRO_TEXT + "</p>"),
    "intro paragraph lists every record type including 警政署法規命令與法規草案預告"
  );
});

test("homepage intro places 警政署法規命令與法規草案預告 between 開放資料集 and 立法院議案", () => {
  assert.ok(
    frame.includes("開放資料集、警政署法規命令與法規草案預告、立法院議案"),
    "intro mentions law orders and drafts in the new ordering"
  );
});

test("homepage intro no longer uses the old ordering without law records", () => {
  assert.ok(
    !frame.includes("開放資料集、立法院議案、政府採購與警政署警政統計通報"),
    "old ordering without 警政署法規命令 removed"
  );
});

test("/national/ask/ metadata description lists NPA law orders and law drafts", () => {
  assert.ok(
    askLayout.includes('description: "' + ASK_DESCRIPTION + '"'),
    "ask layout description lists every record type including law records"
  );
});

test("/national/ask/ metadata description no longer uses the old wording", () => {
  assert.ok(
    !askLayout.includes("打詐執行成效與開放資料集，回答只依官方公開紀錄"),
    "old description wording removed"
  );
});

test("/national/ask/ metadata keeps its title", () => {
  assert.ok(
    askLayout.includes('title: "問一句｜警察工作知識查詢"'),
    "ask layout title unchanged"
  );
});
