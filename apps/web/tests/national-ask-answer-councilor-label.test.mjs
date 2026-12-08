import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer } from "../../../workers/query-gateway/src/national-answer.js";

test("buildAskAnswer labels the proposer of a council_transcript as 議員", () => {
  const answer = buildAskAnswer([
    { id: 1, kind: "council_transcript", jurisdiction: "高雄市", title: "警消衛環業務質詢", event_date: "2026-10-01", case_number: "質詢答復譯文稿（警消衛環）", proposer: "王小明、李大華" },
  ]);
  assert.equal(answer.sentences[2].text, "日期最新的一筆是高雄市「警消衛環業務質詢」（2026-10-01，案號 質詢答復譯文稿（警消衛環），議員 王小明、李大華）。");
  assert.deepEqual(answer.sentences[2].record_ids, [1]);
});

test("buildAskAnswer labels the proposer of an undated council_written_interpellation as 議員", () => {
  const answer = buildAskAnswer([
    { id: 2, kind: "council_written_interpellation", jurisdiction: "新北市", title: "7月30日王議員小明個人書面質詢及答復", case_number: "議員個人書面質詢及答復", proposer: "王小明" },
  ]);
  assert.equal(answer.sentences[2].text, "本頁紀錄都沒有標示日期；本頁前 1 筆：新北市「7月30日王議員小明個人書面質詢及答復」（案號 議員個人書面質詢及答復，議員 王小明）。請以官方連結確認時間。");
});

test("buildAskAnswer still labels the proposer of a council_bill as 提案人", () => {
  const answer = buildAskAnswer([
    { id: 3, kind: "council_bill", jurisdiction: "臺中市", title: "增加警力", event_date: "2026-05-02", proposer: "王小明" },
  ]);
  assert.equal(answer.sentences[2].text, "日期最新的一筆是臺中市「增加警力」（2026-05-02，提案人 王小明）。");
});
