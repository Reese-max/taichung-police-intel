import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { asksOtherCouncilors } from "../../../workers/query-gateway/src/national-ask.js";

const QUESTION = "臺中市議會王小明議員針對交通執法問過警察局哪些事？";

async function start({ onlyOwn = false, failOnProposer = false } = {}) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', 'council_qa', '臺中市', ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY', ?)");
  const add = (id, title, day, proposer) => insert.run(id, String(id), title, day, `https://example.org/${id}`, proposer);
  if (!onlyOwn) {
    for (let id = 1; id <= 25; id++)
      add(id, `李大華議員問警察局：交通執法事項${id}`, `2025-${String((id - 1) % 12 + 1).padStart(2, "0")}-${String((id - 1) % 27 + 1).padStart(2, "0")}`, "李大華");
  }
  add(26, "王小明議員問警察局：交通執法勤務", "2026-06-01", "王小明");
  add(27, "王小明議員問警察局：交通執法預算", "2025-03-10", "王小明");
  add(28, "王小明議員問警察局：交通執法統計", "2024-05-20", "王小明");
  const failing = values => values.some(value => value === 'proposer : "王小明"');
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values),
    first: async () => { if (failOnProposer && failing(values)) throw new Error("injected store failure"); return statement.get(...values) ?? null; },
    all: async () => { if (failOnProposer && failing(values)) throw new Error("injected store failure"); return { success: true, results: statement.all(...values) }; },
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  let content = '{"q":"交通","jurisdiction":"臺中市"}';
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
  console.error = () => {};
  const ask = async (question, extra = {}) => worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), { ...env, ...extra });
  return { add, ask, setModel: reply => { content = reply; },
    done: () => { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); } };
}

test("national ask lists and counts only the named councilor on a mixed page", async () => {
  const { add, ask, setModel, done } = await start();
  try {
    // Rules path: the name is dropped from the keyword, so the first page mixes councilors.
    let result = await (await ask(QUESTION, { NATIONAL_ASK_ENABLED: "false" })).json();
    assert.equal(result.parser.kind, "rules");
    assert.deepEqual(result.records.map(row => row.id).sort((a, b) => a - b), [26, 27, 28]);
    assert.ok(result.records.every(row => row.proposer === "王小明"));
    assert.equal(result.total, 3);
    assert.equal(result.next_cursor, null);
    assert.equal(result.filters.proposer, "王小明");
    assert.equal(typeof result.filters.q, "string");
    assert.ok(result.filters.q.trim() !== "");
    assert.ok(result.notice.includes("只列出並統計該議員的紀錄"));
    const ids = new Set(result.records.map(row => row.id));
    for (const sentence of result.answer.sentences)
      for (const id of sentence.record_ids) assert.ok(ids.has(id));

    // Model path returning only a topic keyword.
    result = await (await ask(QUESTION)).json();
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id).sort((a, b) => a - b), [26, 27, 28]);
    assert.equal(result.filters.proposer, "王小明");
    assert.equal(result.filters.q, "交通");

    // Model path returning the bureau name, which matches every councilor's titles.
    setModel('{"q":"警察局","jurisdiction":"臺中市"}');
    result = await (await ask("臺中市議會王小明議員問過警察局什麼？")).json();
    assert.ok(result.records.length > 0);
    assert.ok(result.records.every(row => row.proposer === "王小明"));
    assert.equal(result.filters.proposer, "王小明");

    // A stated period is kept on the restricted search.
    add(29, "王小明議員問警察局：交通執法人力", "2025-12-25", "王小明");
    result = await (await ask("臺中市議會王小明議員2025年針對交通執法問過警察局哪些事？", { NATIONAL_ASK_ENABLED: "false" })).json();
    assert.equal(result.records.length, 2);
    assert.ok(result.records.every(row => row.proposer === "王小明" && row.event_date.startsWith("2025")));
    assert.equal(result.filters.from, "2025-01-01");
    assert.equal(result.filters.proposer, "王小明");
  } finally { done(); }
});

test("national ask does not restrict when the question asks for other councilors", async () => {
  const { ask, done } = await start();
  try {
    for (const question of [
      "臺中市議會王小明議員和李大華議員針對交通執法問過警察局哪些事？",
      "除了王小明議員，臺中市議會還有哪些議員問過警察局交通執法？",
    ]) {
      const result = await (await ask(question)).json();
      assert.ok(result.records.some(row => row.proposer === "李大華"));
      assert.equal(result.filters.proposer, undefined);
    }
  } finally { done(); }
});

test("national ask does not restrict when every record is already the councilor's", async () => {
  const { ask, done } = await start({ onlyOwn: true });
  try {
    const result = await (await ask(QUESTION)).json();
    assert.deepEqual(result.records.map(row => row.id).sort((a, b) => a - b), [26, 27, 28]);
    assert.equal(result.filters.proposer, undefined);
    assert.ok(!result.notice.includes("只列出並統計該議員的紀錄"));
  } finally { done(); }
});

test("national ask fails when the restricted search fails", async () => {
  const { ask, done } = await start({ failOnProposer: true });
  try {
    const response = await ask(QUESTION);
    assert.equal(response.status, 503);
    const result = await response.json();
    assert.ok(!Array.isArray(result.records) || result.records.length === 0);
  } finally { done(); }
});

test("asksOtherCouncilors detects questions that need other councilors", () => {
  assert.equal(asksOtherCouncilors("臺中市議會王小明議員最常問警察局什麼？", "王小明"), false);
  assert.equal(asksOtherCouncilors(42, "王小明"), false);
  assert.equal(asksOtherCouncilors("臺中市議會王小明議員最常問警察局什麼？", null), false);
  assert.equal(asksOtherCouncilors("臺中市議會王小明議員和李大華議員針對交通執法問過警察局哪些事？", "王小明"), true);
  assert.equal(asksOtherCouncilors("除了王小明議員，臺中市議會還有哪些議員問過警察局交通執法？", "王小明"), true);
  assert.equal(asksOtherCouncilors("王小明、李大華議員問過什麼", "李大華"), true);
  assert.equal(asksOtherCouncilors("王小明議員每次業務質詢都有發言嗎？", "王小明"), true);
});
