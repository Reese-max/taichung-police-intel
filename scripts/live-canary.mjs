#!/usr/bin/env node
/** Scheduled live checks for the public site and the query gateway. */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "playwright-core";

const DEFAULT_BASE_URL = "https://reese-max.github.io/taichung-police-intel/";
const PAGE_PATHS = ["/", "/national/", "/national/ask/", "/tracking/", "/about/", "/sources/"];
const REQUEST_TIMEOUT_MS = 20000;
const RETRY_WAIT_MS = 500;
const LATENCY_SAMPLES = 5;
const LATENCY_TARGET_MS = 1000;
const LATENCY_QUERY = "警察";
const SITE_BRANDS = ["警察工作知識查詢", "議政雷達"];

function usage(message) {
  if (message) console.error(`錯誤：${message}`);
  console.error("用法：node scripts/live-canary.mjs [--base-url URL] [--gateway-url URL] [--report FILE] [--http-only]");
  process.exit(2);
}

function parseArgs(argv) {
  const options = {
    baseUrl: DEFAULT_BASE_URL,
    gatewayUrl: process.env.QUERY_GATEWAY_URL || "",
    report: "live-canary-report.json",
    httpOnly: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--http-only") {
      options.httpOnly = true;
      continue;
    }
    const match = argument.match(/^--(base-url|gateway-url|report)(?:=(.*))?$/);
    if (!match) usage(`未知參數 ${argument}`);
    let value = match[2];
    if (value === undefined) {
      index += 1;
      value = argv[index];
      if (value === undefined || value.startsWith("--")) usage(`參數 --${match[1]} 缺少值`);
    }
    if (match[1] === "base-url") options.baseUrl = value;
    if (match[1] === "gateway-url") options.gatewayUrl = value;
    if (match[1] === "report") options.report = value;
  }
  return options;
}

function validUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function joinUrl(base, pathname) {
  const root = base.endsWith("/") ? base : `${base}/`;
  return new URL(pathname.replace(/^\/+/, ""), root).toString();
}

function cleanDetail(value) {
  return String(value || "未知錯誤").replace(/\s+/g, " ").slice(0, 300);
}

async function requestText(url) {
  let lastError = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    if (attempt > 0) await delay(RETRY_WAIT_MS);
    try {
      const response = await fetch(url, {
        redirect: "follow",
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      const text = await response.text();
      if (response.status >= 500 && attempt === 0) continue;
      return { status: response.status, text };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

function medianMs(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[middle];
  return Math.round((sorted[middle - 1] + sorted[middle]) / 2);
}

async function measureSearchLatency(gatewayUrl) {
  const samples = [];
  let failures = 0;
  try {
    const url = new URL(joinUrl(gatewayUrl, "/national/search"));
    url.searchParams.set("q", LATENCY_QUERY);
    url.searchParams.set("limit", "20");
    for (let index = 0; index < LATENCY_SAMPLES; index += 1) {
      try {
        const started = performance.now();
        const response = await fetch(url, {
          redirect: "follow",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        await response.text();
        const elapsed = Math.round(performance.now() - started);
        if (response.status === 200) samples.push(elapsed);
        else failures += 1;
      } catch {
        failures += 1;
      }
    }
  } catch {
    failures = LATENCY_SAMPLES;
  }
  const median = medianMs(samples);
  return {
    query: LATENCY_QUERY,
    samples_ms: samples,
    median_ms: median,
    target_ms: LATENCY_TARGET_MS,
    within_target: median === null ? null : median < LATENCY_TARGET_MS,
    failures,
  };
}

async function runCheck(name, check) {
  try {
    return { name, ok: true, detail: cleanDetail(await check()) };
  } catch (error) {
    return { name, ok: false, detail: cleanDetail(error?.message || error) };
  }
}

async function checkPage(baseUrl, pathname) {
  const { status, text } = await requestText(joinUrl(baseUrl, pathname));
  if (status !== 200) throw new Error(`HTTP ${status}`);
  if (!SITE_BRANDS.some(brand => text.includes(brand))) throw new Error("HTTP 200 但內容缺少 警察工作知識查詢");
  return "HTTP 200";
}

async function checkGatewayHealth(gatewayUrl) {
  const { status } = await requestText(joinUrl(gatewayUrl, "/health"));
  if (status !== 200) throw new Error(`HTTP ${status}`);
  return "HTTP 200";
}

async function checkGatewaySearch(gatewayUrl) {
  const url = new URL(joinUrl(gatewayUrl, "/national/search"));
  url.searchParams.set("q", "警察");
  url.searchParams.set("limit", "5");
  const { status, text } = await requestText(url.toString());
  if (status !== 200) throw new Error(`HTTP ${status}`);
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error("HTTP 200 但回應不是 JSON");
  }
  if (!Array.isArray(body.records) || body.records.length === 0) throw new Error("HTTP 200 但 records 沒有資料");
  return `HTTP 200，records ${body.records.length} 筆`;
}

async function checkGatewayFeed(gatewayUrl) {
  const { status, text } = await requestText(joinUrl(gatewayUrl, "/national/feed.xml"));
  if (status !== 200) throw new Error(`HTTP ${status}`);
  if (!text.includes("<rss")) throw new Error("HTTP 200 但內容缺少 <rss");
  return "HTTP 200";
}

async function runHttpChecks(baseUrl, gatewayUrl) {
  const checks = [];
  for (const pathname of PAGE_PATHS) {
    checks.push(await runCheck(`page:${pathname}`, () => checkPage(baseUrl, pathname)));
  }
  checks.push(await runCheck("gateway:health", () => checkGatewayHealth(gatewayUrl)));
  checks.push(await runCheck("gateway:search", () => checkGatewaySearch(gatewayUrl)));
  checks.push(await runCheck("gateway:feed", () => checkGatewayFeed(gatewayUrl)));
  return checks;
}

async function launchBrowser() {
  try {
    return await chromium.launch({ executablePath: chromium.executablePath() });
  } catch {}
  try {
    return await chromium.launch({ channel: "chrome" });
  } catch {}
  const candidates = [
    process.env.GOVINTEL_CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  for (const executablePath of candidates) {
    try {
      return await chromium.launch({ executablePath });
    } catch {}
  }
  return chromium.launch();
}

async function newBrowserPage(browser) {
  return browser.newPage({ viewport: { width: 390, height: 844 } });
}

async function checkBrowserPage(browser, baseUrl, pathname) {
  const page = await newBrowserPage(browser);
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  try {
    const response = await page.goto(joinUrl(baseUrl, pathname), { waitUntil: "networkidle", timeout: 30000 });
    const horizontalScroll = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    const problems = [];
    if (response && response.status() !== 200) problems.push(`HTTP ${response.status()}`);
    if (pageErrors.length > 0) problems.push(`pageerror: ${pageErrors[0]}`);
    if (horizontalScroll) problems.push("發生水平捲動");
    if (problems.length > 0) throw new Error(problems.join("；"));
    return "HTTP 200";
  } catch (error) {
    throw new Error(cleanDetail(error?.message || error));
  } finally {
    await page.close().catch(() => {});
  }
}

async function checkNationalSearch(browser, baseUrl) {
  const page = await newBrowserPage(browser);
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));
  try {
    await page.goto(joinUrl(baseUrl, "/national/"), { waitUntil: "networkidle", timeout: 30000 });
    await page.locator("#national-q").fill("警察");
    await page.getByRole("button", { name: "搜尋", exact: true }).click();
    await page.waitForSelector(".national-result", { timeout: 20000 });
    if (pageErrors.length > 0) throw new Error(`pageerror: ${pageErrors[0]}`);
    return "搜尋結果已載入";
  } finally {
    await page.close().catch(() => {});
  }
}

async function runBrowserChecks(baseUrl) {
  const names = [...PAGE_PATHS.map(pathname => `browser:${pathname}`), "browser:/national/ search"];
  let browser;
  try {
    browser = await launchBrowser();
  } catch (error) {
    const detail = cleanDetail(`瀏覽器啟動失敗：${error?.message || error}`);
    return names.map(name => ({ name, ok: false, detail }));
  }
  try {
    const checks = [];
    for (const pathname of PAGE_PATHS) {
      checks.push(await runCheck(`browser:${pathname}`, () => checkBrowserPage(browser, baseUrl, pathname)));
    }
    checks.push(await runCheck("browser:/national/ search", () => checkNationalSearch(browser, baseUrl)));
    return checks;
  } finally {
    await browser.close().catch(() => {});
  }
}

function writeReport(file, report) {
  mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  writeFileSync(file, `${JSON.stringify(report, null, 2)}\n`, "utf8");
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (!validUrl(options.baseUrl)) usage("--base-url 不是有效的 http(s) URL");
  if (!options.gatewayUrl) {
    console.error("錯誤：未設定 gateway URL，請使用 --gateway-url 或環境變數 QUERY_GATEWAY_URL。");
    process.exit(2);
  }
  if (!validUrl(options.gatewayUrl)) usage("--gateway-url 不是有效的 http(s) URL");

  const checks = [];
  try {
    checks.push(...await runHttpChecks(options.baseUrl, options.gatewayUrl));
    if (!options.httpOnly) checks.push(...await runBrowserChecks(options.baseUrl));
  } catch (error) {
    checks.push({ name: "run", ok: false, detail: cleanDetail(error?.message || error) });
  }
  const searchLatency = await measureSearchLatency(options.gatewayUrl);

  const report = {
    ok: checks.length > 0 && checks.every(check => check.ok),
    checked_at: new Date().toISOString(),
    base_url: options.baseUrl,
    gateway_url: options.gatewayUrl,
    search_latency: searchLatency,
    checks,
  };
  try {
    writeReport(options.report, report);
  } catch (error) {
    console.error(`錯誤：無法寫入巡檢報告 ${options.report}：${cleanDetail(error?.message || error)}`);
    process.exit(1);
  }
  for (const check of checks) console.log(`${check.ok ? "OK" : "FAIL"} ${check.name} ${check.detail}`);
  process.exit(report.ok ? 0 : 1);
}

await main();
