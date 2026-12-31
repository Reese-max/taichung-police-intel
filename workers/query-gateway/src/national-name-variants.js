// Only glyph variants of one character, canonical first. Never merge distinct legal
// names such as 傑/杰, 志/誌, 昇/升, 祐/佑 or 台/臺.
const pairs = ["啟啓", "峰峯", "群羣", "眾衆", "為爲", "真眞", "溫温", "黃黄", "吳吴", "呂吕",
  "清淸", "青靑", "衛衞", "敘敍", "教敎", "尚尙", "郎郞", "強强", "增増", "德徳"];
const canonical = new Map(pairs.map(([first, second]) => [second, first]));
const variants = new Map(pairs.map(([first, second]) => [first, second]));

export function canonicalName(text) {
  return typeof text === "string" ? Array.from(text, char => canonical.get(char) ?? char).join("") : text;
}

export function nameSpellings(name) {
  const base = canonicalName(name);
  const spellings = new Set([base, name]);
  const chars = [...base];
  if (chars.length <= 4) {
    let combinations = [""];
    for (const char of chars) {
      const variant = variants.get(char);
      combinations = combinations.flatMap(prefix => variant ? [prefix + char, prefix + variant] : [prefix + char]);
    }
    for (const spelling of combinations) spellings.add(spelling);
  }
  return [...spellings].slice(0, 8);
}

export function proposerMatch(name) {
  const terms = nameSpellings(name).map(value => '"' + value.replaceAll('"', '""') + '"');
  return "proposer : " + (terms.length === 1 ? terms[0] : "(" + terms.join(" OR ") + ")");
}
