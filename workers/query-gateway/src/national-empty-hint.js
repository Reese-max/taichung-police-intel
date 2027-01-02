export const EMPTY_COVERAGE_NOTE = "本站只收錄已接上每日同步的官方公開來源，查不到不代表官方沒有這筆資料。";
export const UNCOVERED_LAW_ORDER_NOTE = "本站目前還沒有收錄法規條文全文與函釋，只收錄內政部警政類法規、內政部警政署發布的法規命令與法規草案預告的標題、日期與官方連結；條文內容請開啟下列官方原文查證。";
export const UNCOVERED_LAW_NOTE = UNCOVERED_LAW_ORDER_NOTE;
export const UNCOVERED_STATS_NOTE = "本站目前還沒有收錄警政統計數字，統計請以內政部警政署公布的官方統計為準。";
export const UNCOVERED_STATS_BULLETIN_NOTE = "本站目前還沒有收錄警政統計數字的完整資料表，只收錄內政部警政署警政統計通報的標題、日期與摘要；下列通報請開啟官方原文查證數字。";
export const UNCOVERED_STATS_FRAUD_NOTE = "本站目前還沒有收錄警政統計數字的完整資料表，只收錄內政部警政署打詐儀錶板的每月打詐執行成效；其他統計請以內政部警政署公布的官方統計為準，下列打詐執行成效請開啟官方原文查證數字。";
export const UNCOVERED_STATS_CRIME_NOTE = "本站收錄警政署每週犯罪初步統計（各縣市最近數週），含補報件數，各週相加不等於年度總數；正式數字以年度刑案統計為準。";
export const UNCOVERED_STATS_MISSING_NOTE = "本站收錄警政署年度失蹤人口統計（分縣市）；其他警政統計數字請以內政部警政署公布的官方統計為準。";
export const UNCOVERED_FRAUD_ADDENDUM = "另收錄內政部警政署打詐儀錶板的每月打詐執行成效，數字請開啟官方原文查證。";
export const UNCOVERED_RECORDS_NOTE = "以下紀錄是提到相關主題的議會、立法院、採購資料或警政署新聞稿，不是法規條文或統計數字。";
export const UNCOVERED_RECORDS_WITH_BULLETIN_NOTE = "以下紀錄是提到相關主題的議會、立法院、採購資料、警政署新聞稿或警政統計通報，不是法規條文；警政統計通報只收錄標題、日期與摘要，數字請開啟官方原文查證。";
export const KHH_CATALOG_KEYWORD_SUGGESTION = "拿掉議題關鍵字，改問高雄市議會最近一次警消衛環部門業務質詢的日期與列名議員";
export const KHH_CATALOG_KEYWORD_NOTE = "高雄市議會只收錄目錄資料（日期、場次、列名議員與官方連結），沒有質詢題目與答復內容，所以無法依議題關鍵字查到高雄市議會的質詢。";

export const UNCOVERED_LAW_KEYWORDS = ["法規", "條文", "法條", "罰則", "函釋", "罰鍰", "自治條例", "施行細則", "法律依據", "怎麼罰", "罰多少", "怎麼處罰", "如何處罰", "會被罰", "哪一條法", "哪條法", "第幾條", "法源", "違反哪", "作業程序", "SOP", "sop", "作業要點", "執行要點", "違反什麼法", "依什麼法", "依據什麼法", "根據什麼法", "法律規定"];
export const UNCOVERED_STATS_KEYWORDS = ["統計", "犯罪率", "破獲率", "發生件數", "破獲件數", "發生數", "破案率", "案件數", "發生率", "死亡人數", "受傷人數"];
export const STATS_BULLETIN_SUGGESTION = "改問「警政署最近的警政統計通報有哪些？」查看本站收錄的警政統計通報標題與日期";
export const LAW_ORDER_SUGGESTION = "改問「警政署最近發布了哪些法規命令？」查看本站收錄的警政署法規命令與法規草案預告標題與日期";
const UNCOVERED_LAW_ARTICLE = /第[0-9０-９一二三四五六七八九十百千]+條/;

export function uncoveredSourceNotes(question) {
  if (typeof question !== "string") return "";
  const law = UNCOVERED_LAW_KEYWORDS.some(keyword => question.includes(keyword)) || UNCOVERED_LAW_ARTICLE.test(question);
  const stats = UNCOVERED_STATS_KEYWORDS.some(keyword => question.includes(keyword));
  return (law ? UNCOVERED_LAW_NOTE : "") + (stats ? UNCOVERED_STATS_NOTE : "");
}

export function uncoveredSourceSentence(question, records = []) {
  const notes = uncoveredSourceNotes(question);
  if (notes === "") return null;
  const bulletinIds = [];
  const fraudIds = [];
  const lawIds = [];
  const crimeIds = [];
  const missingIds = [];
  if (Array.isArray(records)) {
    for (const record of records) {
      if (record === null || typeof record !== "object") continue;
      if (record.kind !== "crime_statistic") continue;
      if (!Number.isSafeInteger(record.id) || record.id <= 0) continue;
      if (crimeIds.includes(record.id)) continue;
      crimeIds.push(record.id);
      if (crimeIds.length >= 5) break;
    }
    for (const record of records) {
      if (record === null || typeof record !== "object") continue;
      if (record.kind !== "missing_person_statistic") continue;
      if (!Number.isSafeInteger(record.id) || record.id <= 0) continue;
      if (missingIds.includes(record.id)) continue;
      missingIds.push(record.id);
      if (missingIds.length >= 5) break;
    }
    for (const record of records) {
      if (record === null || typeof record !== "object") continue;
      if (record.kind !== "stats_bulletin") continue;
      if (!Number.isSafeInteger(record.id) || record.id <= 0) continue;
      if (bulletinIds.includes(record.id)) continue;
      bulletinIds.push(record.id);
      if (bulletinIds.length >= 5) break;
    }
    for (const record of records) {
      if (record === null || typeof record !== "object") continue;
      if (record.kind !== "fraud_statistic") continue;
      if (!Number.isSafeInteger(record.id) || record.id <= 0) continue;
      if (fraudIds.includes(record.id)) continue;
      fraudIds.push(record.id);
      if (fraudIds.length >= 5) break;
    }
    for (const record of records) {
      if (record === null || typeof record !== "object") continue;
      if (record.kind !== "police_law_order" && record.kind !== "police_law_draft" && record.kind !== "police_law") continue;
      if (!Number.isSafeInteger(record.id) || record.id <= 0) continue;
      if (lawIds.includes(record.id)) continue;
      lawIds.push(record.id);
      if (lawIds.length >= 5) break;
    }
  }
  let out;
  if (notes.includes(UNCOVERED_STATS_NOTE) && crimeIds.length > 0) {
    out = { text: notes.replace(UNCOVERED_STATS_NOTE, UNCOVERED_STATS_CRIME_NOTE), record_ids: crimeIds };
  } else if (notes.includes(UNCOVERED_STATS_NOTE) && missingIds.length > 0) {
    out = { text: notes.replace(UNCOVERED_STATS_NOTE, UNCOVERED_STATS_MISSING_NOTE), record_ids: missingIds };
  } else if (notes.includes(UNCOVERED_STATS_NOTE) && bulletinIds.length > 0 && fraudIds.length > 0) {
    out = { text: notes.replace(UNCOVERED_STATS_NOTE, UNCOVERED_STATS_BULLETIN_NOTE + UNCOVERED_FRAUD_ADDENDUM), record_ids: [...bulletinIds, ...fraudIds] };
  } else if (notes.includes(UNCOVERED_STATS_NOTE) && fraudIds.length > 0) {
    out = { text: notes.replace(UNCOVERED_STATS_NOTE, UNCOVERED_STATS_FRAUD_NOTE), record_ids: fraudIds };
  } else if (notes.includes(UNCOVERED_STATS_NOTE) && bulletinIds.length > 0) {
    out = { text: notes.replace(UNCOVERED_STATS_NOTE, UNCOVERED_STATS_BULLETIN_NOTE), record_ids: bulletinIds };
  } else if (bulletinIds.length > 0) {
    out = { text: notes + UNCOVERED_RECORDS_WITH_BULLETIN_NOTE, record_ids: bulletinIds };
  } else {
    out = { text: notes + UNCOVERED_RECORDS_NOTE, record_ids: [] };
  }
  if (lawIds.length > 0 && out.text.includes(UNCOVERED_LAW_NOTE)) {
    return {
      text: out.text.replace(UNCOVERED_LAW_NOTE, UNCOVERED_LAW_ORDER_NOTE).replace(UNCOVERED_RECORDS_NOTE, ""),
      record_ids: [...lawIds, ...out.record_ids.filter(id => !lawIds.includes(id))]
    };
  }
  return out;
}

export const PRESS_RELEASE_KIND_SUGGESTION = "不限警政署新聞稿，改查議會質詢、立法院與採購等全部紀錄";
export const STATS_BULLETIN_KIND_SUGGESTION = "不限警政統計通報，改查議會質詢、立法院與採購等全部紀錄";
export const FRAUD_STATISTIC_KIND_SUGGESTION = "不限打詐執行成效，改查議會質詢、立法院與採購等全部紀錄";
export const DATASET_KIND_SUGGESTION = "不限開放資料集，改查議會質詢、立法院與採購等全部紀錄";
export const LAW_ORDER_KIND_SUGGESTION = "不限警政署法規命令，改查議會質詢、立法院與採購等全部紀錄";
export const LAW_DRAFT_KIND_SUGGESTION = "不限警政署法規草案預告，改查議會質詢、立法院與採購等全部紀錄";
export const CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION = "不限憲法法庭判決，改查議會質詢、立法院與採購等全部紀錄";
export const CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION = "不限大法官解釋，改查議會質詢、立法院與採購等全部紀錄";
export const CIB_CASE_NEWS_KIND_SUGGESTION = "不限刑事局破案快訊，改查議會質詢、立法院與採購等全部紀錄";
export const NATIONAL_JURISDICTION_SUGGESTION = "拿掉轄區「全國」，改查各縣市與中央機關的全部紀錄";
export const LY_JURISDICTION_SUGGESTION = "拿掉「立法院」限制，改查議會質詢、採購與警政署等全部紀錄";

export function emptyResultHintSentence(filters, question, councilor) {
  if (typeof filters !== "object" || filters === null) return null;
  const proto = Object.getPrototypeOf(filters);
  if (proto !== Object.prototype && proto !== null) return null;
  const khhKeyword = filters.jurisdiction === "高雄市" && typeof filters.q === "string" && filters.q.trim() !== "" && (filters.kind === undefined || filters.kind === null || filters.kind === "");
  const suggestions = [];
  if (typeof councilor === "string" && /^[\p{Script=Han}]{2,5}$/u.test(councilor.trim())) {
    suggestions.push(`確認議員姓名「${councilor.trim()}」與所屬議會是否正確，或拿掉議員姓名改用議題關鍵字（例如酒駕、詐騙）`);
  }
  if (typeof filters.q === "string" && filters.q.trim()) {
    const q = filters.q.trim();
    if (khhKeyword) {
      suggestions.push(KHH_CATALOG_KEYWORD_SUGGESTION);
    }
    suggestions.push(`換較短的關鍵字或同義詞（原關鍵字「${q.length > 50 ? q.slice(0, 50) : q}」）`);
  }
  if (typeof filters.jurisdiction === "string" && filters.jurisdiction) {
    if (filters.jurisdiction === "全國") {
      suggestions.push(NATIONAL_JURISDICTION_SUGGESTION);
    } else if (filters.jurisdiction === "立法院") {
      suggestions.push(LY_JURISDICTION_SUGGESTION);
    } else {
      suggestions.push(`拿掉轄區「${filters.jurisdiction}」改查全國`);
    }
  } else if (filters.region === "six") {
    suggestions.push("拿掉六都限制改查全國");
  }
  const day = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
  if (day(filters.from) !== null || day(filters.to) !== null) {
    suggestions.push("放寬或拿掉日期範圍");
  }
  if (filters.topic === "police") suggestions.push("拿掉警政主題限制");
  if (filters.scope === "council") suggestions.push("不限議案與質詢類紀錄");
  if (filters.kind === "police_press_release") {
    suggestions.push(PRESS_RELEASE_KIND_SUGGESTION);
  } else if (filters.kind === "stats_bulletin") {
    suggestions.push(STATS_BULLETIN_KIND_SUGGESTION);
  } else if (filters.kind === "fraud_statistic") {
    suggestions.push(FRAUD_STATISTIC_KIND_SUGGESTION);
  } else if (filters.kind === "dataset") {
    suggestions.push(DATASET_KIND_SUGGESTION);
  } else if (filters.kind === "police_law_order") {
    suggestions.push(LAW_ORDER_KIND_SUGGESTION);
  } else if (filters.kind === "police_law_draft") {
    suggestions.push(LAW_DRAFT_KIND_SUGGESTION);
  } else if (filters.kind === "constitutional_judgment") {
    suggestions.push(CONSTITUTIONAL_JUDGMENT_KIND_SUGGESTION);
  } else if (filters.kind === "constitutional_interpretation") {
    suggestions.push(CONSTITUTIONAL_INTERPRETATION_KIND_SUGGESTION);
  } else if (filters.kind === "cib_case_news") {
    suggestions.push(CIB_CASE_NEWS_KIND_SUGGESTION);
  }
  if (suggestions.length === 0) {
    suggestions.push("寫出轄區（例如臺中市）、議員姓名或具體主題（例如酒駕、詐騙）");
  }
  if (typeof question === "string" && (UNCOVERED_LAW_KEYWORDS.some(keyword => question.includes(keyword)) || UNCOVERED_LAW_ARTICLE.test(question)) && filters.kind !== "police_law_order" && filters.kind !== "police_law_draft") {
    suggestions.push(LAW_ORDER_SUGGESTION);
  }
  if (typeof question === "string" && UNCOVERED_STATS_KEYWORDS.some(keyword => question.includes(keyword)) && filters.kind !== "stats_bulletin") {
    suggestions.push(STATS_BULLETIN_SUGGESTION);
  }
  if (khhKeyword) {
    return { text: "可以改這樣問：" + suggestions.join("；") + "。" + KHH_CATALOG_KEYWORD_NOTE + uncoveredSourceNotes(question) + EMPTY_COVERAGE_NOTE, record_ids: [] };
  }
  return { text: "可以改這樣問：" + suggestions.join("；") + "。" + uncoveredSourceNotes(question) + EMPTY_COVERAGE_NOTE, record_ids: [] };
}

export const UNCOVERED_JUDGMENT_KEYWORDS = ["判決", "裁判書", "判例", "判刑", "判幾年", "起訴書", "不起訴", "大法官解釋", "釋字", "憲法法庭"];
export const UNCOVERED_JUDGMENT_NOTE = "本站目前沒有收錄法院判決、裁判書與檢察機關起訴書，只收錄憲法法庭判決與大法官解釋的字號、日期與案由（可改問「憲法法庭最近有哪些判決？」或「大法官最近有哪些解釋？」）；判決內容請以司法院裁判書查詢系統等官方網站為準，以下若有紀錄，除憲法法庭判決與大法官解釋外，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是判決或起訴書。";

export function uncoveredJudgmentSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_JUDGMENT_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_JUDGMENT_NOTE, record_ids: [] };
}

export const UNCOVERED_BUDGET_KEYWORDS = ["預算", "決算", "經費多少", "編列多少", "花多少錢", "花了多少錢"];
export const UNCOVERED_BUDGET_NOTE = "本站目前沒有收錄各機關的預算書與決算書；預算與決算數字請以各級政府主計機關公布的預算書、決算書為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是預算書或決算書。";

export function uncoveredBudgetSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_BUDGET_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_BUDGET_NOTE, record_ids: [] };
}

export const UNCOVERED_PERSONAL_DATA_KEYWORDS = ["查前科", "有沒有前科", "有無前科", "前科紀錄", "前科查詢", "車籍", "車主資料", "車主是誰", "戶籍資料", "戶籍查詢", "身分證字號", "個資查詢", "是否通緝", "有沒有被通緝", "通緝查詢", "報案紀錄", "報案進度", "筆錄"];
export const UNCOVERED_PERSONAL_DATA_NOTE = "本站只收錄官方公開資料，不提供個人前科、通緝、車籍、戶籍或個案報案與筆錄等資料查詢；這類資料請依權限與規定使用機關內部系統查詢，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是個人或個案資料。";

export function uncoveredPersonalDataSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_PERSONAL_DATA_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_PERSONAL_DATA_NOTE, record_ids: [] };
}

export const UNCOVERED_PERSONNEL_KEYWORDS = ["陞遷", "升遷", "考績", "人事令", "人事派令", "人事異動", "職務調動", "調職", "敘獎", "獎懲", "警察特考", "警察特種考試", "錄取名額", "俸點", "俸給", "退休金"];
export const UNCOVERED_PERSONNEL_NOTE = "本站目前沒有收錄警察人員的陞遷、考績、獎懲、人事派令、俸給與警察特考等人事資料；這類資料請以內政部警政署、銓敘部、考選部等官方網站或機關內部人事系統為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是人事資料。";

export function uncoveredPersonnelSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_PERSONNEL_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_PERSONNEL_NOTE, record_ids: [] };
}

export const UNCOVERED_INTERNAL_DOC_KEYWORDS = ["內部公文", "公文內容", "公文系統", "簽呈", "簽稿", "勤務表", "勤務分配", "內部會議", "主管會報", "局務會議", "密件", "機密文件"];
export const UNCOVERED_INTERNAL_DOC_NOTE = "本站只收錄官方公開資料，不收錄機關內部公文、簽呈、勤務分配表與內部會議紀錄；這類資料請依權限使用機關內部公文或勤務系統查詢，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是機關內部文件。";

export function uncoveredInternalDocSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_INTERNAL_DOC_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_INTERNAL_DOC_NOTE, record_ids: [] };
}

export const UNCOVERED_CONTACT_KEYWORDS = ["聯絡電話", "報案電話", "服務電話", "總機", "分機", "傳真號碼", "辦公地址", "地址在", "地址是", "派出所位置", "派出所在哪", "分局在哪", "辦公時間", "聯絡方式"];
export const UNCOVERED_CONTACT_NOTE = "本站目前沒有收錄警察機關的電話、地址、辦公時間與派出所位置等聯絡資料；這類資料請以內政部警政署或各縣市政府警察局官方網站公布的聯絡資訊為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是機關聯絡資料。";

export function uncoveredContactSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_CONTACT_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_CONTACT_NOTE, record_ids: [] };
}

export const UNCOVERED_TRAFFIC_CASE_KEYWORDS = ["查罰單", "罰單查詢", "我的罰單", "繳罰單", "罰單繳費", "違規紀錄查詢", "違規點數", "被拖吊", "拖吊查詢", "車被拖", "拖吊場在哪", "事故現場圖", "初步分析研判表", "初判表", "事故鑑定書", "申請事故資料"];
export const UNCOVERED_TRAFFIC_CASE_NOTE = "本站目前沒有收錄個別交通違規罰單、車輛拖吊與交通事故案件資料；罰單與違規點數請以監理服務網查詢，拖吊與事故現場圖、初判表請向各縣市政府警察局依規定申請，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是個別案件資料。";

export function uncoveredTrafficCaseSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_TRAFFIC_CASE_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_TRAFFIC_CASE_NOTE, record_ids: [] };
}

export const UNCOVERED_REMEDY_KEYWORDS = ["訴願", "行政救濟", "行政訴訟", "申請國賠", "國賠申請", "申請國家賠償", "國家賠償申請"];
export const UNCOVERED_REMEDY_NOTE = "本站目前沒有收錄訴願決定書、行政訴訟與國家賠償申請等救濟個案資料；訴願決定請以各級訴願審議委員會公布的決定書為準，行政訴訟判決請以司法院裁判書查詢系統為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是救濟個案資料。";

export function uncoveredRemedySentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_REMEDY_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_REMEDY_NOTE, record_ids: [] };
}

export const UNCOVERED_OVERSIGHT_KEYWORDS = ["監察院", "監察委員", "監委", "糾正案", "彈劾", "懲戒法院", "懲戒案"];
export const UNCOVERED_OVERSIGHT_NOTE = "本站目前沒有收錄監察院的糾正案、彈劾案與調查報告，以及懲戒法院的懲戒案件；這類資料請以監察院、懲戒法院等官方網站為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是監察院或懲戒法院文件。";

export function uncoveredOversightSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_OVERSIGHT_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_OVERSIGHT_NOTE, record_ids: [] };
}

export const UNCOVERED_FOREIGN_PATTERN = /(?:國外|外國|各國|其他國家|先進國家|日本|韓國|美國|英國|德國|法國|新加坡|香港|澳洲|加拿大)的?(?:警察|警方|警政|做法|作法|制度|經驗|規定|法律|法規)|國際經驗/;
export const UNCOVERED_FOREIGN_NOTE = "本站只收錄臺灣的官方公開資料，沒有收錄外國的警察制度、法規與做法；外國做法請以該國政府或國際組織的官方網站為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是外國官方資料。";
export function uncoveredForeignSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_FOREIGN_PATTERN.test(question)) return null;
  return { text: UNCOVERED_FOREIGN_NOTE, record_ids: [] };
}

export const UNCOVERED_SERVICE_KEYWORDS = ["良民證", "刑事紀錄證明", "失物招領", "遺失物招領", "拾得遺失物", "拾得物", "報案三聯單", "受理案件證明", "集會遊行申請", "申請集會遊行", "申請路權", "怎麼報案", "如何報案", "線上報案"];
export const UNCOVERED_SERVICE_NOTE = "本站目前沒有收錄良民證（警察刑事紀錄證明）、失物招領、報案三聯單與集會遊行申請等民眾申辦業務的辦理方式與進度；申辦方式請以內政部警政署或各縣市政府警察局官方網站公布的服務說明為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是申辦說明。";
export function uncoveredServiceSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_SERVICE_KEYWORDS.some(keyword => question.includes(keyword))) return null;
  return { text: UNCOVERED_SERVICE_NOTE, record_ids: [] };
}

export const UNCOVERED_OFFICIALS_PATTERN = /(?:副署長|署長|副局長|分局長|局長|所長|大隊長|隊長)(?:是誰|叫什麼|叫甚麼|的名字|姓名)|首長名單|主管名單|幹部名單|組織架構圖/;
export const UNCOVERED_OFFICIALS_NOTE = "本站目前沒有收錄警察機關現任首長、主管與幹部名單及組織架構圖；這類資料請以內政部警政署或各縣市政府警察局官方網站公布的機關介紹為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是首長或主管名單。";
export function uncoveredOfficialsSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_OFFICIALS_PATTERN.test(question)) return null;
  return { text: UNCOVERED_OFFICIALS_NOTE, record_ids: [] };
}

export const UNCOVERED_COUNCIL_PATTERN = /(基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|[臺台]東|澎湖|金門|連江)([市縣]?)議(?:會|員)/;
export const UNCOVERED_POLICE_BUREAU_PATTERN = /(基隆|新竹|嘉義|苗栗|彰化|南投|雲林|屏東|宜蘭|花蓮|[臺台]東|澎湖|金門|連江)([市縣]?)(?:政府)?警察局/;
const COUNCIL_CONTEXT_PATTERN = /議員|議會|質詢|備詢/;

export function uncoveredCouncilSentence(question) {
  if (typeof question !== "string") return null;
  const match = question.match(UNCOVERED_COUNCIL_PATTERN);
  if (match !== null) {
    const name = match[0].replace(/^台/, "臺");
    return { text: `本站議會資料目前只收錄六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）議會；「${name}」的議員質詢、提案與答復尚未收錄，以下若有紀錄，是採購或其他來源，不是該議會的質詢或提案。`, record_ids: [] };
  }
  const bureauMatch = question.match(UNCOVERED_POLICE_BUREAU_PATTERN);
  if (bureauMatch === null || !COUNCIL_CONTEXT_PATTERN.test(question)) return null;
  const name = bureauMatch[0].replace(/^台/, "臺");
  return { text: `本站議會資料目前只收錄六都（臺北市、新北市、桃園市、臺中市、臺南市、高雄市）議會；「${name}」在議會的質詢與答復尚未收錄，以下若有紀錄，是採購或其他來源，不是該局的議會答復。`, record_ids: [] };
}

export function councilorNotFoundSentence(name, records) {
  if (typeof name !== "string" || name.trim() === "") return null;
  if (!Array.isArray(records) || records.length === 0) return null;
  const n = name.trim();
  if (records.some(record => record !== null && typeof record === "object" && typeof record.proposer === "string" && record.proposer.includes(n))) return null;
  return { text: `查不到列名「${n}」議員的紀錄；以下列出的是其他符合條件的紀錄，不是${n}議員的質詢或提案。可確認議員姓名與所屬議會是否正確，或改用議題關鍵字（例如酒駕、詐騙）再問一次。`, record_ids: [] };
}

export const UNCOVERED_COUNCILOR_PROFILE_PATTERN = /黨籍|所屬政黨|(?:哪一個|哪一|哪個|哪|什麼)黨|政見|競選|得票|選舉結果|(?:哪一個|哪一|哪個|哪)選區|選區(?:在哪|是哪)|學經歷/;
export const UNCOVERED_COUNCILOR_PROFILE_NOTE = "本站目前沒有收錄議員的黨籍、選區、政見、學經歷、競選與得票等個人與選舉資料；這類資料請以各議會官方網站的議員介紹與中央選舉委員會公布的選舉資料為準，以下若有紀錄，是議會、立法院、採購或警政署資料中提到相關主題的紀錄，不是議員個人或選舉資料。";
export function uncoveredCouncilorProfileSentence(question) {
  if (typeof question !== "string") return null;
  if (!UNCOVERED_COUNCILOR_PROFILE_PATTERN.test(question)) return null;
  return { text: UNCOVERED_COUNCILOR_PROFILE_NOTE, record_ids: [] };
}

// 依 docs/govintel/POLICE_KNOWLEDGE_SOURCES.md「大法官解釋列表（cons.judicial.gov.tw）探測結果」：釋字第1–813號俱全，最新公布於 2021-12-24。
export const LAST_INTERPRETATION_NUMBER = 813;

const INTERPRETATION_NUMBER_PATTERN = /釋字\s*第?\s*([0-9０-９]{1,4})\s*號?/;

export function interpretationBeyondLastSentence(question) {
  if (typeof question !== "string") return null;
  const match = question.match(INTERPRETATION_NUMBER_PATTERN);
  if (match === null) return null;
  const digits = match[1].replace(/[０-９]/g, char => String(char.charCodeAt(0) - 0xFF10)).replace(/^0+/, "");
  if (digits === "") return null;
  const n = Number.parseInt(digits, 10);
  if (n <= LAST_INTERPRETATION_NUMBER) return null;
  return { text: "大法官解釋只到釋字第813號（2021-12-24 公布），沒有釋字第" + n + "號；111 年起改由憲法法庭以「憲判字」作出判決，可改問「憲法法庭最近有哪些判決？」。", record_ids: [] };
}

export const CIB_CASE_NEWS_TITLE_ONLY_NOTE = "刑事局破案快訊只收錄刑事警察局網站公布的標題、發布日期與官方連結，不含新聞內文；嫌犯人數、查扣物品與案情細節請開啟下列各筆官方原文查證。";

export function cibCaseNewsTitleOnlySentence(filters, records) {
  if (filters === null || typeof filters !== "object") return null;
  if (filters.kind !== "cib_case_news") return null;
  if (!Array.isArray(records)) return null;
  if (!records.some(record => record !== null && typeof record === "object" && record.kind === "cib_case_news")) return null;
  return { text: CIB_CASE_NEWS_TITLE_ONLY_NOTE, record_ids: [] };
}
