import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { genericPoliceCouncilTopic } from "../../../workers/query-gateway/src/national-ask.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-KHH-CAT','p','a','高雄市','r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'),('警政'),('監視器')");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const today = ["year", "month", "day"].map(name => parts.find(part => part.type === name).value).join("-");
  const back = days => new Date(Date.parse(today + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?,?,?,?,?,?,?,?,?,'t','h','METADATA_ONLY',?)");
  insert.run(1, "N-COUNCIL-KHH-CAT", "council_transcript", "高雄市", "1", "警消衛環部門業務質詢", "質詢答復譯文稿（警消衛環）", back(30), "https://example.org/1", "王甲一、李乙二");
  insert.run(2, "s", "bill", "高雄市", "2", "請警察局加強巡邏", null, null, "https://example.org/2", null);
  insert.run(3, "N-COUNCIL-KHH-CAT", "council_transcript", "高雄市", "3", "市政總質詢", "質詢答復譯文稿（市政總質詢）", back(10), "https://example.org/3", "陳丙三");
  insert.run(4, "s", "council_written_interpellation", "臺北市", "4", "監視器維護進度", null, today, "https://gaz.tcc.gov.tw/pdf/viewer.html?id=abc1", "林丁四");
  insert.run(5, "s", "council_written_interpellation", "臺北市", "5", "餐廳食安稽查", null, today, "https://gaz.tcc.gov.tw/pdf/viewer.html?id=abc2", "林丁四");
  insert.run(6, "s", "bill", "臺北市", "6", "警政業務提案", null, null, "https://example.org/6", null);
  insert.run(7, "s", "council_qa", "臺中市", "7", "王小明議員問警察局：監視器", null, today, "https://example.org/7", "王小明");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db, today, back };
}

async function ask(env, question) {
  return (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
}

test("bare 警察局/警政 keywords become the police topic inside council scope", async () => {
  const { sqlite, db, today, back } = await setup();
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const originalFetch = globalThis.fetch, originalError = console.error;
  let modelFilters;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify(modelFilters) } }] });
  console.error = () => {};
  try {
    // 高雄目錄標題沒有「警察局」；泛稱改為 police 主題才找得到警消衛環質詢場次
    modelFilters = { q: "警察局", jurisdiction: "高雄市" };
    let result = await ask(env, "高雄市警察局在最近一次業務質詢中回應了哪些議員？");
    assert.deepEqual(result.parser, { kind: "llm", model: "MiniMax-M2.7" });
    assert.equal(result.filters.topic, "police");
    assert.ok(!("q" in result.filters));
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes(`最近一次是 ${back(30)}`)
      && sentence.text.includes("王甲一") && sentence.text.includes("李乙二")));

    // 臺北書面質詢標題只有主題；泛稱改為 police 主題才列得出今年查不到答復的件
    modelFilters = { q: "警政", jurisdiction: "臺北市" };
    result = await ask(env, "臺北市議會今年哪些警政書面質詢還查不到答復？");
    assert.equal(result.filters.topic, "police");
    assert.equal(result.filters.from, `${today.slice(0, 4)}-01-01`);
    assert.deepEqual(result.records.map(row => row.id), [4]);
    assert.ok(result.answer.sentences.some(sentence => sentence.text.includes("未見答復連結")
      && sentence.text.includes("監視器維護進度")));

    const search = async query => (await worker.fetch(new Request(`https://gateway.example/national/search?${query}`), env)).json();
    let body = await search("topic=police&scope=council&jurisdiction=" + encodeURIComponent("高雄市"));
    assert.deepEqual(body.records.map(row => row.id), [1, 2]);
    body = await search("topic=police&jurisdiction=" + encodeURIComponent("高雄市"));
    assert.deepEqual(body.records.map(row => row.id), [2]);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});

test("genericPoliceCouncilTopic only rewrites bare police words in council scope", () => {
  const councilQuestion = "臺中市議會議員質詢過警察局哪些事？";
  for (const [filters, question, councilScope] of [
    [{ q: "監視器", jurisdiction: "臺中市" }, councilQuestion, true],
    [{ q: "警察局", jurisdiction: "臺中市" }, councilQuestion, false],
    [{ q: "警察局" }, "臺北市議會有哪些警察局提案？", true],
    [{ q: "警察局" }, "高雄市議會總質詢問了警察局什麼？", true],
    [{ q: "警察局" }, "臺中市議會王小明議員問過警察局什麼？", true],
    [{ q: "警察局", kind: "council_qa" }, councilQuestion, true],
  ]) assert.equal(genericPoliceCouncilTopic(filters, question, councilScope), filters);

  const input = { q: "警察局", jurisdiction: "臺中市", from: "2026-01-01", to: "2026-12-31" };
  const rewritten = genericPoliceCouncilTopic(input, councilQuestion, true);
  assert.deepEqual(rewritten, { jurisdiction: "臺中市", from: "2026-01-01", to: "2026-12-31", topic: "police" });
  assert.notEqual(rewritten, input);
  assert.deepEqual(input, { q: "警察局", jurisdiction: "臺中市", from: "2026-01-01", to: "2026-12-31" });
});
