import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const script = path.join(root, "scripts", "live-canary.mjs");
const pagePaths = new Set(["/", "/national/", "/national/ask/", "/tracking/", "/about/", "/sources/"]);

function send(response, status, type, body) {
  response.writeHead(status, { "content-type": type, connection: "close" });
  response.end(body);
}

function createHandler(onSearch20) {
  const search20Requests = [];
  const handler = (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (pagePaths.has(url.pathname)) {
      send(response, 200, "text/html; charset=utf-8", "<!doctype html><html><title>議政雷達</title><body>議政雷達</body></html>");
      return;
    }
    if (url.pathname === "/health") {
      send(response, 200, "application/json", JSON.stringify({ ok: true }));
      return;
    }
    if (url.pathname === "/national/feed.xml") {
      send(response, 200, "application/rss+xml", "<rss version=\"2.0\"></rss>");
      return;
    }
    if (url.pathname === "/national/search") {
      const limit = url.searchParams.get("limit");
      if (limit === "5") {
        send(response, 200, "application/json", JSON.stringify({ records: [{ id: 1 }] }));
        return;
      }
      if (limit === "20") {
        search20Requests.push({ q: url.searchParams.get("q") });
        onSearch20(request, response, url);
        return;
      }
      send(response, 200, "application/json", JSON.stringify({ records: [] }));
      return;
    }
    send(response, 404, "text/plain", "not found");
  };
  return { handler, search20Requests };
}

function listen(handler) {
  const server = createServer(handler);
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server));
  });
}

function close(server) {
  server.closeAllConnections?.();
  return new Promise(resolve => server.close(resolve));
}

function serverUrl(server) {
  return `http://127.0.0.1:${server.address().port}`;
}

function tempDir(testContext) {
  const directory = mkdtempSync(path.join(os.tmpdir(), "live-canary-latency-"));
  testContext.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function runCanary(arguments_) {
  const env = { ...process.env };
  delete env.QUERY_GATEWAY_URL;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script, ...arguments_], {
      cwd: root,
      env,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("live-canary timed out"));
    }, 20000);
    child.stdout.on("data", chunk => { stdout += chunk; });
    child.stderr.on("data", chunk => { stderr += chunk; });
    child.on("error", error => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("close", status => {
      clearTimeout(timer);
      resolve({ status, stdout, stderr });
    });
  });
}

function readReport(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

test("healthy latency is measured", async t => {
  const { handler, search20Requests } = createHandler((request, response) => {
    setTimeout(() => {
      send(response, 200, "application/json", JSON.stringify({ records: [] }));
    }, 120);
  });
  const server = await listen(handler);
  t.after(() => close(server));
  const directory = tempDir(t);
  const reportFile = path.join(directory, "canary.json");
  const base = serverUrl(server);
  const result = await runCanary(["--base-url", base, "--gateway-url", base, "--http-only", "--report", reportFile]);

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const report = readReport(reportFile);
  assert.equal(report.ok, true);
  assert.equal(report.checks.length, 9);
  assert.equal(search20Requests.length, 5);
  assert.ok(search20Requests.every(entry => entry.q === "警察"));

  const latency = report.search_latency;
  assert.equal(latency.query, "警察");
  assert.equal(latency.samples_ms.length, 5);
  assert.ok(latency.samples_ms.every(value => Number.isInteger(value) && value >= 100));
  assert.ok(Number.isInteger(latency.median_ms));
  assert.ok(latency.median_ms >= 100 && latency.median_ms < 1000);
  assert.equal(latency.target_ms, 1000);
  assert.equal(latency.within_target, true);
  assert.equal(latency.failures, 0);
  assert.deepEqual(Object.keys(report), ["ok", "checked_at", "base_url", "gateway_url", "search_latency", "checks"]);
  assert.equal(result.stdout.split("\n").filter(line => line.trim().length > 0).length, 9);
});

test("slow search is reported but does not fail the canary", async t => {
  const { handler } = createHandler((request, response) => {
    setTimeout(() => {
      send(response, 200, "application/json", JSON.stringify({ records: [] }));
    }, 1050);
  });
  const server = await listen(handler);
  t.after(() => close(server));
  const directory = tempDir(t);
  const reportFile = path.join(directory, "canary.json");
  const base = serverUrl(server);
  const result = await runCanary(["--base-url", base, "--gateway-url", base, "--http-only", "--report", reportFile]);

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const report = readReport(reportFile);
  assert.equal(report.ok, true);
  assert.ok(report.search_latency.median_ms >= 1000);
  assert.equal(report.search_latency.within_target, false);
  assert.equal(report.search_latency.samples_ms.length, 5);
});

test("failing samples are counted, not retried", async t => {
  const { handler, search20Requests } = createHandler((request, response) => {
    send(response, 500, "application/json", JSON.stringify({ error: "broken" }));
  });
  const server = await listen(handler);
  t.after(() => close(server));
  const directory = tempDir(t);
  const reportFile = path.join(directory, "canary.json");
  const base = serverUrl(server);
  const result = await runCanary(["--base-url", base, "--gateway-url", base, "--http-only", "--report", reportFile]);

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const report = readReport(reportFile);
  assert.equal(report.ok, true);
  assert.equal(search20Requests.length, 5);
  assert.deepEqual(report.search_latency.samples_ms, []);
  assert.equal(report.search_latency.median_ms, null);
  assert.equal(report.search_latency.within_target, null);
  assert.equal(report.search_latency.failures, 5);
});
