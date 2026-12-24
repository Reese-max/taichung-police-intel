import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { CHAT_ASK_TIMEOUT_MS, chatQuestionFromQuery, chatDraftCount, chatDraftAfterSend, chatFocusTarget, chatHistory, chatErrorMessage } from "../lib/national-chat.js";
import { chatScrollTarget, chatScrollBehavior } from "../lib/national-chat-scroll.js";
import { buildAskUrl, buildAskBody, validateAskResponse } from "../lib/national-search.js";
import { filterConversations, chatDocumentTitle } from "../lib/national-chat-store.js";

const page = await readFile(new URL("../app/national/ask/page.js", import.meta.url), "utf8");

const saved = [
  { id: "a", title: "臺中市詐騙質詢", updatedAt: 30, turns: [{ id: 1, question: "臺中市詐騙質詢", status: "done", data: { standalone_question: "臺中市詐騙質詢" } }] },
];

// Run the component's real state and effect callbacks with a minimal hook scheduler.
function chatHarness(search) {
  const body = page.split('export default function NationalAskPage() {')[1].split('  return <main')[0];
  const slots = [];
  let cursor = 0, pending = false, effects = [], api;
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
  const calls = [];
  const fetchStub = (url, init) => { calls.push({ url, init }); return new Promise(() => {}); };
  const render = new Function('useState', 'useRef', 'useEffect', 'getChatStorage', 'loadConversations',
    'saveConversations', 'upsertConversation', 'conversationTitle', 'chatQuestionFromQuery', 'chatFocusTarget',
    'chatScrollTarget', 'chatScrollBehavior', 'chatHistory', 'chatErrorMessage', 'buildAskUrl', 'buildAskBody',
    'validateAskResponse', 'fetch', 'setInterval', 'clearInterval', 'document', 'window', 'GATEWAY', 'CHAT_ASK_TIMEOUT_MS', 'chatDraftCount', 'chatDraftAfterSend', 'filterConversations', 'chatDocumentTitle',
    `${body}\nreturn { getTurns: () => turns, getConversationId: () => conversationId, getConversations: () => conversations };`);
  function flush() {
    do {
      pending = false; cursor = 0; effects = [];
      api = render(useState, useRef, useEffect, () => ({}), () => saved,
        () => true,
        (list, item) => [item, ...list.filter(entry => entry.id !== item.id)],
        () => 'title', chatQuestionFromQuery, chatFocusTarget, chatScrollTarget, chatScrollBehavior,
        chatHistory, chatErrorMessage, buildAskUrl, buildAskBody, validateAskResponse,
        fetchStub, () => 0, () => {},
        { getElementById: () => null }, { location: { search } }, 'https://gateway.example', CHAT_ASK_TIMEOUT_MS, chatDraftCount, chatDraftAfterSend, filterConversations, chatDocumentTitle);
      const callbacks = effects;
      callbacks.forEach(effect => effect());
    } while (pending);
  }
  flush();
  return { get api() { return api; }, calls, flush };
}

test("?q= starts a new conversation instead of appending to the saved one", () => {
  const chat = chatHarness("?q=%E9%AB%98%E9%9B%84%E5%B8%82%E7%AB%8A%E7%9B%9C");
  assert.equal(chat.calls.length, 1);
  assert.deepEqual(JSON.parse(chat.calls[0].init.body), { question: "高雄市竊盜" });
  const turns = chat.api.getTurns();
  assert.equal(turns.length, 1);
  assert.equal(turns[0].question, "高雄市竊盜");
  assert.equal(turns[0].status, "loading");
  assert.notEqual(chat.api.getConversationId(), "a");
  assert.deepEqual(chat.api.getConversations(), saved);
});

test("without ?q= the most recent saved conversation is restored", () => {
  const chat = chatHarness("");
  assert.equal(chat.calls.length, 0);
  assert.equal(chat.api.getTurns(), saved[0].turns);
  assert.equal(chat.api.getConversationId(), "a");
});
