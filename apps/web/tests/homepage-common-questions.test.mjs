import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { buildAskPath, questionFromQuery } from "../lib/national-search.js";

const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/govintel.css", import.meta.url), "utf8");

test("buildAskPath builds a trimmed /national/?ask= deep link", () => {
  assert.equal(buildAskPath("  酒駕 取締？ "), "/national/?ask=" + encodeURIComponent("酒駕 取締？"));
});

test("buildAskPath round-trips through questionFromQuery", () => {
  const q = "臺中市 酒駕&詐騙？";
  assert.equal(questionFromQuery(buildAskPath(q).slice("/national/".length)), q);
});

test("buildAskPath rejects invalid questions like questionFromQuery", () => {
  for (const value of ["", "   ", null, 5, "a".repeat(201), "a\0b"]) {
    assert.equal(buildAskPath(value), "", `rejects ${JSON.stringify(value)}`);
  }
  assert.notEqual(buildAskPath("a".repeat(200)), "");
});

test("homepage intro renders a common-questions link row", () => {
  for (const text of [
    'import { buildChatPath } from "../lib/national-search.js";',
    "const HOME_COMMON_QUESTIONS = [",
    'className="govintel-home-questions" role="group" aria-label="常用問法"',
    "href={buildChatPath(item.question)}",
  ]) {
    assert.ok(frame.includes(text), `frame includes ${text}`);
  }
});

test("common questions match the /national/ example questions", () => {
  for (const entry of [
    '{ label: "議員問過什麼", question: "臺中市議會議員最近質詢警察局哪些議題？" },',
    '{ label: "本局怎麼答", question: "桃園市政府警察局在市政總質詢怎麼答復詐騙問題？" },',
    '{ label: "待追蹤事項", question: "臺北市議會書面質詢中，警察局答應研議或會後提供的事項有哪些？" },',
    '{ label: "可能被問什麼", question: "新北市議會議員最常問警察局哪些主題？" },',
    '{ label: "立法院議案", question: "立法院最近有哪些和警察職權相關的議案？" },',
    '{ label: "政府採購", question: "警察局最近有哪些監視器採購案？" },',
  ]) {
    assert.ok(frame.includes(entry), `frame includes ${entry}`);
  }
});

test("common-questions row sits after the search form inside the intro", () => {
  const searchIndex = frame.indexOf('className="govintel-home-search"');
  const questionsIndex = frame.indexOf('className="govintel-home-questions"');
  const newsIndex = frame.indexOf("<PoliceNewsSection />");
  assert.ok(searchIndex >= 0, "govintel-home-search found");
  assert.ok(searchIndex < questionsIndex, "questions row appears after the search form");
  assert.ok(questionsIndex < newsIndex, "questions row appears before the news section");
});

test("common-question links keep a 44px touch target", () => {
  assert.ok(
    /\.govintel-home-questions a \{[^}]*min-height: 44px/.test(css),
    ".govintel-home-questions a rule sets min-height: 44px"
  );
});
