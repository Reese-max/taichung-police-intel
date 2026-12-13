import test from "node:test";
import assert from "node:assert/strict";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";

test("standaloneFromHistory keeps the previous topic for basis/reason follow-ups", () => {
  const history = ["臺中市議會哪些議員質詢過酒駕？", "他們最近一次是什麼時候問的？"];
  assert.equal(standaloneFromHistory("那他們下次可能會問什麼？依據是什麼？", history), "臺中市議會哪些議員質詢過酒駕？");
  assert.equal(standaloneFromHistory("他們最近一次是什麼時候問的？", ["臺中市議會哪些議員質詢過酒駕？"]), "臺中市議會哪些議員質詢過酒駕？");

  const fraud = ["臺中市詐騙質詢"];
  assert.equal(standaloneFromHistory("根據什麼？", fraud), "臺中市詐騙質詢");
  assert.equal(standaloneFromHistory("那原因呢？", fraud), "臺中市詐騙質詢");
  // 另指轄區仍只換轄區、保留主題
  assert.equal(standaloneFromHistory("高雄市的依據是什麼？", fraud), "高雄市詐騙質詢");
  // 真正的新主題不被吞掉
  assert.equal(standaloneFromHistory("那交通呢？", fraud), "臺中市交通質詢");
  assert.equal(standaloneFromHistory("交通", fraud), "交通");
});
