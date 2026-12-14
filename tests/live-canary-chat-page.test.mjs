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
const chatPageHtml = "<!doctype html><html><title>問一句｜警察工作知識查詢</title><body>警察工作知識查詢</body></html>";

function send(response, status, type, body) {
  response.writeHead(status, { "content-type": type, connection: "close" });
  response.end(body);
}

function healthy(request, response) {
  const url = new URL(request.url, "http://127.0.0.1");
  if (pagePaths.has(url.pathname)) {
    send(response, 200, "text/html; charset=utf-8", chatPageHtml);
    return;
  }
  if (url.pathname === "/health") {
    send(response, 200, "application/json", JSON.stringify({ ok: true }));
    return;
  }
  if (url.pathname === "/national/search") {
    send(response, 200, "application/json", JSON.stringify({ records: [{ id: 1 }] }));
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
  const directory = mkdtempSync(path.join(os.tmpdir(), "live-canary-chat-page-"));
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

test("the /national/ask/ chat page is checked right after /national/", async t => {
  const server = await listen(healthy);
  t.after(() => close(server));
  const directory = tempDir(t);
  const reportFile = path.join(directory, "canary.json");
  const base = serverUrl(server);
  const result = await runCanary(["--base-url", base, "--gateway-url", base, "--http-only", "--report", reportFile]);

  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  const report = readReport(reportFile);
  assert.equal(report.ok, true);
  const names = report.checks.map(check => check.name);
  assert.ok(names.includes("page:/national/ask/"));
  assert.equal(names.indexOf("page:/national/ask/"), names.indexOf("page:/national/") + 1);
  const chatCheck = report.checks.find(check => check.name === "page:/national/ask/");
  assert.equal(chatCheck.ok, true);
  assert.equal(chatCheck.detail, "HTTP 200");
});

test("a broken /national/ask/ chat page fails only that page check", async t => {
  const server = await listen((request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (url.pathname === "/national/ask/") {
      send(response, 404, "text/plain", "not found");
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
  const failing = report.checks.filter(check => !check.ok);
  assert.deepEqual(failing.map(check => check.name), ["page:/national/ask/"]);
  assert.equal(failing[0].detail, "HTTP 404");
});
