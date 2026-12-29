import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { replyChangeLeadSentence } from "../../../workers/query-gateway/src/national-reply-change-lead.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,outcome) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY', ?)");
  for (const [id, kind, jurisdiction, title, outcome, date] of [
    [1, "council_qa", "臺中市", "王小明議員問警察局：酒駕取締", "加強路檢", "2023-03-01"],
    [2, "council_qa", "臺中市", "李大華議員問警察局：交通安全", "酒駕案件已下降，監視器同步增設", "2026-05-01"],
    [3, "council_qa", "高雄市", "陳小美議員問警察局：路口安全", "監視器將汰換", "2026-04-01"],
    [4, "bill", "臺中市", "公園綠化", "酒駕監視器", "2026-06-01"],
    [5, "dataset", "臺中市", "酒駕統計", null, "2026-07-01"],
  ]) insert.run(id, kind, jurisdiction, String(id), title, date, `https://example.org/${id}`, outcome);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function search(env, params) {
  const response = await worker.fetch(new Request(`https://gateway.example/national/search?${new URLSearchParams(params)}`), env);
  return { status: response.status, json: await response.json() };
}

test("scope=council finds a short keyword in police reply excerpts", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "酒駕", scope: "council", jurisdiction: "臺中市" });
    assert.equal(status, 200);
    assert.deepEqual(json.records.map(record => record.id), [2, 1]);
    assert.equal(json.total, 2);
  } finally { console.error = originalError; sqlite.close(); }
});

test("scope=council finds a long keyword in police reply excerpts", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "監視器", scope: "council", jurisdiction: "臺中市" });
    assert.equal(status, 200);
    assert.deepEqual(json.records.map(record => record.id), [2]);
  } finally { console.error = originalError; sqlite.close(); }
});

test("scope=council reply matches feed jurisdiction facets", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "監視器", scope: "council", facet: "jurisdiction" });
    assert.equal(status, 200);
    assert.deepEqual(json.records.map(record => record.id), [2, 3]);
    assert.deepEqual(json.jurisdiction_counts, [
      { jurisdiction: "臺中市", count: 1 },
      { jurisdiction: "高雄市", count: 1 },
    ]);
  } finally { console.error = originalError; sqlite.close(); }
});

test("scope=council requires every term across title or reply", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "監視器 交通安全", scope: "council" });
    assert.equal(status, 200);
    assert.deepEqual(json.records.map(record => record.id), [2]);
  } finally { console.error = originalError; sqlite.close(); }
});

test("without scope the reply excerpt is not searched", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "酒駕", jurisdiction: "臺中市" });
    assert.equal(status, 200);
    assert.deepEqual(json.records.map(record => record.id), [5, 1]);
    const long = await search({ NATIONAL_DB: db }, { q: "監視器" });
    assert.equal(long.status, 200);
    assert.deepEqual(long.json.records, []);
  } finally { console.error = originalError; sqlite.close(); }
});

test("scope=council handles a keyword with a percent sign", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    const { status, json } = await search({ NATIONAL_DB: db }, { q: "100%", scope: "council" });
    assert.equal(status, 200);
    assert.deepEqual(json.records, []);
  } finally { console.error = originalError; sqlite.close(); }
});

test("scope=council reply matches paginate by keyset cursor", async () => {
  const { sqlite, db } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,outcome) VALUES (?, 's', ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY', ?)")
      .run(6, "council_qa", "臺中市", "6", "監視器維修", "2024-01-01", "https://example.org/6", "已修復");
    const first = await search({ NATIONAL_DB: db }, { q: "監視器", scope: "council", jurisdiction: "臺中市", limit: "1" });
    assert.equal(first.status, 200);
    assert.deepEqual(first.json.records.map(record => record.id), [2]);
    assert.equal(first.json.total, 2);
    assert.ok(first.json.next_cursor);
    const second = await search({ NATIONAL_DB: db }, { q: "監視器", scope: "council", jurisdiction: "臺中市", limit: "1", cursor: first.json.next_cursor });
    assert.equal(second.status, 200);
    assert.deepEqual(second.json.records.map(record => record.id), [6]);
  } finally { console.error = originalError; sqlite.close(); }
});

test("reply-change lead keeps candidates matched only in the reply", () => {
  const lead = replyChangeLeadSentence([
    { id: 1, kind: "council_qa", title: "王小明議員問警察局：酒駕取締", outcome: "加強路檢", event_date: "2023-03-01" },
    { id: 2, kind: "council_qa", title: "李大華議員問警察局：交通安全", outcome: "酒駕案件已下降，監視器同步增設", event_date: "2026-05-01" },
  ], "臺中市警察局對酒駕的質詢怎麼答？前後說法一致嗎？", "酒駕");
  assert.deepEqual(lead.record_ids, [1, 2]);
});
