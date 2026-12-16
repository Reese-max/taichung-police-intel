import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("chat answer action buttons carry the national-chat-action class exactly six times", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  assert.equal(page.split('className="national-chat-action"').length - 1, 6);
  for (const needle of [
    'className="national-chat-action" onClick={stopAsking}>停止</button>',
    'className="national-chat-action" onClick={() => retry(turn.id)}>重試</button>',
    'className="national-chat-action" onClick={() => copyTurn(turn)}>複製</button>',
    'className="national-chat-action" onClick={() => copyShareLink(turn)}>複製連結</button>',
    'className="national-chat-action" onClick={() => regenerate(turn.id)}>重新產生</button>',
    'className="national-chat-action" onClick={() => editQuestion(turn.id)}>修改問題</button>',
  ]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
});

test("national-chat-action style gives a 44px outlined button with a visible focus ring", async () => {
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  assert.match(css, /\.national-chat-action\s*\{[^}]*min-height:\s*44px/);
  assert.match(css, /\.national-chat-action:focus-visible\s*\{[^}]*outline:/);
  const block = css.slice(css.indexOf(".national-chat-action {"), css.indexOf("}", css.indexOf(".national-chat-action {")));
  assert.ok(!block.includes("--accent"), "national-chat-action must not use --accent");
});
