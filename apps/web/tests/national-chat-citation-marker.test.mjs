import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("chat citation markers carry the national-chat-ref class exactly once", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.ok(
    page.includes('<a className="national-chat-ref" href={`#chat-source-${turn.id}-${n}`} aria-label={`來源 ${n}`}>[{n}]</a>'),
    "ask page is missing the styled citation marker anchor"
  );
  assert.equal(page.split('className="national-chat-ref"').length - 1, 1);
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});

test("national-chat-ref style gives a 24px touch target without the accent colour", async () => {
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  assert.match(css, /\.national-chat-ref\s*\{[^}]*min-width:\s*24px/);
  assert.match(css, /\.national-chat-ref\s*\{[^}]*min-height:\s*24px/);
  const block = css.slice(css.indexOf(".national-chat-ref {"), css.indexOf("}", css.indexOf(".national-chat-ref {")));
  assert.ok(!block.includes("--accent"), "national-chat-ref must not use --accent");
});

test("national-chat-ref has a visible focus ring", async () => {
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  assert.match(css, /\.national-chat-ref:focus-visible\s*\{[^}]*outline:/);
});

test("jumped-to source item is highlighted with outline and background", async () => {
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  assert.match(css, /\.national-chat-sources li\s*\{[^}]*scroll-margin-top:/);
  assert.match(css, /\.national-chat-sources li:target\s*\{[^}]*outline:/);
  assert.match(css, /\.national-chat-sources li:target\s*\{[^}]*background:/);
});
