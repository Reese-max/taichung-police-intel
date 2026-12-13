import test from "node:test";
import assert from "node:assert/strict";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";

test("standaloneFromHistory keeps the previous topic for time/scope reference follow-ups", () => {
  const history = ["臺中市詐騙質詢"];
  assert.equal(standaloneFromHistory("當時本局怎麼答？", history), "臺中市詐騙質詢");
  assert.equal(standaloneFromHistory("其中警方怎麼回應？", history), "臺中市詐騙質詢");
  assert.equal(standaloneFromHistory("最近一次警方怎麼答？", history), "臺中市詐騙質詢");
  assert.equal(standaloneFromHistory("那上次呢？", history), "臺中市詐騙質詢");
  // 另指轄區仍只換轄區、保留主題
  assert.equal(standaloneFromHistory("高雄市當時本局怎麼答？", history), "高雄市詐騙質詢");
  // 真正的新主題不被吞掉
  assert.equal(standaloneFromHistory("那交通呢？", history), "臺中市交通質詢");
  assert.equal(standaloneFromHistory("交通", history), "交通");
});
