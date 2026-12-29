import { describe, it } from "node:test";
import { strictEqual, ok } from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { emptyResultHint } from "../lib/national-search.js";

describe("emptyResultHint jurisdiction hint points to 全部", () => {
  it("hints for 全國 jurisdiction", () => {
    strictEqual(emptyResultHint({ jurisdiction: "全國" }), "沒有符合條件的資料。目前只查「全國」，可改選「全部」再試。");
  });

  it("hints for 立法院 jurisdiction", () => {
    strictEqual(emptyResultHint({ jurisdiction: "立法院" }), "沒有符合條件的資料。目前只查「立法院」，可改選「全部」再試。");
  });

  it("hints for 高雄市 jurisdiction", () => {
    strictEqual(emptyResultHint({ jurisdiction: "高雄市" }), "沒有符合條件的資料。目前只查「高雄市」，可改選「全部」再試。");
  });

  it("returns generic string for empty object", () => {
    strictEqual(emptyResultHint({}), "沒有符合條件的資料。請換個關鍵字，或清除條件瀏覽已收錄的資料。");
  });

  it("never suggests 可改選「全國」 for any jurisdiction", () => {
    for (const jurisdiction of ["全國", "立法院", "高雄市"]) {
      const msg = emptyResultHint({ jurisdiction });
      ok(!msg.includes("可改選「全國」"), `unexpected 全國 suggestion in: ${msg}`);
    }
  });
});

describe("page.js all-jurisdictions option is labeled 全部", () => {
  const source = readFileSync(fileURLToPath(new URL("../app/national/page.js", import.meta.url)), "utf8");

  it("labels the empty-value option 全部, not 全國", () => {
    ok(source.includes('<option value="">全部</option>'), "page.js should offer <option value=\"\">全部</option>");
    ok(!source.includes('<option value="">全國</option>'), "page.js should not offer a second 全國 option");
  });

  it("summarizes an empty jurisdiction filter as 全部", () => {
    ok(source.includes('results.filters.jurisdiction || "全部"'), "page.js should fall back to 全部 in searchConditions");
    ok(!source.includes('results.filters.jurisdiction || "全國"'), "page.js should not fall back to 全國 in searchConditions");
  });
});
