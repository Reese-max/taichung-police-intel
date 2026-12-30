import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { titleStoredCouncilors } from "../../../workers/query-gateway/src/national-untitled-councilor.js";

test("untitled councilors use stored proposer names for questions and follow-ups", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', ?, '臺中市', ?, ?, '2026-01-01', ?, 't', 'h', 'METADATA_ONLY', ?)");
  let id = 0;
  for (const [name, count] of [["李大華", 25], ["王小明", 3], ["陳美玲", 5]]) {
    for (let i = 0; i < count; i++) {
      id++;
      insert.run(id, "council_qa", String(id), `${name}議員問警察局：交通執法事項${id}`, `https://example.org/${id}`, name);
    }
  }
  id++;
  insert.run(id, "bill", String(id), "交通執法議案", `https://example.org/${id}`, "程序委員會");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null, all: async () => ({ success: true, results: statement.all(...values) }) }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const ask = async (question, history) => {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, ...(history ? { history: history.map(question => ({ question })) } : {}) }) }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" });
    assert.equal(response.status, 200);
    return response.json();
  };
  try {
    const single = await ask("王小明在臺中市議會針對交通執法問過警察局哪些事？");
    assert.equal(single.total, 3);
    assert.equal(single.filters.proposer, "王小明");
    assert.ok(single.records.length && single.records.every(record => record.proposer === "王小明"));
    assert.ok(single.standalone_question.startsWith("王小明議員"));

    const noCity = await ask("王小明問過警察局哪些交通執法問題？");
    assert.equal(noCity.scope, "council");
    assert.ok(noCity.records.length && noCity.records.every(record => record.proposer === "王小明"));

    const multiple = await ask("王小明、李大華在臺中市議會針對交通執法問過警察局哪些事？");
    assert.match(multiple.answer.sentences[0].text, /王小明議員 3 筆.*李大華議員 25 筆/);
    assert.ok(multiple.records.every(record => record.proposer !== "陳美玲"));

    const followup = await ask("那李大華呢？", ["臺中市議會王小明問過警察局哪些交通執法問題？"]);
    assert.equal(followup.standalone_question, "臺中市議會李大華議員問過警察局哪些交通執法問題？");
    assert.ok(followup.records.length && followup.records.every(record => record.proposer === "李大華"));

    for (const text of ["黃守達在臺中市議會問過什麼", "臺中市警察局長王小明怎麼答交通執法質詢", "王小明議員問過警察局什麼", "臺中市議會程序委員會審過哪些議案", "王小明在立法院質詢過什麼"]) {
      assert.deepEqual(await titleStoredCouncilors(db, [text]), [text]);
    }
    const text = "王小明問過警察局什麼";
    assert.deepEqual(await titleStoredCouncilors(null, [text]), [text]);
    assert.deepEqual(await titleStoredCouncilors({ prepare() { throw new Error("failed"); } }, [text]), [text]);
    assert.deepEqual(await titleStoredCouncilors({ prepare() { return { bind() { return { all: async () => ({ success: false }) }; } }; } }, [text]), [text]);
    let prepares = 0;
    const noName = "臺中市議會哪些議員問過詐騙？";
    assert.deepEqual(await titleStoredCouncilors({ prepare() { prepares++; } }, [noName]), [noName]);
    assert.equal(prepares, 0);
  } finally { sqlite.close(); }
});
