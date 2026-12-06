import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildPacket, scoreVerdicts } from "../scripts/brief-verification.mjs";

const response = { brief: { week: "2026-11-30", created_at: "2026-12-01", ai: true, model: "MiniMax-M2.7", notice: "notice", items: [
  { heading: "交通安全", summary: "交通安全修法", records: [{ id: 1, jurisdiction: "全國", title: "交通安全修法", kind: "bill", event_date: "2026-11-30", official_url: "https://example.org/1" }] },
  { heading: "警政措施", summary: "酒駕措施", records: [{ id: 2, title: "警政措施", official_url: "https://example.org/2" }] },
] } };
const verdicts = { verdicts: [{ index: 1, supported: true }, { index: 2, supported: false, note: "摘要提到的酒駕不在標題中" }] };

test("builds a restricted packet", () => {
  const packet = buildPacket(response);
  assert.deepEqual(packet.items.map(item => item.index), [1, 2]);
  assert.equal(packet.generator_model, "MiniMax-M2.7");
  for (const item of packet.items) for (const record of item.records) assert.deepEqual(Object.keys(record), ["id", "jurisdiction", "title"]);
  assert.equal(packet.items[1].records[0].jurisdiction, null);
  assert.ok(!JSON.stringify(packet).includes("https://"));
  assert.throws(() => buildPacket({ brief: null }), /NO_BRIEF/);
  assert.throws(() => buildPacket({ brief: { ai: false } }), /NOT_AI_BRIEF/);
});

test("scores complete cross-family verdicts", () => {
  const receipt = scoreVerdicts(response, verdicts, "claude-opus-5-5");
  assert.equal(receipt.items_total, 2);
  assert.equal(receipt.items_supported, 1);
  assert.equal(receipt.agreement, 0.5);
  assert.deepEqual(receipt.unsupported, [{ index: 2, heading: response.brief.items[1].heading, note: "摘要提到的酒駕不在標題中" }]);
  assert.throws(() => scoreVerdicts(response, verdicts, "minimax-m2.5"), /SAME_FAMILY/);
  assert.throws(() => scoreVerdicts(response, verdicts, ""), /VERIFIER_REQUIRED/);
  assert.throws(() => scoreVerdicts(response, { verdicts: [verdicts.verdicts[0]] }, "claude"), /VERDICTS_INCOMPLETE/);
  assert.throws(() => scoreVerdicts(response, { verdicts: [verdicts.verdicts[0], verdicts.verdicts[0]] }, "claude"), /VERDICTS_INCOMPLETE/);
  assert.throws(() => scoreVerdicts(response, { verdicts: [{ index: 1, supported: "yes" }] }, "claude"), /VERDICTS_INVALID/);
});

test("CLI creates packets and rejects the same family", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "brief-verification-"));
  try {
    const briefFile = path.join(dir, "brief.json"), verdictsFile = path.join(dir, "verdicts.json");
    const scriptPath = fileURLToPath(new URL("../scripts/brief-verification.mjs", import.meta.url));
    writeFileSync(briefFile, JSON.stringify(response));
    writeFileSync(verdictsFile, JSON.stringify(verdicts));
    const packet = spawnSync(process.execPath, [scriptPath, "packet", briefFile], { encoding: "utf8" });
    assert.equal(packet.status, 0);
    assert.equal(JSON.parse(packet.stdout).items.length, 2);
    const score = spawnSync(process.execPath, [scriptPath, "score", briefFile, verdictsFile, "MiniMax-M2.7"], { encoding: "utf8" });
    assert.equal(score.status, 2);
    assert.match(score.stderr, /SAME_FAMILY/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
