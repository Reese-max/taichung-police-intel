import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { uncoveredCouncilSentence } from "../../../workers/query-gateway/src/national-empty-hint.js";

test("uncoveredCouncilSentence names the non-six-city police bureau", () => {
  assert.deepEqual(uncoveredCouncilSentence("屏東縣政府警察局怎麼答復議員質詢酒駕"), {
    text: "本站議會資料目前只收錄六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）議會；「屏東縣政府警察局」在議會的質詢與答復尚未收錄，以下若有紀錄，是採購或其他來源，不是該局的議會答復。",
    record_ids: [],
  });
});

test("uncoveredCouncilSentence keeps the matched bureau name with 台 normalized to 臺", () => {
  assert.ok(uncoveredCouncilSentence("台東縣警察局在議會怎麼答").text.includes("「臺東縣警察局」"));
  assert.ok(uncoveredCouncilSentence("嘉義市警察局備詢").text.includes("「嘉義市警察局」"));
});

test("uncoveredCouncilSentence stays silent without council context or for six-city bureaus", () => {
  assert.equal(uncoveredCouncilSentence("屏東縣政府警察局監視器採購案"), null);
  assert.equal(uncoveredCouncilSentence("臺中市政府警察局怎麼答復議員質詢"), null);
  assert.equal(uncoveredCouncilSentence("高雄市警察局質詢"), null);
});

test("uncoveredCouncilSentence keeps the existing council wording when it matches", () => {
  assert.ok(uncoveredCouncilSentence("新竹縣議會酒駕").text.includes("「新竹縣議會」"));
});

async function ask(question, rows) {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', 'bill', '臺中市', ?, ?, '2026-02-01', 'https://example.org', '2026-01-01T00:00:00+00:00', 'h', 'METADATA_ONLY', ?)");
  rows.forEach((row, index) => insert.run(index + 1, String(index + 1), row.title, row.proposer));
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
    }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" });
    assert.equal(response.status, 200);
    return await response.json();
  } finally { console.error = originalError; sqlite.close(); }
}

test("ask opens with the six-city coverage note for a non-six-city police bureau question", async () => {
  const json = await ask("屏東縣政府警察局怎麼答復議員酒駕質詢", [
    { title: "酒駕防制", proposer: "李大華" },
  ]);
  assert.ok(json.answer.sentences[0].text.startsWith("本站議會資料目前只收錄六都"));
  assert.deepEqual(json.answer.sentences[0].record_ids, []);
});
