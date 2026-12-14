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
const checkNames = [
  "page:/",
  "page:/national/",
  "page:/national/ask/",
  "page:/tracking/",
  "page:/about/",
  "page:/sources/",
  "gateway:health",
  "gateway:search",
  "gateway:feed",
];

function send(response, status, type, body) {
  response.writeHead(status, { "content-type": type, connection: "close" });
  response.end(body);
}

function healthy(request, response) {
  const url = new URL(request.url, "http://127.0.0.1");
  if (pagePaths.has(url.pathname)) {
    send(response, 200, "text/html; charset=utf-8", "<!doctype html><html><title>議政雷達</title><body>議政雷達</body></html>");
    return;
  }
  if (url.pathname === "/health") {
    send(response, 200, "application/json", JSON.stringify({ ok: true }));
    return;
  }
  if (url.pathname === "/national/search") {
    const records = url.searchParams.get("q") === "警察" && url.searchParams.get("limit") === "5" ? [{ id: 1 }] : [];
    send(response, 200, "application/json", JSON.stringify({ records }));
    return;
  }
  if (url.pathname === "/national/feed.xml") {
    send(response, 200, "application/rss+xml", "<rss version=\"2.0\"><channel></channel></rss>");
    return;
  }
  send(response, 404, "text/plain", "not found");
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
  const directory = mkdtempSync(path.join(os.tmpdir(), "live-canary-"));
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

test("healthy site and gateway pass every HTTP check", async t => {
  const server = await listen(healthy);
  t.after(() => close(server));
  const directory = tempDir(t);
  const reportFile = path.join(directory, "canary.json");
  const base = serverUrl(server);
  const result = await runCanary(["--base-url", base, "--gateway-url", base, "--http-only", "--report", reportFile]);

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const report = readReport(reportFile);
  assert.equal(report.ok, true);
  assert.equal(report.base_url, base);
  assert.equal(report.gateway_url, base);
  assert.match(report.checked_at, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.deepEqual(report.checks.map(check => check.name), checkNames);
  assert.ok(report.checks.every(check => check.ok));
  assert.equal(result.stdout.trim().split("\n").length, checkNames.length);
  assert.match(result.stdout, /OK page:\/ HTTP 200/);
});

test("a broken page fails only that page check and is retried once", async t => {
  let nationalRequests = 0;
  const server = await listen((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/national/") {
      nationalRequests += 1;
      send(response, 500, "text/plain", "broken");
      return;
    }
    healthy(request, response);
  });
  t.after(() => close(server));
  const directory = tempDir(t);
  const reportFile = path.join(directory, "canary.json");
  const base = serverUrl(server);
  const result = await runCanary(["--base-url", base, "--gateway-url", base, "--http-only", "--report", reportFile]);

  assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
  const report = readReport(reportFile);
  assert.equal(report.ok, false);
  assert.deepEqual(report.checks.filter(check => !check.ok).map(check => check.name), ["page:/national/"]);
  assert.equal(report.checks.find(check => check.name === "page:/national/").detail, "HTTP 500");
  assert.equal(nationalRequests, 2);
});

test("an empty gateway search fails only the search check", async t => {
  const server = await listen((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/national/search") {
      send(response, 200, "application/json", JSON.stringify({ records: [] }));
      return;
    }
    healthy(request, response);
  });
  t.after(() => close(server));
  const directory = tempDir(t);
  const reportFile = path.join(directory, "canary.json");
  const base = serverUrl(server);
  const result = await runCanary(["--base-url", base, "--gateway-url", base, "--http-only", "--report", reportFile]);

  assert.equal(result.status, 1, `${result.stdout}\n${result.stderr}`);
  const report = readReport(reportFile);
  assert.equal(report.ok, false);
  assert.deepEqual(report.checks.filter(check => !check.ok).map(check => check.name), ["gateway:search"]);
  assert.match(result.stdout, /FAIL gateway:search HTTP 200 但 records 沒有資料/);
});

test("one 5xx blip is retried without raising an alarm", async t => {
  let trackingRequests = 0;
  const server = await listen((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/tracking/") {
      trackingRequests += 1;
      if (trackingRequests === 1) {
        send(response, 503, "text/plain", "blip");
        return;
      }
    }
    healthy(request, response);
  });
  t.after(() => close(server));
  const directory = tempDir(t);
  const reportFile = path.join(directory, "canary.json");
  const base = serverUrl(server);
  const result = await runCanary(["--base-url", base, "--gateway-url", base, "--http-only", "--report", reportFile]);

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.equal(trackingRequests, 2);
  assert.equal(readReport(reportFile).ok, true);
});

test("missing gateway URL is a Chinese usage error", async t => {
  const directory = tempDir(t);
  const reportFile = path.join(directory, "canary.json");
  const result = await runCanary(["--base-url", "http://127.0.0.1:1", "--http-only", "--report", reportFile]);

  assert.equal(result.status, 2);
  assert.match(result.stderr, /錯誤：未設定 gateway URL/);
  assert.match(result.stderr, /--gateway-url.*QUERY_GATEWAY_URL/);
});
