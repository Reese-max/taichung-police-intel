const ADJUSTMENT_PATTERN = /關鍵字「[^」]*」另以同義詞(?:「[^」]*」)+比對到本頁 \d+ 筆紀錄。|原關鍵字「[^」]*」查無結果，已改為(?:同時比對「[^」]*」的各個詞|比對單一詞「[^」]*」)。|原條件查不到列名「[^」]*」議員的紀錄，已改依議員姓名(?:並保留關鍵字「[^」]*」)?查詢。|因許多紀錄缺少日期，已捨棄日期範圍重試。|「(?:嘉義|新竹)」可能是[^。]*。|關鍵字「[^」]*」已改以主題「[^」]*」查詢。/g;

export function chatQueryAdjustments(notice) {
  if (typeof notice !== "string") return [];
  const found = notice.match(ADJUSTMENT_PATTERN);
  if (found === null) return [];
  return [...new Set(found)].slice(0, 4);
}
