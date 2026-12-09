import test from "node:test";
import assert from "node:assert/strict";
import proxy, { routeRequest, SITE_ORIGIN, NEWS_ORIGIN } from "../../../workers/police-knowledge/_worker.js";

const route = (path) => routeRequest(new URL(`https://x.pages.dev${path}`));

test("root redirects and preserves search", async () => {
  assert.deepEqual(route("/"), { redirect: "/taichung-police-intel/" });
  assert.deepEqual(route("/?q=%E8%A9%90"), { redirect: "/taichung-police-intel/?q=%E8%A9%90" });
  const response = await proxy.fetch(new Request("https://x.pages.dev/"));
  assert.equal(response.status, 302);
  assert.equal(response.headers.get("location"), "/taichung-police-intel/");
});

test("site base redirects", () => {
  assert.deepEqual(route("/taichung-police-intel"), { redirect: "/taichung-police-intel/" });
  assert.deepEqual(route("/taichung-police-intel?q=1"), { redirect: "/taichung-police-intel/?q=1" });
});

test("site paths retain base and search", () => {
  const path = "/taichung-police-intel/national/?q=%E8%A9%90%E9%A8%99";
  assert.deepEqual(route(path), { upstream: SITE_ORIGIN + path });
});

test("news roots map to upstream root", () => {
  for (const path of ["/news", "/news/"]) {
    assert.deepEqual(route(path), { upstream: NEWS_ORIGIN + "/" });
    assert.deepEqual(route(path + "?q=1"), { upstream: NEWS_ORIGIN + "/?q=1" });
  }
});

test("other paths go to news", () => {
  for (const path of ["/assets/app.js", "/data/govintel-discovery.json", "/api/ask"]) {
    assert.deepEqual(route(path), { upstream: NEWS_ORIGIN + path });
  }
});

test("similar prefixes go to news unchanged", () => {
  for (const path of ["/taichung-police-intelx/a", "/newsroom"]) {
    assert.deepEqual(route(path), { upstream: NEWS_ORIGIN + path });
  }
});

test("forwards POST without following redirects", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ input, init });
    return new Response("ok", { status: 200 });
  };
  try {
    const response = await proxy.fetch(new Request("https://x.pages.dev/api/ask", {
      method: "POST", headers: { "content-type": "application/json" }, body: '{"q":1}',
    }));
    assert.equal(response.status, 200);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].input.url, NEWS_ORIGIN + "/api/ask");
    assert.equal(calls[0].input.method, "POST");
    assert.equal(calls[0].input.headers.get("content-type"), "application/json");
    assert.equal(await calls[0].input.text(), '{"q":1}');
    assert.equal(calls[0].init.redirect, "manual");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("forwards site GET", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init) => {
    calls.push({ input, init });
    return new Response("ok", { status: 200 });
  };
  try {
    await proxy.fetch(new Request("https://x.pages.dev/taichung-police-intel/national/"));
    assert.equal(calls.length, 1);
    assert.equal(calls[0].input.url, SITE_ORIGIN + "/taichung-police-intel/national/");
    assert.equal(calls[0].input.method, "GET");
    assert.equal(calls[0].init.redirect, "manual");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
