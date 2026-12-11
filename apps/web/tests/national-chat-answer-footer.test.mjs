import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { chatAnswerFooter } from "../lib/national-chat.js";
import { UNCOVERED_SOURCE_LINKS } from "../lib/national-search.js";

const askPage = readFileSync(fileURLToPath(new URL("../app/national/ask/page.js", import.meta.url)), "utf8");

const linksFor = marker => UNCOVERED_SOURCE_LINKS
  .filter(link => link.marker === marker)
  .map(({ label, url }) => ({ label, url }));

const LAW_MARKER = "本站目前還沒有收錄法規條文";
const STATS_MARKER = "本站目前還沒有收錄警政統計數字";

test("chatAnswerFooter returns the law links and the as-of date", () => {
  const lawLinks = linksFor(LAW_MARKER);
  assert.equal(lawLinks.length, 3);
  assert.equal(lawLinks[0].url, "https://law.moj.gov.tw/");
  assert.deepEqual(
    chatAnswerFooter({
      as_of: "2026-12-10",
      sentences: [{ text: "本站目前還沒有收錄法規條文與函釋，法規內容請以全國法規資料庫等官方法規網站為準。", record_ids: [] }],
    }),
    { officialLinks: lawLinks, asOf: "2026-12-10" },
  );
});

test("chatAnswerFooter returns the statistics links", () => {
  const statsLinks = linksFor(STATS_MARKER);
  assert.equal(statsLinks.length, 2);
  const footer = chatAnswerFooter({
    sentences: [{ text: "本站目前還沒有收錄警政統計數字，請以官方通報為準。", record_ids: [] }],
  });
  assert.deepEqual(footer.officialLinks, statsLinks);
});

test("chatAnswerFooter returns no links when sentences match no marker", () => {
  const footer = chatAnswerFooter({
    as_of: "2026-12-10",
    sentences: [{ text: "共找到 3 筆符合條件的紀錄", record_ids: [1] }],
  });
  assert.deepEqual(footer.officialLinks, []);
  assert.equal(footer.asOf, "2026-12-10");
});

test("chatAnswerFooter only accepts YYYY-MM-DD as-of strings", () => {
  const sentences = [{ text: "共找到 1 筆符合條件的紀錄", record_ids: [1] }];
  assert.equal(chatAnswerFooter({ sentences }).asOf, "");
  assert.equal(chatAnswerFooter({ as_of: null, sentences }).asOf, "");
  assert.equal(chatAnswerFooter({ as_of: "2026/12/10", sentences }).asOf, "");
  assert.equal(chatAnswerFooter({ as_of: 20261210, sentences }).asOf, "");
});

test("chatAnswerFooter returns an empty footer for invalid answers", () => {
  const empty = { officialLinks: [], asOf: "" };
  assert.deepEqual(chatAnswerFooter(null), empty);
  assert.deepEqual(chatAnswerFooter(undefined), empty);
  assert.deepEqual(chatAnswerFooter({}), empty);
  assert.deepEqual(chatAnswerFooter({ sentences: "x" }), empty);
});

test("ask page renders official links and the as-of date under answers", () => {
  assert.ok(askPage.includes("chatAnswerFooter(turn.data.answer)"));
  assert.ok(askPage.includes("national-chat-official-links"));
  assert.ok(askPage.includes("查官方網站"));
  assert.ok(askPage.includes("national-chat-as-of"));
  assert.ok(askPage.includes("資料截至"));
});
