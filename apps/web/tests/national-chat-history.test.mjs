import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { conversationListItems, filterConversations, chatDocumentTitle } from "../lib/national-chat-store.js";
import { chatFocusTarget, chatDraftCount } from "../lib/national-chat.js";
import { chatScrollTarget, chatScrollBehavior } from "../lib/national-chat-scroll.js";

test("conversation list items filter invalid entries without changing their order", () => {
  assert.deepEqual(conversationListItems(null, "a"), []);
  assert.deepEqual(conversationListItems("x", "a"), []);
  const input = [
    { id: "a", title: " 臺中市詐騙 ", updatedAt: 30, turns: [] },
    null,
    { id: 7, title: "bad", updatedAt: 20, turns: [] },
    { id: "b", title: "   ", updatedAt: 10, turns: [] },
  ];
  assert.deepEqual(conversationListItems(input, "b"), [
    { id: "a", title: "臺中市詐騙", updatedAt: 30, active: false },
    { id: "b", title: "未命名對話", updatedAt: 10, active: true },
  ]);
  assert.equal(input.length, 4);
});

test("ask page exposes conversation history and its styles", async () => {
  const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../app/national/national.css", import.meta.url), "utf8");
  for (const needle of ["conversationListItems(visibleConversations, conversationId)", 'aria-label="對話紀錄"', "aria-current", "selectConversation(", "skipSaveRef", "setConversations(", "還沒有對話紀錄"]) {
    assert.ok(page.includes(needle), `ask page is missing ${needle}`);
  }
  assert.ok(!page.includes("dangerouslySetInnerHTML"));
  assert.ok(css.includes(".national-chat-history"));
  assert.ok(css.includes("@media (min-width: 1100px)"));
});

// Run the component's real state and effect callbacks with a minimal hook scheduler.
function chatHarness(page, saved, strict = false) {
  const body = page.split('export default function NationalAskPage() {')[1].split('  return <main')[0];
  const slots = [];
  let cursor = 0, pending = false, effects = [], api, writes = [], mounted = false;
  const useState = initial => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = initial;
    return [slots[index], value => {
      const next = typeof value === 'function' ? value(slots[index]) : value;
      if (!Object.is(next, slots[index])) { slots[index] = next; pending = true; }
    }];
  };
  const useRef = initial => {
    const index = cursor++;
    return slots[index] ||= { current: initial };
  };
  const useEffect = (callback, deps) => {
    const index = cursor++;
    const old = slots[index];
    if (!old || deps.some((value, i) => !Object.is(value, old[i]))) {
      slots[index] = deps;
      effects.push(callback);
    }
  };
  const render = new Function('useState', 'useRef', 'useEffect', 'getChatStorage', 'loadConversations',
    'saveConversations', 'upsertConversation', 'conversationTitle', 'chatQuestionFromQuery', 'chatFocusTarget',
    'chatScrollTarget', 'chatScrollBehavior', 'document', 'window', 'GATEWAY', 'chatDraftCount', 'filterConversations', 'chatDocumentTitle',
    `${body}\nreturn { selectConversation, setTurns, getTurns: () => turns };`);
  function flush() {
    let first = true;
    do {
      pending = false; cursor = 0; effects = [];
      api = render(useState, useRef, useEffect, () => ({}), () => saved,
        (_, next) => { writes.push(next); return true; },
        (list, item) => [item, ...list.filter(entry => entry.id !== item.id)],
        () => 'title', () => '', chatFocusTarget, chatScrollTarget, chatScrollBehavior,
        { getElementById: () => null }, { location: { search: '' } }, '', chatDraftCount, filterConversations, chatDocumentTitle);
      const callbacks = effects;
      callbacks.forEach(effect => effect());
      if (first && strict && !mounted) callbacks.forEach(effect => effect());
      first = false;
      mounted = true;
    } while (pending);
  }
  flush();
  return { get api() { return api; }, writes, flush };
}

test('restoring and selecting conversations never suppresses the next real save', async () => {
  const page = await readFile(new URL('../app/national/ask/page.js', import.meta.url), 'utf8');
  const saved = [
    { id: 'a', title: 'A', updatedAt: 30, turns: [{ question: 'A', status: 'done' }] },
    { id: 'b', title: 'B', updatedAt: 10, turns: [{ question: 'B', status: 'done' }] },
  ];
  for (const strict of [false, true]) {
    const chat = chatHarness(page, saved, strict);
    assert.equal(chat.writes.length, 0, 'restoring must not save');
    chat.api.selectConversation('b');
    chat.flush();
    assert.equal(chat.writes.length, 0, 'switching must not save');
    chat.api.selectConversation('b');
    chat.flush();
    chat.api.setTurns([...chat.api.getTurns(), { question: 'new', status: 'done' }]);
    chat.flush();
    assert.equal(chat.writes.length, 1, 'reselecting must not suppress a later save');
    assert.equal(chat.writes[0][0].id, 'b');
  }
});
