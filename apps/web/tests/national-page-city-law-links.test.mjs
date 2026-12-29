import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { uncoveredSourceLinks } from "../lib/national-search.js";
import { chatCityLawLinks } from "../lib/national-chat.js";

const searchPage = readFileSync(fileURLToPath(new URL("../app/national/page.js", import.meta.url)), "utf8");

const law = { sentences: [{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }] };

test("national search page imports chatCityLawLinks from national-chat.js", () => {
  assert.match(searchPage, /import \{[^}]*\bchatCityLawLinks\b[^}]*\} from "\.\.\/\.\.\/lib\/national-chat\.js"/);
});

test("national search page appends city law links to the official links", () => {
  assert.ok(searchPage.includes("chatCityLawLinks(results.answer, results.filters)"));
  assert.ok(searchPage.includes("uncoveredSourceLinks(results.answer.sentences)"));
  assert.ok(searchPage.includes("officialLinks.map("));
});

test("combined official links end with the asked city's regulation links", () => {
  const links = [...uncoveredSourceLinks(law.sentences), ...chatCityLawLinks(law, { jurisdiction: "臺中市" })];
  assert.deepEqual(links.slice(-2), [
    { label: "臺中市政府警察局主管法規（警察類）", url: "https://law.taichung.gov.tw/LawCategoryMain.aspx?type=M&CategoryID=0313" },
    { label: "臺中市政府主管法規共用系統", url: "https://law.taichung.gov.tw/" },
  ]);
  assert.equal(new Set(links.map(link => link.url)).size, links.length);
});

test("unlisted jurisdiction leaves the official links unchanged", () => {
  const links = [...uncoveredSourceLinks(law.sentences), ...chatCityLawLinks(law, { jurisdiction: "桃園市" })];
  assert.deepEqual(links, uncoveredSourceLinks(law.sentences));
});
