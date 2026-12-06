import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");

const registry = JSON.parse(read("docs/govintel/national-sources.v1.json"));
const legislativeIds = ["N-LY-ID20-BILLS", "N-LY-ID6-INTERP"];
const legislativeSources = registry.sources.filter((source) =>
  legislativeIds.includes(source.national_source_id),
);

const readme = read("README.md");
const heading = "## 全國資料層與 `/national/`";
const start = readme.indexOf(heading);
const afterHeading = readme.indexOf("\n", start) + 1;
const nextHeading = readme.indexOf("\n## ", afterHeading);
const section = readme.slice(start, nextHeading === -1 ? undefined : nextHeading);

test("README national section is present", () => {
  assert.ok(start !== -1, `Missing heading: ${heading}`);
});

test("README national section describes Legislative Yuan data as bills and member interpellations", () => {
  assert.ok(
    section.includes("立法院議案與委員質詢"),
    "Missing text: 立法院議案與委員質詢",
  );
  assert.ok(
    !section.includes("解釋"),
    "Section must not describe Legislative Yuan data as 解釋",
  );
});

test("national source registry implements both Legislative Yuan sources", () => {
  for (const id of legislativeIds) {
    const source = legislativeSources.find(
      (entry) => entry.national_source_id === id,
    );
    assert.ok(source, `Missing source in registry: ${id}`);
    assert.ok(
      source.status.startsWith("IMPLEMENTED"),
      `Source ${id} status is not IMPLEMENTED*: ${source.status}`,
    );
  }
});
