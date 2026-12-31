import { COMMON_SURNAMES, RARE_SURNAMES, COMPOUND_SURNAMES, councilorNameCandidate, councilorNameFromQuestion } from "./national-ask.js";
import { namedCouncilors } from "./national-named-councilors.js";
import { canonicalName, proposerMatch } from "./national-name-variants.js";

export function untitledNameCandidates(text) {
  if (typeof text !== "string" || /立法院|立委|立法委員/.test(text) || namedCouncilors(text).length >= 2) return [];
  const candidates = [];
  for (let index = 0; index < text.length; index++) {
    const length = COMPOUND_SURNAMES.includes(text.slice(index, index + 2)) ? 4 : 3;
    const name = text.slice(index, index + length);
    if (name.length !== length || !/^[一-鿿]+$/.test(name)
      || councilorNameCandidate(name, COMMON_SURNAMES + RARE_SURNAMES) === null
      || councilorNameFromQuestion(name + "議員") !== name) continue;
    const before = text.slice(0, index), after = text.slice(index + length);
    if (/^\s*[市縣]?議員/.test(after) || /議員\s*$/.test(before)
      || /^\s*(?:副?局長|分局長|副?市長|處長|大?隊長|所長|主任|秘書長|署長|部長|委員)/.test(after)
      || /(?:局長|市長|處長|隊長|所長|主任|秘書長|署長|部長|委員)\s*$/.test(before)) continue;
    candidates.push({ name, index });
  }
  return candidates;
}

export async function titleStoredCouncilors(db, texts) {
  try {
    if (!db || !texts.some(text => typeof text === "string" && /問|質詢|答|提案|議案|議會|議員|發言|關心|關注|承諾|備詢/.test(text))) return texts;
    const candidates = texts.map(untitledNameCandidates);
    const names = [...new Set(candidates.flat().map(candidate => candidate.name))].slice(0, 12);
    if (!names.length) return texts;
    const sql = "SELECT r.proposer AS proposer FROM records r WHERE r.id IN (SELECT rowid FROM bill_people_fts WHERE bill_people_fts MATCH ?) AND +r.kind IN ('council_qa','council_written_interpellation','council_transcript','bill') LIMIT 20";
    const results = await Promise.all(names.map(name => db.prepare(sql).bind(proposerMatch(name)).all()));
    if (results.some(result => result.success === false)) return texts;
    const stored = new Set(names.filter((name, i) => results[i].results.some(row =>
      (row.proposer ?? "").split(/[、，,；;\s]+/).some(part => canonicalName(part.replace(/議員$/, "")) === canonicalName(name)))));
    return texts.map((text, i) => {
      let output = "", end = 0;
      for (const { name, index } of candidates[i]) {
        if (!stored.has(name) || index < end) continue;
        output += text.slice(end, index) + name + "議員";
        end = index + name.length;
      }
      output += text.slice(end);
      return output.length > 200 ? text : output;
    });
  } catch { return texts; }
}
