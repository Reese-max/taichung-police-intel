import assert from "node:assert/strict";
import * as fs from "node:fs/promises";
import test from "node:test";
import { CODEX_TIMEOUT_MS } from "../../../eval/ask-vs-gpt/gpt-baseline.mjs";

test("codex baseline timeout default is 10 minutes", async () => {
  assert.equal(CODEX_TIMEOUT_MS, 600000);
  const source = await fs.readFile(new URL("../../../eval/ask-vs-gpt/gpt-baseline.mjs", import.meta.url), "utf8");
  assert.match(source, /timeoutMs = CODEX_TIMEOUT_MS/);
});
