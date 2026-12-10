import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const configText = await readFile(new URL("../../../workers/query-gateway/wrangler.jsonc", import.meta.url), "utf8");
const config = JSON.parse(configText);

test("production keeps NATIONAL_ASK_LLM_ANSWER off", () => {
  assert.equal(config.vars.NATIONAL_ASK_LLM_ANSWER, undefined);
});

test("preview environment is named govintel-query-gateway-preview", () => {
  assert.equal(config.env.preview.name, "govintel-query-gateway-preview");
});

test("preview vars mirror production vars with LLM answers on", () => {
  assert.deepEqual(config.env.preview.vars, { ...config.vars, NATIONAL_ASK_LLM_ANSWER: "true" });
});

test("preview reuses the production D1 database so the shared budget table applies", () => {
  assert.deepEqual(config.env.preview.d1_databases, config.d1_databases);
});

test("preview disables the weekly brief cron", () => {
  assert.deepEqual(config.env.preview.triggers.crons, []);
});

test("preview keeps the CF_VERSION_METADATA binding", () => {
  assert.equal(config.env.preview.version_metadata.binding, "CF_VERSION_METADATA");
});

test("CI deploy still targets only production (no --env flag)", async () => {
  const workflow = await readFile(new URL("../../../.github/workflows/query-gateway-workers.yml", import.meta.url), "utf8");
  assert.equal(workflow.includes("--env"), false);
});
