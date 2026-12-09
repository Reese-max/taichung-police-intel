export const EMPTY_COVERAGE_NOTE = "本站只收錄已接上每日同步的官方公開來源，查不到不代表官方沒有這筆資料。";

export function emptyResultHintSentence(filters) {
  if (typeof filters !== "object" || filters === null) return null;
  const proto = Object.getPrototypeOf(filters);
  if (proto !== Object.prototype && proto !== null) return null;
  const suggestions = [];
  if (typeof filters.q === "string" && filters.q.trim()) {
    const q = filters.q.trim();
    suggestions.push(`換較短的關鍵字或同義詞（原關鍵字「${q.length > 50 ? q.slice(0, 50) : q}」）`);
  }
  if (typeof filters.jurisdiction === "string" && filters.jurisdiction) {
    suggestions.push(`拿掉轄區「${filters.jurisdiction}」改查全國`);
  } else if (filters.region === "six") {
    suggestions.push("拿掉六都限制改查全國");
  }
  const day = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  if (day(filters.from) !== null || day(filters.to) !== null) {
    suggestions.push("放寬或拿掉日期範圍");
  }
  if (filters.topic === "police") suggestions.push("拿掉警政主題限制");
  if (filters.scope === "council") suggestions.push("不限議案與質詢類紀錄");
  if (suggestions.length === 0) {
    suggestions.push("寫出轄區（例如臺中市）、議員姓名或具體主題（例如酒駕、詐騙）");
  }
  return { text: "可以改這樣問：" + suggestions.join("；") + "。" + EMPTY_COVERAGE_NOTE, record_ids: [] };
}
