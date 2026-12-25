import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";
import { LAST_INTERPRETATION_NUMBER, interpretationBeyondLastSentence } from "../../../workers/query-gateway/src/national-empty-hint.js";

async function setup() {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,case_number,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', ?, ?, ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  for (const [id, kind, jurisdiction, title, caseNumber, date] of [
    [1, "constitutional_interpretation", "全國", "警察臨檢案", "釋字第535號", "2001-12-14"],
    [2, "constitutional_interpretation", "全國", "集會遊行法許可制案", "釋字第445號", "1998-01-23"],
    [3, "bill", "臺中市", "請市府說明釋字第535號後的臨檢作法", null, "2026-12-01"],
  ]) insert.run(id, kind, jurisdiction, String(id), title, caseNumber, date, `https://example.org/${id}`);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  return { sqlite, db };
}

async function ask(env, question) {
  return (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
}

const BEYOND_900 = { text: "大法官解釋只到釋字第813號（2021-12-24 公布），沒有釋字第900號；111 年起改由憲法法庭以「憲判字」作出判決，可改問「憲法法庭最近有哪些判決？」。", record_ids: [] };

test("interpretationBeyondLastSentence reports numbers beyond 釋字第813號", () => {
  assert.equal(LAST_INTERPRETATION_NUMBER, 813);
  assert.deepEqual(interpretationBeyondLastSentence("釋字第900號在說什麼？"), BEYOND_900);
  for (const question of ["釋字第８１４號", "釋字 第 0814 號"]) {
    const sentence = interpretationBeyondLastSentence(question);
    assert.ok(sentence !== null && sentence.text.includes("沒有釋字第814號"), question);
  }
});

test("interpretationBeyondLastSentence returns null for existing or unnumbered questions", () => {
  for (const question of ["釋字第813號", "釋字第535號", "釋字第0號", "大法官解釋有哪些？", "", undefined, 123]) {
    assert.equal(interpretationBeyondLastSentence(question), null, String(question));
  }
});

test("/national/ask explains 釋字 numbers beyond the last interpretation", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "釋字第900號在說什麼？");
    assert.equal(result.records.length, 0);
    assert.deepEqual(result.answer.sentences[0], BEYOND_900);
  } finally { sqlite.close(); }
});

test("/national/ask keeps normal answers for 釋字 numbers that exist", async () => {
  const { sqlite, db } = await setup();
  const env = { NATIONAL_DB: db };
  try {
    const result = await ask(env, "釋字第535號在說什麼？");
    assert.deepEqual(result.records.map(row => row.id).sort(), [1]);
    assert.ok(!result.answer.sentences.some(sentence => typeof sentence?.text === "string" && sentence.text.includes("大法官解釋只到釋字第813號")));
  } finally { sqlite.close(); }
});
