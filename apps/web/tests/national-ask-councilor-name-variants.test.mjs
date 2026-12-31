import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { canonicalName, nameSpellings, proposerMatch } from "../../../workers/query-gateway/src/national-name-variants.js";

test("proposer spellings are unique, bounded and restricted to glyph variants", () => {
  assert.deepEqual(nameSpellings("王小明"), ["王小明"]);
  assert.equal(proposerMatch("王小明"), 'proposer : "王小明"');
  const names = nameSpellings("黃啟峰");
  assert.equal(names.length, 8);
  assert.equal(new Set(names).size, 8);
  assert.deepEqual(nameSpellings("黄啓峯徳").slice(0, 2), ["黃啟峰德", "黄啓峯徳"]);
  assert.equal(nameSpellings("黄啓峯徳").length, 8);
  assert.deepEqual(nameSpellings("黄啓峯徳眞"), ["黃啟峰德真", "黄啓峯徳眞"]);
  assert.equal(proposerMatch('李"啓'), 'proposer : ("李""啟" OR "李""啓")');
  assert.equal(canonicalName("第3、4屆／第１０屆、第十屆"), "第3、4屆／第１０屆、第十屆");
  assert.equal(canonicalName(null), null);
  assert.equal(canonicalName(undefined), undefined);
  assert.deepEqual(nameSpellings(""), [""]);
  assert.equal(canonicalName("陳志杰"), "陳志杰");
  assert.equal(proposerMatch("李啓維"), 'proposer : ("李啟維" OR "李啓維")');
});

test("national ask combines proposer spellings while public search preserves them", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class,proposer) VALUES (?, 's', ?, '臺南市', ?, ?, '2026-01-01', ?, 't', 'h', 'METADATA_ONLY', ?)");
  let id = 0;
  for (const [name, count] of [["李啓維", 3], ["李啟維", 1], ["李啟雄", 2], ["王小明", 25]]) {
    for (let i = 0; i < count; i++) {
      id++;
      insert.run(id, "council_qa", String(id), `${name}議員問警察局：交通執法事項${id}`, `https://example.org/${id}`, name);
    }
  }
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null, all: async () => ({ success: true, results: statement.all(...values) }) }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const ask = async (question, history) => {
    const response = await worker.fetch(new Request("https://gateway.example/national/ask", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, ...(history ? { history: history.map(question => ({ question })) } : {}) }) }), { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false" });
    assert.equal(response.status, 200);
    return response.json();
  };
  const search = async proposer => {
    const response = await worker.fetch(new Request("https://gateway.example/national/search?scope=council&proposer=" + proposer), { NATIONAL_DB: db });
    assert.equal(response.status, 200);
    return response.json();
  };
  const ids = result => result.records.map(row => row.id).sort((a, b) => a - b);
  const expected = [1, 2, 3, 4];
  try {
    const question = "李啟維議員在臺南市議會針對交通執法問過警察局哪些事？";
    for (const name of ["李啟維", "李啓維"]) {
      const text = question.replace("李啟維", name);
      const result = await ask(text);
      assert.equal(result.total, 4);
      assert.equal(result.filters.proposer, "李啟維");
      assert.deepEqual(ids(result), expected);
      for (const row of result.records) {
        assert.equal(row.proposer, "李啟維");
        assert.equal(row.title, `${row.id === 4 ? "李啟維" : "李啓維"}議員問警察局：交通執法事項${row.id}`);
        assert.equal(row.official_url, `https://example.org/${row.id}`);
      }
      for (const sentence of result.answer.sentences) assert.doesNotMatch(sentence.text, /王小明|李啟雄/);
      assert.deepEqual(ids(await ask(text.replace("議員", ""))), expected);
    }
    const followup = await ask("那李啟維呢？", ["臺南市議會王小明議員問過警察局哪些交通執法問題？"]);
    assert.deepEqual(ids(followup), expected);

    const multiple = await ask("李啟維、王小明在臺南市議會針對交通執法問過警察局哪些事？");
    assert.match(multiple.answer.sentences[0].text, /李啟維議員 4 筆.*王小明議員 25 筆/);

    const excluded = await ask("除了李啟維議員以外，臺南市還有哪些議員問過警察局交通執法？");
    assert.ok(excluded.records.length > 0);
    assert.ok(ids(excluded).every(id => !expected.includes(id)));

    const stored = await search("李啟維");
    assert.deepEqual(ids(stored), expected);
    assert.deepEqual(stored.records.sort((a, b) => a.id - b.id).map(row => row.proposer), ["李啓維", "李啓維", "李啓維", "李啟維"]);
    assert.deepEqual((await search("李啟")).records, []);
  } finally { sqlite.close(); }
});
