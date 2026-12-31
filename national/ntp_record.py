"""Parse New Taipei ntpbook plenary-transcript pages (ViewRecord) into councilor/police Q&A."""
from datetime import date
import html
import re
from urllib.parse import parse_qs, unquote, urljoin, urlsplit

from national.ntp_annex import GUID_RE, LINK_RE, NTPBOOK_BASE, TAG_RE
from national.qa_shared import SURNAME_PATTERN, excerpt_clean, merge_qa_turns

RECORD_PATH = "/Home/BookAgenda/ViewRecord"

# The 2026-12-31 probe in docs/govintel/COUNCIL_PREP_SOURCES.md
# 「新北會議紀錄文字版探測結果」 confirms the official 摘要紀錄 lists
# 警察局局長方仰寧 and the transcript answers as 方局長仰寧： — a transcript
# without the attendance list still counts him from this date onward.
CONFIRMED_CHIEFS = (("方仰寧", "2026-06-03"),)

_GIVEN = r"[一-鿿]{1,3}(?:[．·‧・.]?[A-Za-z][A-Za-z．·‧・.]{0,30})?"
_TITLES = ("議員", "副議長", "議長", "副市長", "市長", "秘書長", "副局長",
           "局長", "處長", "主任委員", "主委", "主任", "執行長", "區長", "科長")
_TITLE_RE = "|".join(sorted(_TITLES, key=len, reverse=True))
LABEL_RE = re.compile(
    r"(?P<label>主\s*席|(?P<sur>" + SURNAME_PATTERN + r")(?P<title>" + _TITLE_RE
    + r")(?P<given>" + _GIVEN + r"))[：:]")
_BOUNDARY = "。！？!?」）"
_CHIEF_LABEL_RE = re.compile(
    r"(?P<sur>" + SURNAME_PATTERN + r")局長(?P<given>" + _GIVEN + r")[：:]")

_SCRIPT_STYLE_RE = re.compile(
    r"<(script|style)\b[^>]*>.*?</\1[^>]*>", re.IGNORECASE | re.DOTALL)
_BLOCK_RE = re.compile(
    r"</?(?:address|article|aside|blockquote|br|caption|dd|div|dl|dt|fieldset|"
    r"figcaption|figure|footer|form|h[1-6]|header|hr|li|main|nav|ol|p|pre|"
    r"section|table|tbody|td|tfoot|th|thead|tr|ul)\b[^>]*>", re.IGNORECASE)

_ROW_DATE_RE = re.compile(r"(?<![0-9])(\d{2,4})[-/.](\d{1,2})[-/.](\d{1,2})(?![0-9])")

_FW_DIGITS = str.maketrans("０１２３４５６７８９", "0123456789")
_CN_DIGITS = {"零": 0, "〇": 0, "一": 1, "二": 2, "兩": 2, "三": 3, "四": 4,
              "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
_NUM_CHARS = "0-9０-９零〇一二三四五六七八九十百千兩"
_DATE_RE = re.compile(
    r"(?:中華民國|民國)\s*([" + _NUM_CHARS + r"]+)\s*年\s*"
    r"([" + _NUM_CHARS + r"]+)\s*月\s*([" + _NUM_CHARS + r"]+)\s*日")

_ENCLOSING_TAGS = ("tr", "li", "p", "td", "div")


def _enclosing_tag(page_html, start, end, tag):
    """(start, end) of the innermost <tag> element holding [start, end)."""
    tag_re = re.compile(r"</?" + tag + r"(?:\s[^>]*)?/?>", re.IGNORECASE)
    depth = 0
    open_start = -1
    for match in tag_re.finditer(page_html, 0, start):
        if match.group(0).startswith("</"):
            if depth:
                depth -= 1
                if depth == 0:
                    open_start = -1
        elif not match.group(0).endswith("/>"):
            depth += 1
            open_start = match.start()
    if not depth or open_start < 0:
        return None
    depth = 0
    for match in tag_re.finditer(page_html, open_start):
        if match.group(0).startswith("</"):
            depth -= 1
            if depth == 0:
                return (open_start, match.end()) if match.start() >= end else None
        elif not match.group(0).endswith("/>"):
            depth += 1
    return None


def enclosing_block(page_html, start, end):
    """(start, end) of the smallest standard block element holding [start, end)."""
    for tag in _ENCLOSING_TAGS:
        span = _enclosing_tag(page_html, start, end, tag)
        if span is not None:
            return span
    return None


def _squashed(html_fragment):
    return "".join(html.unescape(TAG_RE.sub("", html_fragment)).split())


def _row_date(title):
    for match in _ROW_DATE_RE.finditer(title):
        year = int(match.group(1))
        if year < 1000:
            year += 1911
        try:
            return date(year, int(match.group(2)), int(match.group(3))).isoformat()
        except ValueError:
            continue
    return None


def list_record_links(page_html, base=NTPBOOK_BASE):
    """ViewRecord links of the BookAgenda page, each with its row's title and date."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    for match in LINK_RE.finditer(page_html):
        href = html.unescape(match.group(2)).strip()
        url = urljoin(base + "/", href)
        parts = urlsplit(url)
        if parts.scheme + "://" + parts.netloc != base:
            continue
        if unquote(parts.path) != RECORD_PATH:
            continue
        agenda_id = None
        for name, values in parse_qs(parts.query).items():
            if name.lower() == "cbookagendaid" and values:
                agenda_id = values[0].strip()
                break
        if not agenda_id or not GUID_RE.fullmatch(agenda_id) or agenda_id.lower() in seen:
            continue
        agenda_id = agenda_id.lower()
        span = enclosing_block(page_html, match.start(), match.end())
        block = page_html[span[0]:span[1]] if span else match.group(0)
        if block.count(RECORD_PATH) > 1:
            block = match.group(0)
        summary_url = None
        for link in LINK_RE.finditer(block):
            href = html.unescape(link.group(2)).strip()
            url = urljoin(base + "/", href)
            parts = urlsplit(url)
            if parts.scheme + "://" + parts.netloc != base:
                continue
            path = unquote(parts.path)
            if not (path.startswith("/Mam/BookAgendaAnnex/")
                    and path.lower().endswith(".pdf")):
                continue
            link_text = "".join(
                html.unescape(TAG_RE.sub("", link.group(3))).split())
            if "摘要紀錄" not in link_text:
                continue
            summary_url = url
            break
        title = _squashed(block)
        seen.add(agenda_id)
        results.append({
            "agenda_id": agenda_id,
            "title": title,
            "event_date": _row_date(title),
            "url": base + RECORD_PATH + "?cBookAgendaID=" + agenda_id,
            "summary_url": summary_url,
        })
    return results


def transcript_text(page_html):
    """The transcript page as plain text: one line per cell/paragraph."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    text = _SCRIPT_STYLE_RE.sub("\n", page_html)
    text = _BLOCK_RE.sub("\n", text)
    return html.unescape(TAG_RE.sub("", text))


def _roc_number(text):
    """An ASCII/full-width digit string or a Chinese numeral as an int."""
    text = text.translate(_FW_DIGITS)
    if text.isdigit():
        return int(text)
    digits = []
    total = 0
    for ch in text:
        if ch in _CN_DIGITS:
            digits.append(_CN_DIGITS[ch])
        elif ch == "十":
            total += (digits.pop() if digits else 1) * 10
        elif ch == "百":
            total += (digits.pop() if digits else 1) * 100
        elif ch == "千":
            total += (digits.pop() if digits else 1) * 1000
        else:
            return None
    if total and digits:
        return total + int("".join(str(d) for d in digits))
    if total:
        return total
    if digits:
        # positional spelling: 一一五 = 115, 九 = 9
        return int("".join(str(d) for d in digits)) if len(digits) > 1 else digits[0]
    return None


def transcript_date(text):
    """ISO date of the first valid 中華民國/民國 N年N月N日 in the text."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    for match in _DATE_RE.finditer(text):
        year = _roc_number(match.group(1))
        month = _roc_number(match.group(2))
        day = _roc_number(match.group(3))
        if year is None or month is None or day is None:
            continue
        try:
            return date(1911 + year, month, day).isoformat()
        except ValueError:
            continue
    return None


def police_chief_names(text, event_date, attendance_text=""):
    """Full names of the police chief this page proves: names carried by a
    姓局長名： speaker label that the whitespace-free transcript — or the
    day's 摘要紀錄 attendance text — also calls 警察局長 (警察局局長方仰寧 /
    警察局長方仰寧 / 警察局代理局長方仰寧 / 警察局方局長仰寧), plus
    CONFIRMED_CHIEFS once event_date is on or after their first confirmed
    date. Candidate names only ever come from transcript speaker labels,
    never from the attendance text."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    if not isinstance(attendance_text, str):
        raise ValueError("attendance_text must be a str")
    squashed = "".join(text.split())
    attendance = "".join(attendance_text.split())
    proven = set()
    for match in _CHIEF_LABEL_RE.finditer(squashed):
        name = match.group("sur") + match.group("given")
        label = match.group(0)[:-1]
        proofs = ("警察局局長" + name, "警察局長" + name,
                  "警察局代理局長" + name, "警察局" + label)
        if any(proof in squashed or proof in attendance for proof in proofs):
            proven.add(name)
    # 陳國 / 陳國忠: when a proven name is a prefix of another proven name it
    # is the shorter spelling of the same chief — keep only the longer one.
    chiefs = {name for name in proven
              if not any(other != name and other.startswith(name)
                         for other in proven)}
    if isinstance(event_date, str) and event_date:
        for name, since in CONFIRMED_CHIEFS:
            if event_date >= since:
                chiefs.add(name)
    return chiefs


def has_bureau_chief_label(text):
    """True when the whitespace-free text holds at least one 姓局長名：
    speaker label."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    return _CHIEF_LABEL_RE.search("".join(text.split())) is not None


def _label_boundary(text, pos):
    return pos == 0 or text[pos - 1].isspace() or text[pos - 1] in _BOUNDARY


def transcript_turns(text, chiefs):
    """Split the transcript at speaker labels into merge_qa_turns turn dicts."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    chiefs = set(chiefs or ())
    matches = [match for match in LABEL_RE.finditer(text)
               if _label_boundary(text, match.start())]
    turns = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[match.end():end]
        label = match.group("label")
        title = match.group("title")
        if title == "議員":
            name = match.group("sur") + match.group("given")
            turns.append({"key": ("councilor", name), "speaker": name,
                          "text": body, "index": index})
        elif title == "局長" and match.group("sur") + match.group("given") in chiefs:
            turns.append({"key": ("police", label),
                          "speaker": "警察局" + label,
                          "text": body, "index": index})
        else:
            turns.append({"key": ("other",), "speaker": label,
                          "text": body, "index": index})
    return turns


def record_qa_records(meeting, page_html, attendance_text=""):
    """council_qa records pairing councilor questions with police answers."""
    if not isinstance(meeting, dict):
        raise ValueError("meeting must be a dict")
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    text = transcript_text(page_html)
    event_date = transcript_date(text) or meeting.get("event_date")
    if not event_date:
        return []
    chiefs = police_chief_names(text, event_date, attendance_text)
    turns = transcript_turns(text, chiefs)
    session_label = meeting.get("session_label") or ""
    meeting_title = meeting.get("title") or ""
    if "總質詢" in meeting_title:
        case_number = (session_label + " 市政總質詢").strip()
    elif "業務" in meeting_title:
        case_number = (session_label + " 業務質詢").strip()
    else:
        case_number = session_label
    url = meeting.get("url") or (
        NTPBOOK_BASE + RECORD_PATH + "?cBookAgendaID=" + str(meeting.get("agenda_id")))
    records = []
    for run in merge_qa_turns(turns, other_breaks=False):
        question = excerpt_clean(run["question_text"])
        answer = excerpt_clean(run["answer_text"])
        if not question or not answer:
            continue
        records.append({
            "kind": "council_qa",
            "external_id": "ntp-rec:" + str(meeting.get("agenda_id"))
                           + ":" + str(run["first_index"]),
            "title": run["councilor"].strip() + "議員問警察局：" + question,
            "case_number": case_number,
            "event_date": event_date,
            "proposer": run["councilor"].strip(),
            "authority": run["answerer"],
            "outcome": answer,
            "official_url": url,
        })
    return records
