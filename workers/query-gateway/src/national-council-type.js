export const INTERPELLATION_KINDS = Object.freeze(["ly_interp", "council_transcript", "council_written_interpellation", "council_qa"]);
export const BILL_KINDS = Object.freeze(["bill", "bill_gov", "bill_other", "ly_bill"]);

export function councilRecordType(question) {
  if (typeof question !== "string") return null;
  const text = question.replace(/\s/g, "");
  if (text.includes("質詢") && !/提案|議案|法案|修法/.test(text)) return "interpellation";
  if (text.includes("議案") && !/質詢|問過|被問|怎麼答|如何答|答復|答覆|回應|回覆/.test(text)) return "bill";
  return null;
}

// Bill titles rarely contain the bare word 警政/警察局 itself, so a generic police keyword searches the police topic.
export function billPoliceTopic(filters, type) {
  if (type !== "bill" || filters.kind !== undefined || typeof filters.q !== "string" || !/^(?:警政|警察|警察局|警局|警方)$/.test(filters.q.trim())) return filters;
  const { q, ...rest } = filters;
  return { ...rest, topic: "police" };
}
