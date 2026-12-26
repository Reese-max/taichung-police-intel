import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { optionalFeedUrl } from "../lib/about-feed.js";
import { buildFeedUrl } from "../lib/national-search.js";

const page = await readFile(new URL("../app/about/page.js", import.meta.url), "utf8");
const css = await readFile(new URL("../app/about/about.css", import.meta.url), "utf8");
const frame = await readFile(new URL("../components/GovIntelFrame.js", import.meta.url), "utf8");
const wrangler = await readFile(new URL("../../../workers/query-gateway/wrangler.jsonc", import.meta.url), "utf8");
const nationalAsk = await readFile(new URL("../../../workers/query-gateway/src/national-ask.js", import.meta.url), "utf8");
const wranglerVar = name => wrangler.match(new RegExp(`"${name}":\\s*"([^"]+)"`))?.[1];

test("shared navigation keeps existing destinations and adds about last", () => {
  const routes = ["/", "/public-query/", "/national/", "/research/", "/tracking/", "/live/", "/sources/", "/about/"];
  const positions = routes.map(route => frame.indexOf(`["${route}",`));
  assert.ok(positions.every(position => position >= 0), "every expected destination is present");
  assert.deepEqual([...positions].sort((a, b) => a - b), positions, "destination order is retained");
  assert.match(frame, /\["\/about\/", "關於"\]/);
  assert.equal(frame.indexOf('["/about/", "關於"]'), frame.lastIndexOf('["/about/", "關於"]'));
});

test("about page metadata and guided-tour links match the required routes", () => {
  assert.match(page, /title:\s*"關於｜警察工作知識查詢"/);
  for (const href of ["/national/", "/tracking/", "/sources/", "/public-query/"]) {
    assert.ok(page.includes(`href="${href}"`), `${href} link is present`);
  }
  assert.match(page, /台北市有沒有警察局的採購案/);
  assert.match(page, /https:\/\/github\.com\/Reese-max\/taichung-police-intel/);
});

test("AI disclosure facts stay in sync with query gateway configuration", () => {
  const dailyCalls = wranglerVar("NATIONAL_ASK_DAILY_CALLS");
  const ipDailyCalls = wranglerVar("NATIONAL_ASK_IP_DAILY_CALLS");
  const model = nationalAsk.match(/const PARSE_MODEL_NAME = "([^"]+)"/)?.[1];
  assert.match(dailyCalls || "", /^\d+$/);
  assert.match(ipDailyCalls || "", /^\d+$/);
  assert.equal(wranglerVar("RESEARCH_ENABLED"), "false");
  assert.ok(page.includes(`dailyCalls: "${dailyCalls}"`));
  assert.ok(page.includes(`ipDailyCalls: "${ipDailyCalls}"`));
  assert.equal(JSON.parse(wrangler).ai?.binding, "AI");
  assert.equal(model, "Gemma 4 26B");
  assert.ok(page.includes(`model: "${model}"`));
  assert.ok(page.includes("全站每日最多 {ASK_DISCLOSURE.dailyCalls} 次，每個 IP 每日最多 {ASK_DISCLOSURE.ipDailyCalls} 次，每天上午 8 點重新計算。"));
  assert.ok(page.includes("公開研究的模型功能目前關閉，因此本頁不把這些功能描述為可使用功能。"));
  assert.doesNotMatch(page, /NATIONAL_ASK_DAILY_CALLS|NATIONAL_ASK_IP_DAILY_CALLS|RESEARCH_ENABLED=false/);
  assert.match(page, /模型不決定資料類型；類型由你在搜尋表單選擇/);
  assert.match(page, /官方紀錄本身不會由 AI 生成或改寫/);
  assert.match(page, /模型關閉、太慢、超過每日額度或找不到結果時，系統改用規則解析/);
  assert.match(page, /請勿輸入姓名、身分證字號、電話、地址或其他個人資料/);
});

test("RSS feed URL is real when configured and omitted when unset or invalid", () => {
  assert.equal(
    optionalFeedUrl("https://gateway.example/query/", buildFeedUrl),
    "https://gateway.example/national/feed.xml",
  );
  assert.equal(optionalFeedUrl("", buildFeedUrl), "");
  assert.equal(optionalFeedUrl("https://user:pass@example.com", buildFeedUrl), "");
  assert.equal(optionalFeedUrl("https://gateway.example/query/", () => { throw new Error("bad gateway"); }), "");
  assert.match(page, /optionalFeedUrl\(GATEWAY, buildFeedUrl\)/);
  assert.match(page, /RSS 資訊流可在 \/national\/ 頁面取得/);
});

test("limitations and evidence keep the documented caveats and exact figures", () => {
  assert.match(page, /88%/);
  assert.match(page, /96\.7%/);
  assert.match(page, /Playwright 機器時間加上 KLM 鍵擊層級模型/);
  assert.match(page, /不是人工碼表研究/);
  assert.match(page, /5 個可量測網站/);
  assert.match(page, /29 筆與另一家族的獨立模型相同/);
  assert.match(page, /不是人工標準答案/);
  assert.match(page, /95% 信賴區間約 83%～99%/);
  assert.match(page, /有些議會紀錄沒有可驗證日期/);
  assert.match(page, /官方用不同說法時可能漏掉/);
});

test("about page reuses the site tokens and keeps mobile and accessibility constraints", () => {
  assert.match(css, /var\(--surface-solid\)/);
  assert.match(css, /var\(--accent\)/);
  assert.match(css, /\.about-page \.about-primary-action\s*\{\s*color:\s*var\(--bg\)/);
  assert.match(css, /min-height:\s*44px/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /prefers-reduced-motion:\s*reduce/);
  assert.match(css, /@media \(max-width: 680px\)/);
  assert.doesNotMatch(css, /linear-gradient|purple|emoji|box-shadow:\s*0\s+0\s+\d+px\s+var\(--accent/);
});
