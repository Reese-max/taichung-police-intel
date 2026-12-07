import assert from "node:assert/strict";
import test from "node:test";

const { checkGptLinks, isDeadHostError } = await import(new URL("../../../eval/ask-vs-gpt/mechanical.mjs", import.meta.url));

const failWith = (code) => async () => { throw new TypeError("fetch failed", { cause: Object.assign(new Error("x"), { code }) }); };

test("checkGptLinks counts ENOTFOUND as broken", async () => {
  const result = await checkGptLinks("見 https://a.gov.tw/x", { fetchImpl: failWith("ENOTFOUND") });
  assert.deepEqual(result, { total: 1, ok: 0, broken: 1, unknown: 0, broken_urls: ["https://a.gov.tw/x"] });
});

test("checkGptLinks counts TLS, reset, and DNS-retry errors as unknown", async () => {
  for (const code of ["UNABLE_TO_VERIFY_LEAF_SIGNATURE", "CERT_HAS_EXPIRED", "ECONNRESET", "EAI_AGAIN"]) {
    const result = await checkGptLinks("見 https://a.gov.tw/x", { fetchImpl: failWith(code) });
    assert.deepEqual(result, { total: 1, ok: 0, broken: 0, unknown: 1, broken_urls: [] }, code);
  }
});

test("checkGptLinks counts a fetch failure without a cause as unknown", async () => {
  const result = await checkGptLinks("見 https://a.gov.tw/x", { fetchImpl: async () => { throw new TypeError("fetch failed"); } });
  assert.deepEqual(result, { total: 1, ok: 0, broken: 0, unknown: 1, broken_urls: [] });
});

test("isDeadHostError only matches ENOTFOUND", () => {
  assert.equal(isDeadHostError(Object.assign(new Error("x"), { code: "ENOTFOUND" })), true);
  assert.equal(isDeadHostError(null), false);
  assert.equal(isDeadHostError(new Error("x")), false);
});
