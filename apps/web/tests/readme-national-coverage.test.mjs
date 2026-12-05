import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (path) => readFileSync(resolve(root, path), "utf8");

const registry = JSON.parse(read("docs/govintel/national-sources.v1.json"));
const councils = registry.sources.filter(
  (source) =>
    source.national_source_id.startsWith("N-COUNCIL-") &&
    source.status.startsWith("IMPLEMENTED"),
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

test("README national section lists every implemented council", () => {
  assert.ok(councils.length >= 8, `Expected at least 8 implemented councils, got ${councils.length}`);
  for (const council of councils) {
    assert.ok(
      section.includes(council.provider),
      `Missing implemented council provider: ${council.provider}`,
    );
  }
});

test("README national section states the searchable council count and first-visit pages", () => {
  assert.ok(
    section.includes(`${councils.length} 個地方議會`),
    `Missing council count: ${councils.length} 個地方議會`,
  );
  for (const text of ["議政雷達", "/about/", "/weekly/", "/trial/", "立法院"]) {
    assert.ok(section.includes(text), `Missing README national coverage text: ${text}`);
  }
});
