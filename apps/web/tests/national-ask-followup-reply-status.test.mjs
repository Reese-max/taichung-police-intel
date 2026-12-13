import test from "node:test";
import assert from "node:assert/strict";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";

test("standaloneFromHistory keeps the previous topic for reply-status follow-ups", () => {
  const history = ["臺北市議會今年有哪些關於監視器的書面質詢？"];
  assert.equal(standaloneFromHistory("其中哪些還查不到警察局的答復？", history), "臺北市議會今年有哪些關於監視器的書面質詢？");
  assert.equal(standaloneFromHistory("其中哪些尚未答復？", history), "臺北市議會今年有哪些關於監視器的書面質詢？");
  assert.equal(standaloneFromHistory("那還沒答復的呢？", history), "臺北市議會今年有哪些關於監視器的書面質詢？");
  // 真正的新主題不被吞掉
  assert.equal(standaloneFromHistory("哪些詐騙質詢還查不到答復？", history), "哪些詐騙質詢還查不到答復？");
  // 另指轄區仍只換轄區、保留主題
  assert.equal(standaloneFromHistory("高雄市其中哪些還查不到答復？", history), "高雄市議會今年有哪些關於監視器的書面質詢？");
});
