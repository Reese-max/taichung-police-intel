import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "../../../workers/query-gateway/src/index.js";

test("national ask validates, reserves budget, parses and searches official records", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, ?, ?, 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "臺中市", "1", "交通改善", "2026-01-01", "https://example.org/1");
  insert.run(2, "臺中市", "2", "交通改善", "2026-02-01", "https://example.org/2");
  const db = { prepare(sql) { const statement = sqlite.prepare(sql); const wrap = values => ({
    run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
    all: async () => ({ success: true, results: statement.all(...values) }),
  }); return { ...wrap([]), bind: (...values) => wrap(values) }; } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "3", NATIONAL_ASK_IP_DAILY_CALLS: "2" };
  const originalFetch = globalThis.fetch;
  let calls = 0, content = '前言 <think>reasoning</think> ```json\n{"q":"交通","jurisdiction":"臺中市","from":"2026-01-01"}\n``` 後記';
  globalThis.fetch = async (url, options) => {
    if (options.redirect === "error") throw new TypeError("Invalid redirect value");
    assert.equal(options.redirect, "manual");
    calls++;
    assert.equal(url, "https://api.minimax.io/v1/chat/completions");
    const body = JSON.parse(options.body);
    assert.equal(body.model, "MiniMax-M2.7");
    assert.equal(body.temperature, 0);
    assert.ok(body.max_tokens >= 1024);
    assert.equal(body.messages[1].content, "交通");
    assert.equal(body.messages.length, 2);
    return Response.json({ choices: [{ message: { content } }] });
  };
  const request = (question, ip = "192.0.2.1", method = "POST") => worker.fetch(new Request("https://gateway.example/national/ask", {
    method, headers: { "CF-Connecting-IP": ip, "Content-Type": "application/json" }, ...(method === "POST" ? { body: JSON.stringify({ question }) } : {}),
  }), env);
  try {
    assert.equal((await request("A123456789")).status, 400);
    assert.equal((await request(" ")).status, 400);
    assert.equal((await request("交通", "ip", "GET")).status, 404);
    assert.equal(calls, 0);
    const result = await (await request("交通")).json();
    assert.deepEqual(result.parser, { kind: "llm", model: "MiniMax-M2.7" });
    assert.deepEqual(result.records.map(row => row.id), [2, 1]);
    assert.equal(result.records[0].official_url, "https://example.org/2");
    assert.equal(result.filters.jurisdiction, "臺中市");
    content = '{"q":"交通","from":"2026-02-30"}';
    assert.equal((await (await request("交通")).json()).parser.fallback_reason, "MODEL_OUTPUT_INVALID");
    assert.equal((await (await request("交通")).json()).parser.fallback_reason, "DAILY_BUDGET_EXCEEDED");
    content = '{"q":"交通","jurisdiction":"其他"}';
    const other = await (await request("交通", "192.0.2.2")).json();
    assert.deepEqual(other.filters, { q: "交通" });
    assert.equal((await (await request("交通", "192.0.2.3")).json()).parser.fallback_reason, "DAILY_BUDGET_EXCEEDED");
    assert.equal(calls, 3);
    const rows = sqlite.prepare("SELECT * FROM national_ask_budget").all();
    assert.equal(rows.reduce((sum, row) => sum + row.calls, 0), 3);
    assert.ok(rows.every(row => /^[a-f0-9]{64}$/.test(row.client_hash)));
    env.NATIONAL_ASK_IP_ALLOWLIST = " 198.51.100.7 , 192.0.2.3 ";
    assert.equal((await (await request("交通", "192.0.2.3")).json()).parser.kind, "llm"); // allowlisted: past both caps
    assert.equal(sqlite.prepare("SELECT SUM(calls) AS n FROM national_ask_budget").get().n, 3); // and not counted
    assert.equal((await (await request("交通", "192.0.2.5")).json()).parser.fallback_reason, "DAILY_BUDGET_EXCEEDED");
    delete env.NATIONAL_ASK_IP_ALLOWLIST;
    delete env.MINIMAX_API_KEY;
    assert.equal((await (await request("交通", "192.0.2.4")).json()).parser.fallback_reason, "KEY_MISSING");
  } finally { globalThis.fetch = originalFetch; sqlite.close(); }
});

test("national ask cleans model keywords and retries empty model searches with rules", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (1,'s','bill','臺中市','1','監視器設置','2026-01-01','https://example.org/1','t','h','METADATA_ONLY'), (2,'s','bill','立法院','2','詐騙防制','2026-02-01','https://example.org/2','t','h','METADATA_ONLY')");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  let filters;
  const originalFetch = globalThis.fetch, originalError = console.error, logs = [];
  console.error = (...args) => logs.push(args.join(" "));
  globalThis.fetch = async (_url, options) => {
    assert.match(JSON.parse(options.body).messages[0].content, /核心關鍵字/);
    return Response.json({ choices: [{ message: { content: JSON.stringify(filters) } }] });
  };
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  try {
    filters = { q: "臺中市議會 監視器 議案", jurisdiction: "臺中市", from: "2026-01-01", to: "2026-12-31" };
    let result = await request("臺中市監視器");
    assert.deepEqual(result.filters, { q: "監視器", jurisdiction: "臺中市", from: "2026-01-01", to: "2026-12-31" });
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id), [1]);
    filters = { q: "立法院 與詐騙有關的提案", jurisdiction: "立法院" };
    result = await request("立法院與詐騙有關的提案");
    assert.deepEqual(result.filters, { q: "詐騙", jurisdiction: "立法院" });
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.records.map(row => row.id), [2]);
    filters = { q: "監視器", jurisdiction: "臺北市", from: "2026-01-01" };
    result = await request("臺中市議會監視器議案");
    assert.deepEqual(result.parser, { kind: "rules", fallback_reason: "MODEL_NO_RESULTS",
      llm_filters: { q: "監視器", jurisdiction: "臺北市", from: "2026-01-01" },
      llm_retry: { drop_date_range: true, split_keyword: false } });
    assert.deepEqual(result.filters, { jurisdiction: "臺中市", q: "監視器" });
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(logs.at(-1).includes("MODEL_NO_RESULTS"));
    filters = { q: "不存在的監視器路燈" };
    result = await request("不存在的資料");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "監視器" });
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(result.notice.includes("單一詞「監視器」"));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});


test("national ask removes question filler in rules and model keywords", async () => {
  const sqlite = new DatabaseSync(":memory:");
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const today = ["year", "month", "day"].map(name => parts.find(part => part.type === name).value).join("-");
  const back = days => new Date(Date.parse(today + "T00:00:00Z") - days * 86400000).toISOString().slice(0, 10);
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  const insert = sqlite.prepare("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (?, 's', 'bill', ?, ?, ?, '2026-01-01', 'https://example.org', 't', 'h', 'METADATA_ONLY')");
  insert.run(1, "立法院", "1", "詐騙");
  insert.run(2, "高雄市", "2", "酒駕");
  insert.run(3, "臺北市", "3", "警察局");
  insert.run(4, "臺北市", "4", "和平");
  insert.run(5, "臺北市", "5", "或者");
  insert.run(6, "臺北市", "6", "對話");
  insert.run(7, "臺北市", "7", "為什麼");
  sqlite.exec("UPDATE records SET kind = 'council_qa' WHERE id = 2");
  sqlite.prepare("UPDATE records SET event_date = ?").run(today);
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const cases = [
    ["最近一個月立法院跟詐騙有關的提案", "一個月跟詐騙", "立法院", "詐騙", 1],
    ["高雄市議會最近對酒駕的質詢", "對酒駕", "高雄市", "酒駕", 2],
    ["台北市有沒有警察局的採購案", "有沒有警察局採購案", "臺北市", "警察局", 3],
    ["今年臺北市哪些警察局採購", "今年哪些警察局採購", "臺北市", "警察局", 3],
    ["過去一個月臺北市警察局的採購案嗎？", "過去一個月警察局採購案嗎？", "臺北市", "警察局", 3],
    ["今年度臺北市警察局標案", "今年度警察局標案", "臺北市", "警察局", 3],
  ];
  let modelFilters;
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify(modelFilters) } }] });
  console.error = () => {};
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json", "CF-Connecting-IP": "192.0.2.126" }, body: JSON.stringify({ question }),
  }), env)).json();
  try {
    for (const filler of ["最近", "近期", "一個月", "這個月", "本月", "上個月", "一週", "一周", "今年", "去年", "本年度", "跟", "對", "和", "與", "及", "或", "有沒有", "有哪些", "哪些", "是否", "什麼"]) {
      assert.deepEqual((await request(`臺北市${filler}警察局嗎`)).filters, { jurisdiction: "臺北市", q: "警察局" });
    }
    for (const type of ["採購案", "採購", "標案", "質詢", "提案", "議案", "草案"]) {
      assert.deepEqual((await request(`臺北市警察局${type}？`)).filters, { jurisdiction: "臺北市", q: "警察局" });
    }
    assert.deepEqual((await request("臺北市採購法")).filters, { jurisdiction: "臺北市", q: "採購法" });
    for (const [index, [question, modelQ, jurisdiction, q, id]] of cases.entries()) {
      env.NATIONAL_ASK_ENABLED = "false";
      let result = await request(question);
      assert.deepEqual(result.filters, { jurisdiction, q });
      assert.deepEqual(result.records.map(row => row.id), [id]);
      env.NATIONAL_ASK_ENABLED = "true";
      modelFilters = { q: modelQ, jurisdiction };
      result = await request(question);
      assert.equal(result.parser.kind, "llm");
      const from = [back(30), back(365), undefined, today.slice(0, 4) + "-01-01", back(30), today.slice(0, 4) + "-01-01"][index];
      assert.deepEqual(result.filters, { q, jurisdiction, ...(from ? { from, to: today } : {}) });
      assert.deepEqual(result.records.map(row => row.id), [id]);
      modelFilters = { q: modelQ, jurisdiction, from: "9999-01-01" };
      result = await request(question);
      assert.equal(result.parser.kind, "llm");
      assert.deepEqual(result.filters, { q, jurisdiction });
      assert.ok(result.notice.includes("日期"));
      assert.deepEqual(result.records.map(row => row.id), [id]);
    }
    for (const [q, id] of [["和平", 4], ["或者", 5], ["對話", 6], ["為什麼", 7]]) {
      env.NATIONAL_ASK_ENABLED = "false";
      let result = await request(`臺北市${q}`);
      assert.deepEqual(result.filters, { jurisdiction: "臺北市", q });
      assert.deepEqual(result.records.map(row => row.id), [id]);
      env.NATIONAL_ASK_ENABLED = "true";
      modelFilters = { q, jurisdiction: "臺北市" };
      result = await request(`臺北市${q}`);
      assert.equal(result.parser.kind, "llm");
      assert.deepEqual(result.filters, { q, jurisdiction: "臺北市" });
      assert.deepEqual(result.records.map(row => row.id), [id]);
    }
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});

test("national ask rules and model failures retain precise, private fallback reasons", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (1,'s','bill','臺中市','1','監視器設置','2026-01-01','https://example.org/1','t','h','METADATA_ONLY')");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "false", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "100", NATIONAL_ASK_IP_DAILY_CALLS: "100" };
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  const originalFetch = globalThis.fetch, originalError = console.error, originalTimeout = globalThis.setTimeout;
  const logs = [];
  console.error = (...args) => logs.push(args.join(" "));
  try {
    for (const [question, expected] of [
      ["臺中市議會關於監視器的議案", { jurisdiction: "臺中市", q: "監視器" }],
      ["台中最近有關監視器的提案", { jurisdiction: "臺中市", q: "監視器" }],
      ["請問台北市議會的議案", { jurisdiction: "臺北市" }],
      ["高雄質詢交通", { jurisdiction: "高雄市", q: "交通" }],
      ["台南提案交通", { jurisdiction: "臺南市", q: "交通" }],
      ["基隆議案交通", { jurisdiction: "基隆市", q: "交通" }],
      ["立法院相關交通議案", { jurisdiction: "立法院", q: "交通" }],
      ["全國交通", { jurisdiction: "全國", q: "交通" }],
      // Document-type words are dropped as whole words anywhere, not only at the start or the end.
      ["臺北市警察局質詢交通", { jurisdiction: "臺北市", q: "警察局交通" }],
    ]) assert.deepEqual((await request(question)).filters, expected);
    assert.deepEqual((await request("臺中市議會關於監視器的議案")).records.map(row => row.id), [1]);
    sqlite.exec("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (2,'s','bill','臺中市','2','交通{改善}','2026-01-01','https://example.org/2','t','h','METADATA_ONLY')");
    env.NATIONAL_ASK_ENABLED = "true";
    for (const content of [
      'Format: {JSON}. Result: {"q":"交通"}',
      'Unclosed { prose. Result: {"q":"交通"}',
      '<think>{"q":"ignored"}</think> ```json\n{"q":"交通{改善}"}\n```',
    ]) {
      globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
      const result = await request("交通");
      assert.equal(result.parser.kind, "llm");
      assert.equal(result.filters.q, content.includes("改善") ? "交通{改善}" : "交通");
    }
    for (const value of [null, ""]) {
      const content = JSON.stringify({ q: "交通", jurisdiction: value, from: value, to: value, extra: "ignored" });
      globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
      const result = await request("交通");
      assert.equal(result.parser.kind, "llm");
      assert.deepEqual(result.filters, { q: "交通" });
    }
    for (const content of ['{"q":""}', '{"q":"交通","from":"2026-02-30"}',
      '{"q":"交通","from":"2026-02-01","to":"2026-01-01"}', '{"q":"交通","to":false}']) {
      globalThis.fetch = async () => Response.json({ choices: [{ message: { content } }] });
      assert.equal((await request("交通")).parser.fallback_reason, "MODEL_OUTPUT_INVALID");
    }
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: `<think>private reasoning</think> invalid secret 交通 ${"x".repeat(300)}` } }] });
    const previousLogs = logs.length;
    assert.equal((await request("交通")).parser.fallback_reason, "MODEL_OUTPUT_INVALID");
    assert.equal(logs.length, previousLogs + 1);
    const diagnostic = logs.at(-1);
    assert.ok(diagnostic.includes("invalid [redacted] [redacted]"));
    assert.ok(!diagnostic.includes("private reasoning") && !diagnostic.includes("<think>"));
    assert.ok(diagnostic.split(" reply: ")[1].length <= 200);
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: "{".repeat(30000) } }] });
    assert.equal((await request("test")).parser.fallback_reason, "MODEL_OUTPUT_INVALID");
    // A 200 body that is not JSON, is over the size bound, or is JSON without a string reply (a provider error
    // envelope) is invalid output and still logs its start.
    for (const body of ["provider says: not json", `{"choices":"${"y".repeat(40000)}"}`, '{"base_resp":{"status_code":1008,"status_msg":"insufficient balance"}}']) {
      globalThis.fetch = async () => new Response(body, { status: 200 });
      const before = logs.length;
      assert.equal((await request("交通")).parser.fallback_reason, "MODEL_OUTPUT_INVALID");
      assert.equal(logs.length, before + 1);
      assert.ok(logs.at(-1).includes(" reply: ") && logs.at(-1).split(" reply: ")[1].length > 0 && logs.at(-1).split(" reply: ")[1].length <= 200, logs.at(-1));
      assert.ok(logs.at(-1).includes(body.slice(0, 12)));
    }
    globalThis.fetch = async (_url, options) => {
      if (options.redirect === "error") throw new TypeError("Invalid redirect value");
      assert.equal(options.redirect, "manual");
      return new Response(null, { status: 302, headers: { Location: "https://attacker.invalid/" } });
    };
    assert.equal((await request("test")).parser.fallback_reason, "MODEL_HTTP_302");
    globalThis.fetch = async () => { throw new TypeError("network failed: secret test"); };
    assert.equal((await request("test")).parser.fallback_reason, "MODEL_FETCH_ERROR");
    assert.ok(logs.at(-1).includes("TypeError: network failed: [redacted] [redacted]"));
    globalThis.fetch = async () => new Response("unavailable", { status: 429 });
    assert.equal((await request("交通")).parser.fallback_reason, "MODEL_HTTP_429");
    globalThis.fetch = async () => Response.json({ choices: [{ message: { content: '前言 {"q":"交通","extra":1} {"q":"交通"}' } }] });
    assert.deepEqual((await request("交通")).filters, { q: "交通" });
    globalThis.fetch = () => new Promise(() => {});
    globalThis.setTimeout = (fn, ms, ...args) => originalTimeout(fn, ms === 10000 ? 0 : ms, ...args);
    assert.equal((await request("交通")).parser.fallback_reason, "MODEL_TIMEOUT");
    globalThis.setTimeout = originalTimeout;
    env.NATIONAL_DB = { prepare(sql) { if (sql.includes("national_ask_budget")) throw new Error("secret 交通"); return db.prepare(sql); } };
    assert.equal((await request("交通")).parser.fallback_reason, "BUDGET_STORE_ERROR");
    for (const reason of ["DISABLED", "MODEL_HTTP_429", "MODEL_OUTPUT_INVALID", "MODEL_TIMEOUT", "BUDGET_STORE_ERROR"]) {
      assert.ok(logs.some(line => line.includes(reason)));
    }
    assert.ok(logs.every(line => !line.includes("secret") && !line.includes("交通")));
  } finally {
    globalThis.fetch = originalFetch; console.error = originalError; globalThis.setTimeout = originalTimeout; sqlite.close();
  }
});

test("national ask retries without dates when model filters with dates find no records", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (1,'s','bill','臺中市','1','監視器設置','2026-01-01','https://example.org/1','t','h','METADATA_ONLY')");
  sqlite.exec("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (2,'s','bill','立法院','2','詐騙防制',NULL,'https://example.org/2','t','h','METADATA_ONLY')");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  let modelFilters;
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async (_url, options) => {
    assert.match(JSON.parse(options.body).messages[0].content, /核心關鍵字/);
    return Response.json({ choices: [{ message: { content: JSON.stringify(modelFilters) } }] });
  };
  console.error = () => {};
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  try {
    modelFilters = { q: "監視器", jurisdiction: "臺中市", from: "2026-01-01", to: "2026-12-31" };
    let result = await request("臺中市監視器");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "監視器", jurisdiction: "臺中市", from: "2026-01-01", to: "2026-12-31" });
    assert.deepEqual(result.records.map(row => row.id), [1]);
    assert.ok(!result.notice.includes("日期"));

    modelFilters = { q: "詐騙", jurisdiction: "立法院", from: "2030-01-01" };
    result = await request("立法院詐騙");
    assert.equal(result.parser.kind, "llm");
    assert.deepEqual(result.filters, { q: "詐騙", jurisdiction: "立法院" });
    assert.ok(result.notice.includes("日期"));
    assert.deepEqual(result.records.map(row => row.id), [2]);

    modelFilters = { q: "不存在", jurisdiction: "立法院", from: "2030-01-01" };
    result = await request("立法院不存在");
    assert.deepEqual(result.parser, { kind: "rules", fallback_reason: "MODEL_NO_RESULTS",
      llm_filters: { q: "不存在", jurisdiction: "立法院", from: "2030-01-01" },
      llm_retry: { drop_date_range: true, split_keyword: false } });
    assert.deepEqual(result.filters, { q: "不存在", jurisdiction: "立法院" });
    assert.deepEqual(result.records, []);
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});

test("national ask reports the model filters when falling back after no results", async () => {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(await readFile(new URL("../../../national/schema.sql", import.meta.url), "utf8"));
  sqlite.exec("INSERT INTO sources VALUES ('s','p','a',NULL,'r','METADATA_ONLY','l','r','h','t')");
  sqlite.exec("INSERT INTO records (id,source_id,kind,jurisdiction,external_id,title,event_date,official_url,fetched_at,content_sha256,rights_class) VALUES (1,'s','bill','臺中市','1','監視器設置','2026-01-01','https://example.org/1','t','h','METADATA_ONLY')");
  const db = { prepare(sql) {
    const statement = sqlite.prepare(sql);
    const wrap = values => ({ run: async () => statement.run(...values), first: async () => statement.get(...values) ?? null,
      all: async () => ({ success: true, results: statement.all(...values) }) });
    return { ...wrap([]), bind: (...values) => wrap(values) };
  } };
  const env = { NATIONAL_DB: db, NATIONAL_ASK_ENABLED: "true", MINIMAX_API_KEY: "secret", NATIONAL_ASK_DAILY_CALLS: "10", NATIONAL_ASK_IP_DAILY_CALLS: "10" };
  let modelFilters;
  const originalFetch = globalThis.fetch, originalError = console.error;
  globalThis.fetch = async () => Response.json({ choices: [{ message: { content: JSON.stringify(modelFilters) } }] });
  console.error = () => {};
  const request = async question => (await worker.fetch(new Request("https://gateway.example/national/ask", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question }),
  }), env)).json();
  try {
    modelFilters = { q: "測試資料" };
    const result = await request("測試資料");
    assert.equal(result.parser.kind, "rules");
    assert.equal(result.parser.fallback_reason, "MODEL_NO_RESULTS");
    assert.deepEqual(result.parser.llm_filters, modelFilters);
    modelFilters = { q: "監視器" };
    const ok = await request("臺中市監視器");
    assert.equal(ok.parser.kind, "llm");
    assert.ok(!("llm_filters" in ok.parser));
  } finally { globalThis.fetch = originalFetch; console.error = originalError; sqlite.close(); }
});
