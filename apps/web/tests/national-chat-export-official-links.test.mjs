import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_EXPORT_FOOTER, chatConversationCopyText } from "../lib/national-chat-export.js";

function doneTurn(id, question, answer, records, filters) {
  return { id, question, status: "done", data: { answer, records, filters }, error: "" };
}

test("chatConversationCopyText includes 查官方網站 links in the exported block", () => {
  const turns = [
    doneTurn(1, "高雄市警察局有哪些主管法規？", {
      sentences: [
        { text: "本站目前還沒有收錄法規條文，請以官方法規系統為準。", record_ids: [] },
        { text: "有相關質詢紀錄。", record_ids: [1] },
      ],
    }, [
      { id: 1, title: "法規質詢", event_date: "2025-03-04", official_url: "https://example.gov.tw/a" },
    ], { jurisdiction: "高雄市" }),
    doneTurn(2, "那酒駕呢？", {
      sentences: [{ text: "有酒駕質詢。", record_ids: [2] }],
    }, [
      { id: 2, title: "酒駕質詢", event_date: "2025-04-05", official_url: "https://example.gov.tw/b" },
    ], { jurisdiction: "臺中市" }),
  ];
  const result = chatConversationCopyText(turns);
  assert.ok(result.includes("查官方網站："));
  assert.ok(result.includes("https://outlaw.kcg.gov.tw/LawCategoryContentList.aspx?CategoryID=08"));
  assert.ok(result.includes("https://outlaw.kcg.gov.tw/"));
  const linksIndex = result.indexOf("查官方網站：");
  assert.ok(linksIndex > result.indexOf("【第 1 題】"));
  assert.ok(linksIndex < result.indexOf("【第 2 題】"));
  assert.equal(result.split("查官方網站：").length - 1, 1);
  assert.equal(result.split(CHAT_EXPORT_FOOTER).length - 1, 1);
  assert.equal(result.split("\n").at(-1), CHAT_EXPORT_FOOTER);
});

test("chatConversationCopyText omits 查官方網站 when a turn has no official links", () => {
  const turns = [
    doneTurn(1, "那酒駕呢？", {
      sentences: [{ text: "有酒駕質詢。", record_ids: [2] }],
    }, [
      { id: 2, title: "酒駕質詢", event_date: "2025-04-05", official_url: "https://example.gov.tw/b" },
    ], { jurisdiction: "高雄市" }),
  ];
  const result = chatConversationCopyText(turns);
  assert.ok(!result.includes("查官方網站："));
  assert.equal(result.split("\n").at(-1), CHAT_EXPORT_FOOTER);
});

test("chatConversationCopyText tolerates a turn without filters", () => {
  const turns = [
    { id: 1, question: "高雄市警察局有哪些主管法規？", status: "done", data: {
      answer: {
        sentences: [
          { text: "本站目前還沒有收錄法規條文，請以官方法規系統為準。", record_ids: [] },
          { text: "有相關質詢紀錄。", record_ids: [1] },
        ],
      },
      records: [
        { id: 1, title: "法規質詢", event_date: "2025-03-04", official_url: "https://example.gov.tw/a" },
      ],
    }, error: "" },
  ];
  const result = chatConversationCopyText(turns);
  assert.ok(!result.includes("outlaw.kcg.gov.tw"));
});
