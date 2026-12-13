import test from "node:test";
import assert from "node:assert/strict";
import { standaloneFromHistory } from "../../../workers/query-gateway/src/national-ask.js";

const history = ["臺中市議員林大明問過警察局哪些質詢？"];

test("pronoun follow-up keeps the previous councilor and topic", () => {
  assert.equal(standaloneFromHistory("他還問了哪些？", history), history[0]);
  assert.equal(standaloneFromHistory("她怎麼問的？", history), history[0]);
  assert.equal(standaloneFromHistory("那位議員最近一次是什麼時候問的？", history), history[0]);
  assert.equal(standaloneFromHistory("那他呢？", history), history[0]);
  assert.equal(standaloneFromHistory("該議員警察局怎麼答？", history), history[0]);
});

test("pronoun follow-up still allows a jurisdiction switch", () => {
  assert.equal(standaloneFromHistory("高雄市他怎麼答？", ["臺中市詐騙質詢"]), "高雄市詐騙質詢");
});

test("real new topics are not swallowed", () => {
  assert.equal(standaloneFromHistory("其他縣市的詐騙質詢", history), "其他縣市的詐騙質詢");
  assert.equal(standaloneFromHistory("交通", history), "交通");
});
