import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, date] of [
    [1, "cib_case_news", "全國", "破獲跨境詐騙機房", "2026-12-20"],
    [2, "cib_case_news", "全國", "查獲毒品工廠", "2026-12-18"],
    [3, "police_press_release", "全國", "警政署打詐新聞稿", "2026-12-19"],
    [4, "bill", "臺中市", "請市府說明刑事局破案快訊", "2026-12-01"],
  ]) insert.run(id, kind, jurisdiction, String(id), title, date, `https://example.org/${id}`);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function ask(env, question) {
  return (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
}

test("council questions naming 議會 stay off official record kinds", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "臺中市議會對刑事局破案快訊有什麼看法？");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.filters.jurisdiction, "臺中市");

    result = await ask(env, "臺中市議會關於警政統計通報的討論");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.filters.jurisdiction, "臺中市");

    result = await ask(env, "臺北市議會關於打詐成效的紀錄");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.filters.jurisdiction, "臺北市");

    result = await ask(env, "高雄市議會對警政署新聞稿的意見");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.filters.jurisdiction, "高雄市");

    result = await ask(env, "臺中市議會有關大法官釋字的討論");
    assert.equal("kind" in result.filters, false);
    assert.equal(result.filters.jurisdiction, "臺中市");
  } finally { sqlite.close(); }
});

test("official-kind routing still applies without council wording", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    let result = await ask(env, "刑事局破案快訊有哪些？");
    assert.equal(result.filters.kind, "cib_case_news");

    result = await ask(env, "警政署新聞稿");
    assert.equal(result.filters.kind, "police_press_release");
  } finally { sqlite.close(); }
});
