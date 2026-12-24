import { answerCopyText, withOfficialLinks } from "./national-answer-copy.js";
import { chatNoAnswerMessage, chatLeadFirstAnswer, chatAnswerFooter, chatCityLawLinks } from "./national-chat.js";

export const CHAT_EXPORT_HEADER = "警察工作知識查詢｜問一句對話紀錄";
export const CHAT_EXPORT_FOOTER = "資料來源：警察工作知識查詢；請以官方原文為準。";

export function chatConversationCopyText(turns) {
  if (!Array.isArray(turns)) return "";
  const blocks = [];
  let hasAnswerBlock = false;
  for (const turn of turns) {
    if (!turn || typeof turn !== "object" || turn.status !== "done") continue;
    if (typeof turn.question !== "string" || turn.question.trim() === "") continue;
    const block = withOfficialLinks(answerCopyText(turn.question, chatLeadFirstAnswer(turn.data?.answer), turn.data?.records), [...chatAnswerFooter(turn.data?.answer).officialLinks, ...chatCityLawLinks(turn.data?.answer, turn.data?.filters)]);
    if (block !== "") {
      hasAnswerBlock = true;
      const lines = block.split("\n");
      if (lines[lines.length - 1] === CHAT_EXPORT_FOOTER) lines.pop();
      blocks.push(lines);
    } else {
      blocks.push([`問題：${turn.question.trim()}`, chatNoAnswerMessage(turn.data)]);
    }
  }
  if (!hasAnswerBlock) return "";
  const lines = [CHAT_EXPORT_HEADER];
  blocks.forEach((blockLines, index) => {
    lines.push("", `【第 ${index + 1} 題】`, ...blockLines);
  });
  lines.push("", CHAT_EXPORT_FOOTER);
  return lines.join("\n");
}
