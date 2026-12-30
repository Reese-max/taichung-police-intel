import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { parseChiefLabel, chiefsFromQuestion } from "../../../workers/query-gateway/src/national-police-chief.js";
import { buildSearchUrl, validateAskResponse } from "../lib/national-search.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO police_terms(term) VALUES ('警察'), ('警政'), ('詐騙'), ('酒駕'), ('廳舍')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,authority,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', ?, ?, ?, ?, ?, ?, ?, ?, 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "王大同議員問警察局：詐騙宣導成效", "2026-03-01", "第4屆第8次定期會", "已加強宣導", "王大同", "警察局林局長大華");
  insert.run(2, "臺中市", "2", "陳小美議員問警察局：詐騙攔阻件數", "2026-06-01", "第4屆第8次定期會", "持續攔阻", "陳小美", "警察局林局長大華");
  insert.run(3, "臺中市", "3", "李大華議員問警察局：詐騙案件數", "2026-05-01", "第4屆第8次定期會", "案件數下降", "李大華", "警察局陳局長志明");
  insert.run(4, "臺中市", "4", "周議員問警察局：詐騙熱點巡邏", "2026-04-01", "第4屆第8次定期會", "加強巡邏", "周議員", "警察局局長");
  insert.run(5, "臺北市", "5", "徐立信議員問警察局：詐騙宣導", "2026-07-01", "第14屆第5次定期會", "持續宣導", "徐立信", "臺北市政府警察局");
  insert.run(6, "桃園市", "6", "陳議員問警察局：詐騙攔截", "2026-08-01", "第3屆第4次定期會", "加強攔截", "陳議員", "廖警察局長");
  insert.run(7, "桃園市", "7", "林議員問警察局：詐騙宣導", "2026-09-01", "第3屆第4次定期會", "持續宣導", "林議員", "警察局長");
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
  return { sqlite, env, ask };
}

const LABELS = ["警察局林局長大華", "警察局陳局長志明", "警察局局長", "臺北市政府警察局", "廖警察局長", "警察局長", "警察局方局長仰寧"];

test("questions naming a police chief list only that chief's replies", async () => {
  const { sqlite, env, ask } = await setup();
  const originalError = console.error;
  console.error = () => {};
  try {
    // 1. Full name that is stored: only the two rows answered by 林大華.
    let result = await ask("臺中市警察局林大華局長怎麼答復詐騙問題？");
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2], JSON.stringify(result));
    assert.deepEqual(result.answerers, ["警察局林局長大華"]);
    assert.equal(result.total, 2);
    assert.equal(result.total_capped, false);
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("只列出官方紀錄標示由「林大華局長」答復的質詢")), JSON.stringify(result.answer.sentences));
    assert.ok(result.answer.sentences.every(sentence => (sentence.record_ids ?? []).every(id => [1, 2].includes(id))),
      JSON.stringify(result.answer.sentences));
    assert.ok(!("answerer" in result.filters), JSON.stringify(result.filters));

    // 2. Surname only 林局長 matches the stored 林局長大華 label.
    result = await ask("臺中市警察局林局長怎麼答復詐騙問題？");
    assert.deepEqual(result.records.map(row => row.id).sort(), [1, 2], JSON.stringify(result));
    assert.deepEqual(result.answerers, ["警察局林局長大華"]);

    // 3. A named chief with no stored label: nobody else's replies are listed.
    result = await ask("臺中市警察局王小明局長怎麼答復詐騙問題？");
    assert.deepEqual(result.records, [], JSON.stringify(result));
    assert.equal(result.total, 0);
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("查不到「王小明局長」符合條件的答復") && sentence.text.includes("不限答復人時另有 4 筆")),
      JSON.stringify(result.answer.sentences));

    // 4. Generic 警察局長 names nobody: all four rows, no answerers.
    result = await ask("臺中市警察局長怎麼答復詐騙問題？");
    assert.deepEqual(new Set(result.records.map(row => row.id)), new Set([1, 2, 3, 4]), JSON.stringify(result));
    assert.equal(result.total, 4);
    assert.equal(result.answerers, undefined);

    // 5. Taipei labels carry no name: rows stay, with the unlabelled note.
    result = await ask("臺北市警察局陳志明局長怎麼答復詐騙問題？");
    assert.deepEqual(result.records.map(row => row.id), [5], JSON.stringify(result));
    assert.equal(result.answerers, undefined);
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("臺北市的紀錄沒有標示答復人姓名，無法只列出「陳志明局長」的答復")),
      JSON.stringify(result.answer.sentences));

    // 6. Taoyuan stores surname only: 廖局長 keeps the 廖警察局長 row and says so.
    result = await ask("桃園市警察局廖局長怎麼答復詐騙問題？");
    assert.deepEqual(result.records.map(row => row.id), [6], JSON.stringify(result));
    assert.deepEqual(result.answerers, ["廖警察局長"]);
    assert.ok(result.answer.sentences.some(sentence =>
      sentence.text.includes("官方紀錄只寫姓氏，無法確認是否為同一人")), JSON.stringify(result.answer.sentences));
  } finally { console.error = originalError; sqlite.close(); }
});

test("later pages keep the answerer condition", async () => {
  const { sqlite, env, ask } = await setup();
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,case_number,outcome,proposer,authority,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'council_qa', '臺中市', ?, ?, ?, ?, '警察局答復', ?, '警察局林局長大華', 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  for (let i = 0; i < 22; i++) insert.run(10 + i, String(10 + i), `周議員問警察局：詐騙宣導成效 ${i}`, `2025-${String(1 + (i % 12)).padStart(2, "0")}-15`, "第4屆第8次定期會", "周議員");
  const originalError = console.error;
  console.error = () => {};
  try {
    const result = await ask("臺中市警察局林大華局長怎麼答復詐騙問題？");
    assert.deepEqual(result.answerers, ["警察局林局長大華"]);
    assert.equal(result.records.length, 20, JSON.stringify(result.records.map(row => row.id)));
    const data = validateAskResponse(result);
    assert.deepEqual(data.paging.answerers, ["警察局林局長大華"]);
    const pageUrl = buildSearchUrl("https://gateway.example", { ...data.filters, ...data.paging }, data.next_cursor);
    const page = await (await worker.fetch(new Request(pageUrl), env)).json();
    assert.ok(page.records.length > 0);
    assert.ok(page.records.every(row => row.authority === "警察局林局長大華"),
      JSON.stringify(page.records.map(row => row.authority)));
  } finally { console.error = originalError; sqlite.close(); }
});

test("answerer argument validation and label parsing", async () => {
  const { sqlite, env } = await setup();
  try {
    for (const query of ["q=詐騙&answerer=警察局林局長大華",
      "scope=council&answerer=警察局",
      "scope=council&" + Array.from({ length: 11 }, (_, i) => `answerer=王${i}局長`).join("&")]) {
      const response = await worker.fetch(new Request(`https://gateway.example/national/search?${query}`), env);
      assert.equal(response.status, 400, query);
    }
    assert.throws(() => buildSearchUrl("https://gateway.example", { answerers: ["警察局林局長大華"] }), { code: "INVALID_ARGUMENTS" });
    assert.throws(() => buildSearchUrl("https://gateway.example", { scope: "council", answerers: [] }), { code: "INVALID_ARGUMENTS" });
    assert.equal(new URL(buildSearchUrl("https://gateway.example", { scope: "council", answerers: ["警察局林局長大華", "廖警察局長"] })).searchParams.getAll("answerer").join(","), "警察局林局長大華,廖警察局長");

    assert.deepEqual(parseChiefLabel("警察局吳局長敬田"), { surname: "吳", given: "敬田" });
    assert.deepEqual(parseChiefLabel("警察局局長吳敬田"), { surname: "吳", given: "敬田" });
    assert.deepEqual(parseChiefLabel("廖警察局長"), { surname: "廖", given: "" });
    assert.equal(parseChiefLabel("警察局長"), null);
    assert.equal(parseChiefLabel("警察局局長"), null);
    assert.equal(parseChiefLabel("臺北市政府警察局"), null);
    assert.equal(parseChiefLabel("警察局第一分局李分局長大明"), null);
    assert.equal(parseChiefLabel("警察局李副局長大明"), null);
    assert.equal(parseChiefLabel(null), null);

    for (const question of ["警察局長", "前任局長", "歷任局長", "警方局長", "議員曾要求局長說明", "消防局林大華局長"]) {
      assert.deepEqual(chiefsFromQuestion(question, LABELS, { city: "臺中市" }), [], question);
    }
  } finally { sqlite.close(); }
});
