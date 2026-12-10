import { describe, it } from "node:test";
import { strictEqual, ok } from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { emptyResultHint } from "../lib/national-search.js";

const generic = "沒有符合條件的資料。請換個關鍵字，或清除條件瀏覽已收錄的資料。";

describe("emptyResultHint", () => {
  it("returns generic string for empty object", () => {
    strictEqual(emptyResultHint({}), generic);
  });

  it("returns generic string for null", () => {
    strictEqual(emptyResultHint(null), generic);
  });

  it("hints about short q (1-2 chars)", () => {
    strictEqual(emptyResultHint({ q: " 酒駕 " }), "沒有符合條件的資料。1–2 個字只比對標題，可改用 3 個字以上的關鍵字做全文比對。");
  });

  it("no hint for q with 3+ chars", () => {
    strictEqual(emptyResultHint({ q: "酒駕取締" }), generic);
  });

  it("hints about non-national jurisdiction", () => {
    strictEqual(emptyResultHint({ jurisdiction: "臺中市" }), "沒有符合條件的資料。目前只查「臺中市」，可改選「全國」再試。");
  });

  it("no hint for 全國 jurisdiction", () => {
    strictEqual(emptyResultHint({ jurisdiction: "全國" }), generic);
  });

  it("hints about kind with label from KIND_LABELS", () => {
    const msg = emptyResultHint({ kind: "council_qa" });
    ok(msg.includes("目前只查類型「議會質詢問答」"), `expected hint in: ${msg}`);
  });

  it("hints about kind with fallback to raw value", () => {
    const msg = emptyResultHint({ kind: "toString" });
    ok(msg.includes("目前只查類型「toString」"), `expected hint in: ${msg}`);
  });

  it("hints about date restriction when to is set", () => {
    const msg = emptyResultHint({ to: "2026-01-01" });
    ok(msg.endsWith("目前有日期限制，可放寬或清除日期再試。"), `expected hint at end: ${msg}`);
  });

  it("hints about police topic", () => {
    const msg = emptyResultHint({ topic: "police" });
    ok(msg.endsWith("已勾選「只看警政相關」（依標題判斷，可能漏列），可取消勾選再試。"), `expected hint at end: ${msg}`);
  });

  it("lists multiple hints in order 2,3,4,5,6 without generic fallback", () => {
    const msg = emptyResultHint({
      q: "詐",
      jurisdiction: "桃園市",
      kind: "council_qa",
      from: "2026-01-01",
      topic: "police",
    });
    ok(msg.startsWith("沒有符合條件的資料。"), `expected start: ${msg}`);
    ok(msg.includes("1–2 個字只比對標題，可改用 3 個字以上的關鍵字做全文比對。"), `missing q hint: ${msg}`);
    ok(msg.includes("目前只查「桃園市」，可改選「全國」再試。"), `missing jurisdiction hint: ${msg}`);
    ok(msg.includes("目前只查類型「議會質詢問答」"), `missing kind hint: ${msg}`);
    ok(msg.includes("目前有日期限制，可放寬或清除日期再試。"), `missing date hint: ${msg}`);
    ok(msg.includes("已勾選「只看警政相關」（依標題判斷，可能漏列），可取消勾選再試。"), `missing topic hint: ${msg}`);
    ok(!msg.includes("請換個關鍵字，或清除條件瀏覽已收錄的資料。"), `should not contain generic fallback: ${msg}`);
  });
});

describe("page.js integration", () => {
  it("imports and calls emptyResultHint(results.filters)", () => {
    const pagePath = fileURLToPath(new URL("../app/national/page.js", import.meta.url));
    const source = readFileSync(pagePath, "utf8");
    ok(source.includes("emptyResultHint(results.filters)"), "page.js should call emptyResultHint(results.filters)");
    ok(!source.includes("請調整條件後再試。"), "page.js should not contain the old generic message");
  });
});