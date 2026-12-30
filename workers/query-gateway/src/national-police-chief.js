// 點名警察局長比照分局成為搜尋條件：官方議事錄的說話者標示（authority 欄）
// 有「警察局吳局長敬田」「廖警察局長」等寫法，拆出姓氏與名字供比對。
// COMMON_SURNAMES 等來自 national-ask.js，與 national-untitled-councilor.js 一樣只能在函式內取用。
import { COMMON_SURNAMES, RARE_SURNAMES, COMPOUND_SURNAMES, councilorNameCandidate } from "./national-ask.js";

// 點名別的局處（消防局、交通局…）不是警察局長條件。
const OTHER_BUREAU = /(?:消防|衛生|環保|環境保護|交通|教育|社會|建設|都發|都市發展|民政|勞工|經發|經濟發展|財政|法制|文化|農業|工務|水利|刑事)局/;
// 泛稱寫法（前任局長、歷任局長、現任局長、哪位局長、各局長）不是指名；姓氏前的這些字代表泛稱。
const GENERIC_BEFORE = "前歷現哪每各此該位";
// 三字名後兩字落在這些字上時多半是片語殘段（曾要求、如何使…），不是人名。
const GIVEN_BLOCKED = "警察分局副市縣府政前任現代要求請讓叫由向對跟和質詢說稱";

// 字串開頭的姓氏：複姓優先，否則單字須在 COMMON_SURNAMES + RARE_SURNAMES 內。
function surnameOf(value) {
  if (typeof value !== "string" || value === "") return null;
  if (COMPOUND_SURNAMES.includes(value.slice(0, 2))) return value.slice(0, 2);
  return (COMMON_SURNAMES + RARE_SURNAMES).includes(value[0]) ? value[0] : null;
}

// 說話者標示 → { surname, given }；只認「局長」，分局長、副局長與沒有姓名的機關名回傳 null。
// 警察局吳局長敬田 → 吳/敬田；警察局局長吳敬田 → 吳/敬田；廖警察局長 → 廖/（無名）。
export function parseChiefLabel(label) {
  if (typeof label !== "string") return null;
  const text = label.replace(/\s+/g, "");
  if (text === "" || /分局長|副局長/.test(text)) return null;
  const surnameOnly = /^(.+)警察局長$/.exec(text);
  if (surnameOnly !== null && surnameOf(surnameOnly[1]) === surnameOnly[1]) {
    return { surname: surnameOnly[1], given: "" };
  }
  const mark = text.indexOf("警察局");
  if (mark === -1) return null;
  const rest = text.slice(mark + 3);
  if (rest.startsWith("局長")) {
    // 「警察局局長吳敬田」：局長後直接接完整姓名。
    const surname = surnameOf(rest.slice(2));
    return surname === null ? null : { surname, given: rest.slice(2 + surname.length) };
  }
  const surname = surnameOf(rest);
  if (surname === null || rest.slice(surname.length, surname.length + 2) !== "局長") return null;
  return { surname, given: rest.slice(surname.length + 2) };
}

// 從問句找出被指名的警察局長：回傳 [{ name, labels, surnameOnly }]（最多 3 位、依 name 去重）。
// labels 是庫存 authority 字串；name 是完整姓名或（只有姓氏時）姓氏本身。
export function chiefsFromQuestion(question, labels, { city } = {}) {
  if (typeof question !== "string") return [];
  let text = question.replace(/\s+/g, "");
  if (!text.includes("局長") || OTHER_BUREAU.test(text)) return [];
  const stored = (Array.isArray(labels) ? labels : [])
    .map(label => ({ label, parsed: parseChiefLabel(label) }))
    .filter(entry => entry.parsed !== null);
  const found = [];
  const push = entry => {
    if (found.length < 3 && !found.some(chief => chief.name === entry.name)) found.push(entry);
  };
  const removeAt = (index, length) => { text = text.slice(0, index) + text.slice(index + length); };
  const takeBest = best => {
    if (best === null) return false;
    push(best.entry);
    removeAt(best.index, best.form.length);
    return true;
  };

  // 1. 庫存標示有完整姓名的人：吳敬田局長、吳敬田警察局長、局長吳敬田、吳局長敬田。
  const persons = [];
  for (const entry of stored) {
    if (entry.parsed.given === "") continue;
    const name = entry.parsed.surname + entry.parsed.given;
    const person = persons.find(item => item.name === name);
    if (person) person.labels.push(entry.label);
    else persons.push({ name, surname: entry.parsed.surname, given: entry.parsed.given, labels: [entry.label] });
  }
  for (;;) {
    let best = null;
    for (const person of persons) {
      for (const form of [`${person.name}局長`, `${person.name}警察局長`, `局長${person.name}`, `${person.surname}局長${person.given}`]) {
        const index = text.indexOf(form);
        if (index !== -1 && (best === null || index < best.index || (index === best.index && form.length > best.form.length))) {
          best = { index, form, entry: { name: person.name, labels: person.labels, surnameOnly: false } };
        }
      }
    }
    if (!takeBest(best)) break;
  }

  // 2. 庫裡沒有完整姓名、但問句寫出「三字名＋（警察）局長」：給了縣市才收，收進來時
  //    若庫存只有同姓標示（廖警察局長）就用那些標示並標 surnameOnly，否則 labels 為空。
  if (typeof city === "string" && city !== "") {
    for (;;) {
      let best = null;
      for (const match of text.matchAll(/([一-鿿]{3})(?:警察)?局長/g)) {
        const name = match[1];
        if (councilorNameCandidate(name, COMMON_SURNAMES) === null || "曾何連".includes(name[0])
          || [...name.slice(1)].some(char => GIVEN_BLOCKED.includes(char))) continue;
        if (best === null || match.index < best.index || (match.index === best.index && match[0].length > best.form.length)) {
          best = { index: match.index, form: match[0], name };
        }
      }
      if (best === null) break;
      const surname = surnameOf(best.name);
      const surnameLabels = stored
        .filter(entry => entry.parsed.given === "" && entry.parsed.surname === surname)
        .map(entry => entry.label);
      best.entry = { name: best.name, labels: surnameLabels, surnameOnly: surnameLabels.length > 0 };
      if (!takeBest(best)) break;
    }
  }

  // 3. 只有姓氏：吳局長、廖警察局長；姓氏必須真的出現在庫存標示裡。
  //    泛稱（前任局長…）不計；姓氏「方」前面是「警」（警方局長）時也不是指名。
  const storedSurnames = [...new Set(stored.map(entry => entry.parsed.surname))];
  for (;;) {
    let best = null;
    for (const surname of storedSurnames) {
      for (const form of [`${surname}警察局長`, `${surname}局長`]) {
        let index = text.indexOf(form);
        while (index !== -1) {
          const before = index > 0 ? text[index - 1] : "";
          if ((surname === "方" && before === "警") || GENERIC_BEFORE.includes(before)) {
            index = text.indexOf(form, index + 1);
            continue;
          }
          break;
        }
        if (index !== -1 && (best === null || index < best.index || (index === best.index && form.length > best.form.length))) {
          best = { index, form, entry: { name: surname, labels: stored.filter(entry => entry.parsed.surname === surname).map(entry => entry.label), surnameOnly: true } };
        }
      }
    }
    if (!takeBest(best)) break;
  }
  return found;
}

// 把被指名的局長從文字裡移除，免得姓名變成關鍵字：上述各種寫法（可帶 警察局 前綴、
// 前任|前|現任|時任 與 任內|時期|期間 前後綴）一律改改寫成「警察局」；沒有接局長的
// 裸姓名直接刪除。沒有指名局長的文字原樣返回。
export function stripChiefs(text, chiefs) {
  if (typeof text !== "string" || !Array.isArray(chiefs)) return text;
  let out = text;
  for (const chief of chiefs) {
    if (chief === null || typeof chief !== "object" || typeof chief.name !== "string" || chief.name === "") continue;
    const surname = surnameOf(chief.name);
    const given = surname === null ? "" : chief.name.slice(surname.length);
    const forms = given !== ""
      ? [`${chief.name}(?:警察)?局長`, `${surname}(?:警察)?局長${given}`, `(?:警察)?局長${chief.name}`]
      : [`${chief.name}(?:警察)?局長`, `(?:警察)?局長${chief.name}`];
    const pattern = new RegExp(`(?:前任|前|現任|時任)?(?:警察局)?(?:前任|前|現任|時任)?(?:${forms.join("|")})(?:任內|時期|期間)?`, "g");
    out = out.replace(pattern, "警察局");
    if (given !== "") out = out.split(chief.name).join("");
  }
  if (out === text) return text;
  return out.replace(/\s+/g, " ").trim();
}
