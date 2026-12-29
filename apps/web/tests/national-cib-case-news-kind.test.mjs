import assert from "node:assert/strict";
import test from "node:test";
import { KIND_LABELS, filtersFromQuery, filtersShareSearch, emptyResultHint } from "../lib/national-search.js";
import { chatSourceDetails } from "../lib/national-chat.js";

const { KIND_LABELS: JUDGE_KIND_LABELS } = await import(new URL("../../../eval/ask-vs-gpt/judge.mjs", import.meta.url));

test("KIND_LABELS has cib_case_news frozen between dataset and traffic_event", () => {
  assert.equal(KIND_LABELS.cib_case_news, "刑事局破案快訊");
  assert.equal(Object.isFrozen(KIND_LABELS), true);
  const keys = Object.keys(KIND_LABELS);
  assert.equal(keys.indexOf("cib_case_news"), keys.indexOf("dataset") + 1);
  assert.equal(keys.indexOf("traffic_event"), keys.indexOf("cib_case_news") + 1);
});

test("filtersFromQuery accepts cib_case_news and rejects look-alike kinds", () => {
  assert.equal(filtersFromQuery("?kind=cib_case_news").kind, "cib_case_news");
  const both = filtersFromQuery("?q=詐騙&kind=cib_case_news");
  assert.equal(both.q, "詐騙");
  assert.equal(both.kind, "cib_case_news");
  for (const kind of ["cib_case", "CIB_CASE_NEWS", "cib_case_news_x", "case_news"]) {
    assert.equal(filtersFromQuery(`?kind=${kind}`).kind, "");
  }
});

test("filtersShareSearch keeps the cib_case_news kind", () => {
  assert.equal(filtersShareSearch({ kind: "cib_case_news" }), "?kind=cib_case_news");
});

test("emptyResultHint names the cib_case_news label", () => {
  assert.match(emptyResultHint({ kind: "cib_case_news" }), /目前只查類型「刑事局破案快訊」/);
});

test("chatSourceDetails labels cib_case_news records", () => {
  const details = chatSourceDetails({ id: 5, title: "破獲詐團" }, [{ id: 5, kind: "cib_case_news" }]);
  assert.equal(details.kindLabel, "刑事局破案快訊");
});

test("judge KIND_LABELS labels cib_case_news with the site label", () => {
  assert.equal(JUDGE_KIND_LABELS.cib_case_news, "刑事局破案快訊");
  assert.equal(JUDGE_KIND_LABELS.cib_case_news, KIND_LABELS.cib_case_news);
});
