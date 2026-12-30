import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { askedExclusions, withExclusions } from "../../../workers/query-gateway/src/national-exclusions.js";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('交通'), ('詐騙'), ('詐欺'), ('毒品')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,proposer,authority,outcome,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', ?, ?, ?, '2026-01-01', ?, '警察局', '警察局答覆', 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  let id = 0;
  for (const city of ["臺中市", "臺南市"]) for (const [name, topic] of [["王大同", "交通"], ["王大同", "詐騙"], ["陳小美", "詐騙"], ["陳小美", "詐欺"], ["陳小美", "毒品"]]) {
    id++; insert.run(id, city, String(id), `${name}議員質詢警察局：${topic}問題`, name);
  }
  for (let i = 0; i < 22; i++) { id++; insert.run(id, "臺中市", String(id), `陳小美議員質詢警察局：毒品問題${i}`, "陳小美"); }
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null, all: async () => ({ success: true, results: statement.all(...values) }) }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const ask = async (question, history = []) => { const res = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history: history.map(question => ({ question })) }) }), env); assert.equal(res.status, 200); return res.json(); };
  return { sqlite, env, ask };
}

test("exclude topics and councilors across searches, pages, cities and follow-ups", async () => {
  const { sqlite, env, ask } = await setup();
  const oldFetch = globalThis.fetch;
  try {
    const question = "臺中市議員除了交通以外，還問過警察局哪些問題？";
    let result = await ask(question);
    assert.equal(result.total, 26, JSON.stringify(result));
    assert.equal(result.records.length, 20);
    assert.ok(result.records.every(row => row.jurisdiction === "臺中市" && !row.title.includes("交通")));
    assert.ok(result.answer.sentences.some(s => s.text.includes("排除標題提到「交通」")));
    assert.ok(result.answer.sentences.every(s => !s.record_ids.includes(1)));
    const paging = validateAskResponse(result).paging;
    const page = await (await worker.fetch(new Request(buildSearchUrl("https://gateway.example", { ...result.filters, ...paging }, result.next_cursor)), env)).json();
    assert.equal(page.records.length, 6);
    assert.ok(page.records.every(row => !row.title.includes("交通")));
    let modelUser;
    env.NATIONAL_ASK_ENABLED = "true"; env.MINIMAX_API_KEY = "test";
    globalThis.fetch = async (url, options) => { const body = JSON.parse(options.body); if (!modelUser) modelUser = body.messages.find(m => m.role === "user").content; return Response.json({ choices: [{ message: { content: '{"q":"警察局","jurisdiction":"臺中市"}' } }] }); };
    const modeled = await ask(question);
    assert.ok(!modelUser.includes("交通"));
    assert.deepEqual(modeled.records.map(r => r.id), result.records.map(r => r.id));
    env.NATIONAL_ASK_ENABLED = "false"; globalThis.fetch = oldFetch;
    result = await ask("臺中市議員除了詐騙以外，還問過警察局哪些問題？");
    assert.ok(result.records.every(row => !/詐騙|詐欺/.test(row.title)));
    result = await ask("除了王大同議員以外，臺中市還有哪些議員問過警察局詐騙？");
    assert.ok(result.records.length > 0 && result.records.every(row => row.proposer === "陳小美"), JSON.stringify(result));
    result = await ask("臺中市和臺南市議員除了交通以外，問過警察局哪些問題？");
    assert.deepEqual(new Set(result.records.map(r => r.jurisdiction)), new Set(["臺中市", "臺南市"]));
    assert.ok(result.records.every(row => !row.title.includes("交通")));
    result = await ask("除了交通以外呢？", ["臺中市議員問過警察局哪些問題？"]);
    assert.ok(result.records.length && result.records.every(row => !row.title.includes("交通")), JSON.stringify(result));
    result = await ask("那臺南市呢？", [result.standalone_question]);
    assert.ok(result.records.length && result.records.every(row => row.jurisdiction === "臺南市" && !row.title.includes("交通")), JSON.stringify(result));
    const facet = await (await worker.fetch(new Request("https://gateway.example/national/search?scope=council&q=毒品&facet=jurisdiction&exclude=交通&exclude_proposer=王大同"), env)).json();
    assert.equal(facet.total, 24);
    assert.equal(facet.jurisdiction_counts.reduce((sum, item) => sum + item.count, 0), 24);
    for (const query of ["scope=council&exclude=", "scope=council&exclude=%00", "exclude_proposer=王大同", "scope=council&exclude_proposer=王", `scope=council&${Array(6).fill("exclude_proposer=王大同").join("&")}`]) assert.equal((await worker.fetch(new Request(`https://gateway.example/national/search?${query}`), env)).status, 400);
    for (const query of ["exclude=交通", "scope=council&exclude=交", `scope=council&${Array(21).fill("exclude=交通").join("&")}`]) assert.equal((await worker.fetch(new Request(`https://gateway.example/national/search?${query}`), env)).status, 400);
  } finally { globalThis.fetch = oldFetch; sqlite.close(); }
});

test("exclusion parsing is conservative and round-trips", () => {
  for (const q of [null, "警察局如何排除交通壅塞", "請排除交通障礙", "除了交通，也請列出臺中市議員問過的詐騙問題", "除了臺中市以外，議員問過哪些詐騙問題", "除了交通以外還有什麼提案？"]) assert.equal(askedExclusions(q), null, String(q));
  const original = askedExclusions("臺中市議員除了交通和王大同議員以外，問過警察局哪些問題？");
  const roundtrip = askedExclusions(withExclusions(original.text, original));
  assert.deepEqual(roundtrip, original);
  for (const q of ["撇除交通，議員問過什麼？", "請不含交通的問題", "交通的先不要列，議員問過什麼？", "交通不要算進去，議員問過什麼？", "除了交通與毒品之外，議員問過什麼？", "除了王大同和陳小美議員之外，議員問過什麼？"]) assert.ok(askedExclusions(q), q);
  for (const q of ["除了交通和臺中市以外，問過什麼？", "除了交通和議案以外，問過什麼？", "除了交通、詐騙、毒品、酒駕、竊盜、槍枝以外，問過什麼？", "除了交通以外，交通問題有哪些？"]) assert.equal(askedExclusions(q), null, q);
  assert.deepEqual(new Set(askedExclusions("除了詐騙以外，議員問了什麼？").words), new Set(["詐騙", "詐欺", "反詐", "打詐"]));
  assert.throws(() => buildSearchUrl("https://gateway.example", { scope: "council", exclude_proposers: ["王"] }), { code: "INVALID_ARGUMENTS" });
  assert.throws(() => buildSearchUrl("https://gateway.example", { exclude: ["交通"] }), { code: "INVALID_ARGUMENTS" });
});
