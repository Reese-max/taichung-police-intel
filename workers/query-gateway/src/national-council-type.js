export const INTERPELLATION_KINDS = Object.freeze(["ly_interp", "council_transcript", "council_written_interpellation", "council_qa"]);
export const BILL_KINDS = Object.freeze(["bill", "bill_gov", "bill_other", "ly_bill"]);

// Stored case_number labels differ by council: own words identify the named meeting, other words identify
// a different meeting. Taoyuan holds its police department questioning in the 工作報告 meeting.
export const COUNCIL_MEETINGS = Object.freeze({
  general: Object.freeze({ label: "市政總質詢", own: Object.freeze(["總質詢"]), other: Object.freeze(["業務質詢", "警消衛環", "工作報告", "審查議案", "書面質詢", "部門質詢", "警政衛生委員會"]) }),
  business: Object.freeze({ label: "業務質詢", own: Object.freeze(["業務質詢", "警消衛環", "工作報告", "部門質詢"]), other: Object.freeze(["總質詢", "審查議案", "書面質詢", "警政衛生委員會"]) }),
});

// Bill questions and questions preparing for a future meeting name a meeting as context, not as a filter.
export function councilMeeting(question) {
  if (typeof question !== "string") return null;
  const text = question.replace(/\s/g, "");
  if (/提案|議案|法案|修法/.test(text)) return null;
  if (/下次|下一次|下一?個?會期|可能被問|會被問|可能會?問|預測/.test(text)) return null;
  const general = text.includes("總質詢"), business = text.includes("業務質詢");
  if (general === business) return null;
  return general ? "general" : "business";
}

export function councilRecordType(question) {
  if (typeof question !== "string") return null;
  const text = question.replace(/\s/g, "");
  if (text.includes("質詢") && !/提案|議案|法案|修法/.test(text)) return "interpellation";
  if (text.includes("議案") && !/質詢|問過|被問|怎麼答|如何答|答復|答覆|回應|回覆/.test(text)) return "bill";
  return null;
}

// Taipei catalogs 警政衛生 written interpellations under one source: a question naming the police
// filters out catalog rows already answered by another bureau. Words like 衛生 veto the reading.
export function asksPoliceBureau(question) {
  if (typeof question !== "string") return false;
  const text = question.replace(/\s/g, "");
  return /警察|警政|警局|警方|員警|警員|分局|派出所/.test(text) && !/衛生|環保|環境|消防|社會局|動保|長照|醫院|食安/.test(text);
}

// Bill titles rarely contain the bare word 警政/警察局 itself, so a generic police keyword searches the police topic.
export function billPoliceTopic(filters, type) {
  if (type !== "bill" || filters.kind !== undefined || typeof filters.q !== "string" || !/^(?:警政|警察|警察局|警局|警方)$/.test(filters.q.trim())) return filters;
  const { q, ...rest } = filters;
  return { ...rest, topic: "police" };
}
