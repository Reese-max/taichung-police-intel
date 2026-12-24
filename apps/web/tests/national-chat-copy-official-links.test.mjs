import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { answerCopyText, withOfficialLinks } from "../lib/national-answer-copy.js";
import { chatAnswerFooter, chatCityLawLinks } from "../lib/national-chat.js";

const LAW_ANSWER = {
  as_of: "2026-12-20",
  sentences: [{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }],
};

const COPY_TEXT = answerCopyText("臺中市有哪些警察法規？", LAW_ANSWER, []);

test("withOfficialLinks inserts the 查官方網站 block before the footer", () => {
  const result = withOfficialLinks(COPY_TEXT, [
    { label: "全國法規資料庫（法務部）", url: "https://law.moj.gov.tw/" },
    { label: "臺中市政府警察局主管法規（警察類）", url: "https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313" },
  ]);
  const lines = result.split("\n");
  assert.equal(lines[lines.length - 1], "資料來源：警察工作知識查詢；請以官方原文為準。");
  const heading = lines.indexOf("查官方網站：");
  assert.ok(heading > 0);
  assert.equal(lines[heading - 1], "");
  assert.equal(lines[heading + 1], "全國法規資料庫（法務部） https://law.moj.gov.tw/");
  assert.equal(lines[heading + 2], "臺中市政府警察局主管法規（警察類） https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313");
  assert.ok(heading + 2 < lines.length - 1);
});

test("withOfficialLinks returns the text unchanged without usable links", () => {
  assert.equal(withOfficialLinks(COPY_TEXT, []), COPY_TEXT);
  assert.equal(withOfficialLinks(COPY_TEXT, null), COPY_TEXT);
  assert.equal(withOfficialLinks(COPY_TEXT, [
    { label: "x", url: "http://a.example/" },
    { label: "  ", url: "https://b.example/" },
  ]), COPY_TEXT);
});

test("withOfficialLinks ignores non-plain objects", () => {
  const dateLink = new Date();
  dateLink.label = "日期";
  dateLink.url = "https://a.example/";
  class LinkEntry {
    constructor() {
      this.label = "類別實例";
      this.url = "https://b.example/";
    }
  }
  assert.equal(withOfficialLinks(COPY_TEXT, [dateLink, new LinkEntry()]), COPY_TEXT);
  const bare = Object.create(null);
  bare.label = "純物件";
  bare.url = "https://c.example/";
  assert.ok(withOfficialLinks("甲", [bare]).includes("純物件 https://c.example/"));
});

test("withOfficialLinks deduplicates by url and appends at the end without a footer", () => {
  const result = withOfficialLinks(COPY_TEXT, [
    { label: "一", url: "https://a.example/" },
    { label: "二", url: "https://a.example/" },
  ]);
  assert.equal(result.split("\n").filter(line => line.includes("https://a.example/")).length, 1);
  const bare = withOfficialLinks("甲\n乙", [{ label: "a", url: "https://a.example/" }]);
  assert.equal(bare, "甲\n乙\n\n查官方網站：\na https://a.example/");
});

test("withOfficialLinks returns empty for empty text", () => {
  assert.equal(withOfficialLinks("", [{ label: "a", url: "https://a.example/" }]), "");
  assert.equal(withOfficialLinks(undefined, [{ label: "a", url: "https://a.example/" }]), "");
});

test("withOfficialLinks integrates with chatAnswerFooter and chatCityLawLinks", () => {
  const answer = { sentences: [{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }] };
  const links = [...chatAnswerFooter(answer).officialLinks, ...chatCityLawLinks(answer, { jurisdiction: "臺中市" })];
  const result = withOfficialLinks(answerCopyText("q", answer, []), links);
  assert.ok(result.includes("https://law.moj.gov.tw/"));
  assert.ok(result.includes("https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313"));
});

test("ask page copyTurn copies the official links too", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(page.includes("const text = withOfficialLinks(answerCopyText(turn.question, chatLeadFirstAnswer(turn.data?.answer), turn.data?.records), [...chatAnswerFooter(turn.data?.answer).officialLinks, ...chatCityLawLinks(turn.data?.answer, turn.data?.filters)]);"));
  const importLine = page.split("\n").find(line => line.trimEnd().endsWith('} from "../../../lib/national-answer-copy.js";'));
  assert.ok(importLine && importLine.includes("withOfficialLinks"));
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});
