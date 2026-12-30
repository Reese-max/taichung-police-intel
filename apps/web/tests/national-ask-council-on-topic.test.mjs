import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { onTopicRecords } from "../../../workers/query-gateway/src/national-topic-scope.js";

const SCHEMA = new URL("../../../national/schema.sql", import.meta.url);
async function seededDb(rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(SCHEMA, "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer,outcome,authority,case_number) VALUES (?, 's', ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY', ?, ?, ?, ?)");
  for (const row of rows) insert.run(row.id, row.kind ?? "council_qa", row.jurisdiction ?? "臺中市", String(row.id), row.title, row.event_date, row.proposer ?? null, row.outcome ?? null, row.authority ?? null, row.case_number ?? null);
  return sqlite;
}

function wrapDb(sqlite) {
  return { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
}

async function ask(question, db) {
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env);
  return { status: response.status, result: await response.json() };
}

function qa(id, fields) {
  return { id, kind: "council_qa", title: "王小明議員問警察局：監視器", proposer: "王小明", event_date: "2025-01-01", ...fields };
}

async function askWithParser(question, rows) {
  const sqlite = await seededDb(rows);
  const originalFetch = globalThis.fetch, originalError = console.error;
  console.error = () => {};
  try {
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '{"q":"監視器","jurisdiction":"臺中市"}' } }] });
    return await ask(question, wrapDb(sqlite));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
}


const QUESTION = "臺中市議會哪些議員質詢過監視器？";
const on = (id, proposer = "王甲明", date = "2021-01-01") => ({ id, title: `${proposer}議員問警察局：監視器設置`, proposer, event_date: date, outcome: "已設置監視器" });
const off = (id, date = "2025-01-01") => ({ id, title: "陳丙明議員問警察局：路口交通壅塞", proposer: "陳丙明", event_date: date, outcome: "將調閱監視器了解車流" });
const sentences = result => result.answer.sentences.map(s => s.text);

test("ranking excludes off-topic rows while retaining the page", async () => {
  const { status, result } = await askWithParser(QUESTION, [on(1), on(2), on(3, "王乙明"), ...Array.from({ length: 5 }, (_, i) => off(i + 4))]);
  assert.equal(status, 200);
  assert.ok(sentences(result)[0].startsWith("依本頁 3 筆質詢紀錄"), JSON.stringify(sentences(result)));
  assert.ok(!sentences(result).some(s => /陳丙明（\d+ 筆/.test(s)));
  assert.equal(sentences(result).filter(s => s.startsWith("另有 5 筆紀錄的質詢摘錄沒有提到「監視器」")).length, 1);
  assert.equal(result.records.length, 8);
});

test("pooled ranking uses on-topic rows and cites available records", async () => {
  const { result } = await askWithParser(QUESTION, [...Array.from({ length: 5 }, (_, i) => on(i + 1)), ...Array.from({ length: 30 }, (_, i) => off(i + 6))]);
  assert.ok(sentences(result)[0].includes("本次查詢 5 筆"), JSON.stringify(sentences(result)));
  assert.ok(sentences(result).some(s => s.startsWith("另有 30 筆紀錄")));
  const ids = new Set(result.records.map(r => r.id));
  for (const s of result.answer.sentences) for (const id of s.record_ids) assert.ok(ids.has(id), `missing ${id}`);
});

test("follow-up commitment excludes the off-topic case", async () => {
  const { result } = await askWithParser("臺中市警察局對監視器的質詢，承諾過哪些會後提供的資料？", [
    { ...on(1), outcome: "會後提供監視器汰換清冊" }, { ...off(2), outcome: "會後提供書面資料，並檢視監視器" },
  ]);
  assert.ok(sentences(result)[0].includes("有 1 筆"), JSON.stringify(sentences(result)));
  assert.ok(!sentences(result)[0].includes("書面資料"));
});

test("all off-topic rows yield a warning instead of a ranking", async () => {
  const { result } = await askWithParser(QUESTION, [off(1), off(2)]);
  assert.ok(sentences(result)[0].startsWith("本次查到的 2 筆紀錄，質詢摘錄都沒有提到「監視器」"), JSON.stringify(sentences(result)));
  assert.ok(!sentences(result).some(s => s.includes("筆數最多的是")));
});

test("per-term rankings count only on-topic rows and add one note", async () => {
  const { result } = await askWithParser("臺中市議會第3屆和第4屆，哪些議員最常質詢監視器？", [on(1), off(2, "2021-02-01"), off(3, "2021-03-01"), on(4, "王乙明", "2025-01-01")]);
  assert.ok(sentences(result)[0].startsWith("第3屆（2018-12-25 至 2022-12-24）本站查到 1 筆"), JSON.stringify(sentences(result)));
  assert.equal(sentences(result).filter(s => s.startsWith("另有 2 筆")).length, 1);
});

test("synonyms, other record kinds and unrecognised keywords", () => {
  const records = [{ kind: "council_qa", title: "王甲明議員問警察局：員額不足" }, { kind: "council_written_interpellation", title: "交通壅塞" }];
  const scoped = onTopicRecords(records, "警力", "警力");
  assert.strictEqual(scoped.records, records);
  assert.equal(scoped.offTopicCount, 0);
  const mixed = [{ ...off(9), kind: "council_qa" }, { kind: "council_written_interpellation", title: "交通壅塞" }];
  assert.deepEqual(onTopicRecords(mixed, "監視器", "監視器").records, [mixed[1]]);
  const named = [{ ...on(10), kind: "council_qa" }, { ...off(11), kind: "council_qa" }];
  assert.equal(onTopicRecords(named, "王甲明議員問過監視器嗎？", "王甲明議員 監視器").offTopicCount, 1);
  for (const keyword of ["冷氣", "警察局"]) {
    const result = onTopicRecords(records, keyword, keyword);
    assert.strictEqual(result.records, records);
    assert.equal(result.offTopicCount, 0);
  }
});
