import assert from "node:assert/strict";
import test from "node:test";
import { buildAskAnswer, khhCatalogNote }
  from "../../../workers/query-gateway/src/national-answer.js";

test("khhCatalogNote states the Kaohsiung transcript catalog-only message", () => {
  assert.equal(khhCatalogNote(3),
    "本頁有 3 筆高雄市議會質詢答復譯文稿只收目錄資料（日期、場次、議員與官方連結），本站不存譯文全文、也不摘錄答復內容；警察局如何答復請開各紀錄的官方連結查閱。");
});

test("buildAskAnswer adds a catalog-only note for N-COUNCIL-KHH-CAT records after the council_qa sentence", () => {
  const records = [
    { id: 1, kind: "council_qa", source_id: "N-COUNCIL-TXG-QA", jurisdiction: "臺中市", title: "王議員問警察局：詐騙", event_date: "2026-06-01", outcome: "已成立專案小組" },
    { id: 5, kind: "council_transcript", source_id: "N-COUNCIL-KHH-CAT", jurisdiction: "高雄市", title: "第4屆第8次定期大會第23次會議--警消衛環部門業務報告與質詢", event_date: "2026-09-23" },
    { id: 7, kind: "council_transcript", source_id: "N-COUNCIL-KHH-CAT", jurisdiction: "高雄市", title: "市政總質詢", event_date: "2026-10-02" },
  ];
  const answer = buildAskAnswer(records, { total: 3, asks_interpellation: true, filters: {} });
  const expected = { text: khhCatalogNote(2), record_ids: [5, 7] };
  const hits = answer.sentences
    .map((sentence, index) => ({ sentence, index }))
    .filter(({ sentence }) => {
      try {
        assert.deepEqual(sentence, expected);
        return true;
      } catch {
        return false;
      }
    });
  assert.equal(hits.length, 1);
  const qaIndex = answer.sentences.findIndex(sentence => sentence.text.startsWith("質詢問答"));
  assert.ok(qaIndex > -1);
  assert.ok(hits[0].index > qaIndex);
});

test("buildAskAnswer does not add the catalog note for council_transcript records from other sources", () => {
  const records = [
    { id: 9, kind: "council_transcript", source_id: "N-COUNCIL-TXG", jurisdiction: "臺中市", title: "x", event_date: "2026-01-01" },
  ];
  const answer = buildAskAnswer(records, { total: 1, asks_interpellation: true, filters: {} });
  assert.ok(answer.sentences.every(sentence => !sentence.text.includes("譯文稿只收目錄資料")));
});

test("buildAskAnswer does not add the catalog note for an empty record list", () => {
  const answer = buildAskAnswer([], { total: 0, asks_interpellation: true, filters: {} });
  assert.equal(answer.sentences.length, 1);
  assert.ok(!answer.sentences[0].text.includes("譯文稿只收目錄資料"));
});
