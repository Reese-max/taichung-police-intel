import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { chatSourceDetails } from "../lib/national-chat.js";

const askPage = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

test("chatSourceDetails returns the kind label and a descriptive link label", () => {
  assert.deepEqual(
    chatSourceDetails({ number: 1, id: 7, title: "質詢紀錄" }, [{ id: 7, kind: "council_qa" }]),
    { kindLabel: "議會質詢問答", linkLabel: "開啟官方原文（另開視窗）：質詢紀錄" },
  );
});

test("chatSourceDetails labels 立法院議案 records", () => {
  const { kindLabel } = chatSourceDetails({ number: 1, id: 7, title: "議案" }, [{ id: 7, kind: "ly_bill" }]);
  assert.equal(kindLabel, "立法院議案");
});

test("chatSourceDetails returns an empty kind label for unknown or missing kinds", () => {
  const source = { number: 1, id: 7, title: "紀錄" };
  assert.equal(chatSourceDetails(source, [{ id: 7, kind: "mystery" }]).kindLabel, "");
  assert.equal(chatSourceDetails(source, [{ id: 7, kind: "toString" }]).kindLabel, "");
  assert.equal(chatSourceDetails(source, [{ id: 7 }]).kindLabel, "");
  assert.equal(chatSourceDetails(source, [{ id: 8, kind: "council_qa" }]).kindLabel, "");
});

test("chatSourceDetails falls back to 標題未提供 in the link label", () => {
  const expected = "開啟官方原文（另開視窗）：標題未提供";
  assert.equal(chatSourceDetails({ number: 1, id: 7, title: "" }, []).linkLabel, expected);
  assert.equal(chatSourceDetails({ number: 1, id: 7 }, []).linkLabel, expected);
});

test("chatSourceDetails handles invalid input without throwing", () => {
  assert.deepEqual(chatSourceDetails(null, []), { kindLabel: "", linkLabel: "" });
  assert.deepEqual(chatSourceDetails("x", []), { kindLabel: "", linkLabel: "" });
  assert.deepEqual(
    chatSourceDetails({ id: 1, title: "A" }, null),
    { kindLabel: "", linkLabel: "開啟官方原文（另開視窗）：A" },
  );
});

test("ask page shows the kind label and names each source link", () => {
  for (const needle of [
    "chatSourceDetails(",
    "details.kindLabel",
    "aria-label={details.linkLabel}",
    "官方原文",
    "官方連結無法驗證",
  ]) {
    assert.ok(askPage.includes(needle), `ask page is missing ${needle}`);
  }
});
