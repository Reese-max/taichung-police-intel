import assert from "node:assert/strict";
import test from "node:test";

import { uncoveredSourceLinks } from "../lib/national-search.js";
import { chatAnswerFooter } from "../lib/national-chat.js";
import {
  UNCOVERED_JUDGMENT_NOTE,
  UNCOVERED_REMEDY_NOTE,
  UNCOVERED_OVERSIGHT_NOTE,
  UNCOVERED_TRAFFIC_CASE_NOTE,
  UNCOVERED_BUDGET_NOTE,
  UNCOVERED_PERSONNEL_NOTE,
  UNCOVERED_LAW_NOTE,
} from "../../../workers/query-gateway/src/national-empty-hint.js";

const JUDICIAL_LINK = { label: "司法院裁判書查詢系統", url: "https://judgment.judicial.gov.tw/FJUD/default.aspx" };
const sentence = text => ({ text, record_ids: [] });

test("judgment note yields the judicial Yuan judgment search link", () => {
  assert.deepEqual(uncoveredSourceLinks([sentence(UNCOVERED_JUDGMENT_NOTE)]), [JUDICIAL_LINK]);
});

test("remedy note yields the judicial Yuan judgment search link", () => {
  assert.deepEqual(uncoveredSourceLinks([sentence(UNCOVERED_REMEDY_NOTE)]), [JUDICIAL_LINK]);
});

test("judgment and remedy notes together yield one deduplicated judicial link", () => {
  assert.deepEqual(
    uncoveredSourceLinks([sentence(UNCOVERED_JUDGMENT_NOTE), sentence(UNCOVERED_REMEDY_NOTE)]),
    [JUDICIAL_LINK],
  );
});

test("oversight note yields the Control Yuan link", () => {
  assert.deepEqual(
    uncoveredSourceLinks([sentence(UNCOVERED_OVERSIGHT_NOTE)]),
    [{ label: "監察院", url: "https://www.cy.gov.tw/" }],
  );
});

test("traffic-case note yields the MVDis link", () => {
  assert.deepEqual(
    uncoveredSourceLinks([sentence(UNCOVERED_TRAFFIC_CASE_NOTE)]),
    [{ label: "監理服務網", url: "https://www.mvdis.gov.tw/" }],
  );
});

test("law note then judgment note yields the three law links followed by the judicial link", () => {
  assert.deepEqual(
    uncoveredSourceLinks([sentence(UNCOVERED_LAW_NOTE), sentence(UNCOVERED_JUDGMENT_NOTE)]),
    [
      { label: "全國法規資料庫（法務部）", url: "https://law.moj.gov.tw/" },
      { label: "全國警察法規（內政部警政署）", url: "https://www.npa.gov.tw/ch/app/folder/622" },
      { label: "內政部主管法規（警政分類）", url: "https://glrs.moi.gov.tw/LawCategoryContentList.aspx?CategoryID=10" },
      JUDICIAL_LINK,
    ],
  );
});

test("budget and personnel notes yield no links", () => {
  assert.deepEqual(
    uncoveredSourceLinks([sentence(UNCOVERED_BUDGET_NOTE), sentence(UNCOVERED_PERSONNEL_NOTE)]),
    [],
  );
});

test("chatAnswerFooter exposes the oversight official link", () => {
  assert.deepEqual(
    chatAnswerFooter({ sentences: [sentence(UNCOVERED_OVERSIGHT_NOTE)] }).officialLinks,
    [{ label: "監察院", url: "https://www.cy.gov.tw/" }],
  );
});
