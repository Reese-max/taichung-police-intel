import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import gateway from "../../../workers/query-gateway/src/index.js";

const wrangler = await readFile(new URL("../../../workers/query-gateway/wrangler.jsonc", import.meta.url), "utf8");
const allowedOrigins = JSON.parse(wrangler).vars.ALLOWED_ORIGINS;

const preflight = (origin) => gateway.fetch(
  new Request("https://gateway.example/national/search?q=test", { method: "OPTIONS", headers: { Origin: origin } }),
  { ALLOWED_ORIGINS: allowedOrigins },
);

test("ALLOWED_ORIGINS keeps existing origins and adds the police-knowledge proxy origin", () => {
  const origins = allowedOrigins.split(",").map((value) => value.trim());
  assert.deepEqual(origins, [
    "https://reese-max.github.io",
    "https://police-knowledge.pages.dev",
    "http://localhost:3000",
  ]);
});

test("OPTIONS preflight allows the police-knowledge proxy origin", async () => {
  const response = await preflight("https://police-knowledge.pages.dev");
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://police-knowledge.pages.dev");
});

test("OPTIONS preflight still rejects origins outside the allowlist", async () => {
  const response = await preflight("https://not-allowed.example");
  assert.equal(response.status, 403);
});
