import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test, { mock } from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { sessionUrlNeedles } from "../../../workers/query-gateway/src/national-council-session.js";

test("Tainan proceedings filenames identify council sessions", async () => {
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-30T04:00:00Z") });
  const sqlite = new DatabaseSync(":memory:");
  try {
    sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
    sqlite.exec("INSERT INTO sources VALUES ('N-COUNCIL-TNN-QA','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
    sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('詐騙'), ('毒品')");
    const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 'N-COUNCIL-TNN-QA', 'council_qa', '臺南市', ?, '議員問詐騙', ?, '臺南市議會議事錄', '警察局答覆詐騙', '林議員', ?, 't', 'h', 'METADATA_ONLY')");
    const add = (id, filename, date) => insert.run(id, String(id), date, `https://www.tncc.gov.tw/warehouse/x/${encodeURIComponent(filename)}#page=${id}`);
    add(1, "臺南市議會第4屆第7次定期會議事錄.pdf", "2026-06-10");
    add(2, "臺南市議會第4屆第6次定期會議事錄.pdf", "2025-11-20");
    add(3, "臺南市議會第四屆 第二次定期會議事錄.pdf", "2024-05-10");
    const db = { prepare(sql) {
      const statement = sqlite.prepare(sql);
      const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
        all: async () => ({ success: true, results: statement.all(...values) }) });
      return { ...wrap([]), bind: (...values) => wrap(values) };
    } };
    const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
    const ask = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
    }), env)).json();
    const sixth = "臺南市議會第4屆第6次定期會問過詐騙嗎？";
    const third = "臺南市議會第4屆第3次定期會問過詐騙嗎？";
    const ids = result => result.records.map(row => row.id);
    const hasSentence = (result, ...texts) => result.answer.sentences.some(sentence => texts.every(text => sentence.text.includes(text)));

    let result = await ask(sixth);
    assert.deepEqual(ids(result), [2], JSON.stringify(result));
    assert.equal(result.session, "4-6-regular");
    assert.equal(hasSentence(result, "沒有標示會期"), false);
    result = await ask("臺南市議會第4屆第2次定期會問過詐騙嗎？");
    assert.deepEqual(ids(result), [3], JSON.stringify(result));
    result = await ask("臺南市議會上個會期問過詐騙嗎？");
    assert.deepEqual(ids(result), [1], JSON.stringify(result));
    assert.ok(hasSentence(result, "上個會期", "第4屆第7次定期會"));
    result = await ask(third);
    assert.deepEqual(ids(result), [], JSON.stringify(result));
    assert.ok(hasSentence(result, "第4屆第3次定期會", "其他會期另有 3 筆"));

    add(4, "r1.pdf", "2025-03-01");
    result = await ask(third);
    assert.deepEqual(ids(result).sort(), [1, 2, 3, 4], JSON.stringify(result));
    assert.ok(hasSentence(result, "沒有標示會期"));
    assert.deepEqual(ids(await ask(sixth)), [2]);
    insert.run(5, "5", "2025-03-02", "https://www.tncc.gov.tw/warehouse/x/%E7%AC.pdf#page=1");
    assert.deepEqual(ids(await ask(sixth)), [2]);
    result = await (await worker.fetch(new Request("https://gateway.example/national/search?scope=council&jurisdiction=臺南市&session=4-7-regular"), env)).json();
    assert.deepEqual(ids(result), [1], JSON.stringify(result));
    assert.deepEqual(sessionUrlNeedles({ term: 14, number: 21, type: "extra" }),
      ["第14屆第21次臨時", "第十四屆第二十一次臨時"].map(encodeURIComponent));
  } finally { sqlite.close(); mock.timers.reset(); }
});
