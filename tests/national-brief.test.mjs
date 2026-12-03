import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import gateway from "../workers/query-gateway/src/index.js";
import { briefWeek, runWeeklyBrief } from "../workers/query-gateway/src/national-brief.js";

function fixture() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../national/schema.sql", import.meta.url), "utf8"));
  db.exec("INSERT INTO sources (source_id,provider,official_authority,runner,rights_class,license,robots_status,registry_sha256,updated_at) VALUES ('s','p','a','r','public','l','ok','hash','2026-01-01')");
  const binding = { prepare(sql) {
    const stmt = db.prepare(sql);
    const wrap = values => ({
      first: async () => stmt.get(...values) ?? null,
      all: async () => ({ success: true, results: stmt.all(...values) }),
      run: async () => { stmt.run(...values); return { success: true }; },
    });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  function add(id, jurisdiction = "臺中市", kind = "bill", police = true) {
    db.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?,?,?,?,?,?,?,?,?,?,?)")
      .run(id, "s", kind, jurisdiction, String(id), `警政標題${id}`, null, `https://example.org/${id}`, "2026-01-01", "hash", "public");
    if (police) db.prepare("INSERT INTO police_records VALUES (?)").run(id);
  }
  return { db, env: { NATIONAL_DB: binding, NATIONAL_BRIEF_ENABLED: "true", MINIMAX_API_KEY: "secret" }, add };
}
const now = new Date("2026-11-29T22:00:00Z");
const response = content => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status: 200 });

test("Taipei week crosses the UTC boundary and year", () => {
  assert.equal(briefWeek(new Date("2026-11-29T15:59:59Z")), "2026-11-23");
  assert.equal(briefWeek(now), "2026-11-30");
  assert.equal(briefWeek(new Date("2027-01-01T00:00:00Z")), "2026-12-28");
});

test("claim once, filter candidates, validate citations and expose public records", async () => {
  const { db, env, add } = fixture();
  add(1); add(2, "立法院", "ly_interp"); add(3, "臺中市", "procurement"); add(4, "臺中市", "bill", false);
  let calls = 0, posted;
  const fetchImpl = async (url, options) => {
    calls++; posted = JSON.parse(options.body);
    assert.equal(options.headers.Authorization, "Bearer secret");
    return response('<think>ignore</think>```json\n{"items":[{"heading":"議題","summary":"摘要","record_ids":[2,999,2]},{"heading":"其他","summary":"摘要","record_ids":[2,1]}]}\n```');
  };
  await Promise.all([runWeeklyBrief(env, { now, fetchImpl }), runWeeklyBrief(env, { now, fetchImpl })]);
  assert.equal(calls, 1);
  assert.equal(posted.model, "MiniMax-M2.7");
  assert.equal(posted.temperature, 0);
  assert.match(posted.messages[1].content, /^2｜立法院｜警政標題2\n1｜臺中市｜警政標題1$/);
  const stored = db.prepare("SELECT * FROM national_briefs").get();
  assert.equal(stored.max_record_id, 2);
  assert.deepEqual(JSON.parse(stored.items_json).map(x => x.record_ids), [[2], [1]]);
  // A current row prevents lazy work; change only the fixture's week for the real clock.
  db.prepare("UPDATE national_briefs SET week = ?").run(briefWeek(new Date()));
  const pending = [];
  const res = await gateway.fetch(new Request("https://example.org/national/brief"), env, { waitUntil: p => pending.push(p) });
  const { brief } = await res.json();
  assert.equal(res.status, 200);
  assert.equal(brief.ai, true);
  assert.equal(brief.model, "MiniMax-M2.7");
  assert.deepEqual(Object.keys(brief.items[0].records[0]).sort(), ["id", "title", "jurisdiction", "kind", "event_date", "official_url"].sort());
  assert.deepEqual(brief.items.map(x => x.records.map(r => r.id)), [[2], [1]]);
  assert.equal(pending.length, 0);
});

test("fallback, watermark, empty week and lazy GET", async () => {
  const { db, env, add } = fixture();
  for (let i = 1; i <= 7; i++) add(i, i <= 5 ? "臺中市" : "立法院");
  await runWeeklyBrief(env, { now, fetchImpl: async () => response('{"items":[{"heading":"x","summary":"y","record_ids":[999]}]}') });
  let row = db.prepare("SELECT * FROM national_briefs").get();
  assert.equal(row.ai, 0);
  assert.equal(row.model, null);
  assert.deepEqual(JSON.parse(row.items_json).map(x => x.record_ids.length), [5, 2]);
  let calls = 0;
  await runWeeklyBrief(env, { now: new Date("2026-12-07T00:00:00Z"), fetchImpl: async () => { calls++; } });
  row = db.prepare("SELECT * FROM national_briefs ORDER BY week DESC").get();
  assert.equal(calls, 0);
  assert.equal(row.max_record_id, 7);
  assert.match(row.notice, /沒有/);
  assert.deepEqual(JSON.parse(row.items_json), []);
  const other = fixture(), pending = [];
  const res = await gateway.fetch(new Request("https://example.org/national/brief"), other.env, { waitUntil: p => pending.push(p) });
  assert.deepEqual(await res.json(), { brief: null });
  assert.equal(pending.length, 1);
  await Promise.all(pending);
  assert.equal(other.db.prepare("SELECT status FROM national_briefs").get().status, "ready");
});

test("store failure, other methods, and scheduled entry point", async () => {
  const req = path => new Request(`https://example.org${path}`);
  const failed = await gateway.fetch(req("/national/brief"), {}, { waitUntil() {} });
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), { error: "NATIONAL_STORE_UNAVAILABLE" });
  const post = await gateway.fetch(new Request("https://example.org/national/brief", { method: "POST" }), {}, {});
  assert.equal(post.status, 404);
  const { db, env } = fixture(), pending = [];
  gateway.scheduled({}, env, { waitUntil: p => pending.push(p) });
  await Promise.all(pending);
  assert.equal(db.prepare("SELECT status FROM national_briefs").get().status, "ready");
});

test("limits candidates, advances watermark and falls back on HTTP errors", async () => {
  const { db, env, add } = fixture();
  for (let id = 1; id <= 65; id++) add(id);
  let input;
  await runWeeklyBrief(env, { now, fetchImpl: async (_url, options) => {
    input = JSON.parse(options.body).messages[1].content;
    return new Response(null, { status: 503 });
  } });
  assert.equal(input.split("\n").length, 60);
  assert.match(input, /^65｜/);
  assert.match(input, /\n6｜[^\n]+$/);
  assert.equal(db.prepare("SELECT max_record_id FROM national_briefs").get().max_record_id, 65);
  add(66, "立法院", "ly_bill");
  await runWeeklyBrief({ ...env, NATIONAL_BRIEF_ENABLED: "false" }, { now: new Date("2026-12-07T00:00:00Z"), fetchImpl: () => { throw new Error("unexpected call"); } });
  const next = db.prepare("SELECT * FROM national_briefs ORDER BY week DESC").get();
  assert.equal(next.max_record_id, 66);
  assert.deepEqual(JSON.parse(next.items_json)[0].record_ids, [66]);
});
