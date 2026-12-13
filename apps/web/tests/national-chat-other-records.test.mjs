import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatOtherRecords } from "../lib/national-chat.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatOtherRecords lists records the answer did not cite", () => {
  const answer = { sentences: [{ text: "A", record_ids: [1] }] };
  const records = [
    { id: 1, title: "被引用的紀錄" },
    { id: 2, kind: "council_qa", title: " 質詢 ", authority: "臺中市議會", event_date: "2026-05-01", official_url: "https://example.gov.tw/2" },
    { id: 3, jurisdiction: "桃園市" },
  ];
  assert.deepEqual(chatOtherRecords(answer, records), {
    total: 2,
    items: [
      { id: 2, kindLabel: "議會質詢問答", title: "質詢", authority: "臺中市議會", dateLabel: "2026-05-01", url: "https://example.gov.tw/2" },
      { id: 3, kindLabel: "", title: "標題未提供", authority: "桃園市", dateLabel: "官方未提供日期", url: null },
    ],
  });
});

test("chatOtherRecords with a null answer lists every record", () => {
  const result = chatOtherRecords(null, [{ id: 1 }, { id: 2 }]);
  assert.deepEqual(result.items.map(item => item.id), [1, 2]);
  assert.equal(result.total, 2);
  assert.equal(chatOtherRecords(null, [{ id: 1 }]).items[0].authority, "機關未提供");
});

test("chatOtherRecords returns nothing when every record is cited", () => {
  const answer = { sentences: [{ text: "A", record_ids: [1, 2] }] };
  assert.deepEqual(chatOtherRecords(answer, [{ id: 1 }, { id: 2 }]), { items: [], total: 0 });
});

test("chatOtherRecords keeps only the first 20 items", () => {
  const records = Array.from({ length: 25 }, (_, i) => ({ id: i + 1 }));
  const result = chatOtherRecords(null, records);
  assert.equal(result.total, 25);
  assert.equal(result.items.length, 20);
  assert.deepEqual(result.items.map(item => item.id), Array.from({ length: 20 }, (_, i) => i + 1));
});

test("chatOtherRecords handles invalid records without throwing", () => {
  for (const records of [null, "x", {}]) {
    assert.deepEqual(chatOtherRecords(null, records), { items: [], total: 0 });
  }
  const result = chatOtherRecords(null, [null, "x", { title: "無 id" }, { id: 1 }, { id: 1 }, { id: 2 }]);
  assert.deepEqual(result.items.map(item => item.id), [1, 2]);
  assert.equal(result.total, 2);
});

test("ask page lists other records in a collapsible section", () => {
  for (const needle of ["chatOtherRecords(", "其他查到的紀錄", "回答未引用", "national-chat-records"]) {
    assert.ok(askPage.includes(needle), `ask page is missing ${needle}`);
  }
});
