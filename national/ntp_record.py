"""Parse New Taipei ntpbook plenary-transcript pages (ViewRecord) into councilor/police Q&A."""
from datetime import date
import html
import re
from urllib.parse import parse_qs, unquote, urljoin, urlsplit

from national.ntp_annex import GUID_RE, LINK_RE, NTPBOOK_BASE, TAG_RE
from national.qa_shared import (
    QA_TOPIC_GROUPS,
    SURNAME_PATTERN,
    _LABEL_BAD_GIVEN_CHARS,
    _LABEL_BAD_GIVEN_WORDS,
    _LABEL_BAD_SURNAME,
    clean_cjk_spaces,
    excerpt_clean,
    merge_qa_turns,
    promise_qa_turns,
    topic_conflict,
    topic_qa_turns,
)

RECORD_PATH = "/Home/BookAgenda/ViewRecord"
MAX_EXTRA_TOPICS = 6

# The 2026-12-31 probe in docs/govintel/COUNCIL_PREP_SOURCES.md
# 「新北會議紀錄文字版探測結果」 confirms the official 摘要紀錄 lists
# 警察局局長方仰寧 and the transcript answers as 方局長仰寧： — a transcript
# without the attendance list still counts him from this date onward.
CONFIRMED_CHIEFS = (("方仰寧", "2026-06-03"),)

_GIVEN = r"[一-鿿]{1,3}(?:[．·‧・.]?[A-Za-z][A-Za-z．·‧・.]{0,30})?"
_TITLES = ("議員", "副議長", "議長", "副市長", "市長", "秘書長", "副局長",
           "局長", "處長", "主任委員", "主委", "主任", "執行長", "區長", "科長")
_UNIT_TITLES = ("副分局長", "分局長", "副大隊長", "大隊長", "副隊長",
                "分隊長", "中隊長", "隊長", "督察長", "主任秘書",
                "專門委員", "副秘書長", "副處長", "副主任委員", "副主委",
                "副主任", "副執行長", "副區長", "副總經理", "總經理",
                "董事長", "組長", "股長", "所長", "院長", "校長")
_TITLE_RE = "|".join(
    sorted(_TITLES + _UNIT_TITLES, key=len, reverse=True))
LABEL_RE = re.compile(
    r"(?P<label>主\s*席|(?P<sur>" + SURNAME_PATTERN + r")(?P<title>" + _TITLE_RE
    + r")(?P<given>" + _GIVEN + r"))[：:]")
_BOUNDARY = "。！？!?」）"
_CHIEF_LABEL_RE = re.compile(
    r"(?P<sur>" + SURNAME_PATTERN + r")局長(?P<given>" + _GIVEN + r")[：:]")
_DEPUTY_LABEL_RE = re.compile(
    r"(?P<sur>" + SURNAME_PATTERN + r")副局長(?P<given>" + _GIVEN + r")[：:]")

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


def police_deputy_names(text, attendance_text=""):
    """Full names of the police deputy chiefs this page proves: names carried
    by a 姓副局長名： speaker label that the whitespace-free transcript — or
    the day's 摘要紀錄 attendance text — also calls 警察局副局長
    (警察局副局長江振茂 / 警察局江副局長振茂). Candidate names only ever come
    from transcript speaker labels, never from the attendance text; another
    bureau's deputy proves nothing."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    if not isinstance(attendance_text, str):
        raise ValueError("attendance_text must be a str")
    squashed = "".join(text.split())
    attendance = "".join(attendance_text.split())
    proven = set()
    for match in _DEPUTY_LABEL_RE.finditer(squashed):
        name = match.group("sur") + match.group("given")
        label = match.group(0)[:-1]
        proofs = ("警察局副局長" + name, "警察局" + label)
        if any(proof in squashed or proof in attendance for proof in proofs):
            proven.add(name)
    # Same prefix rule as police_chief_names: when a proven name is a prefix
    # of another proven name it is the shorter spelling — keep the longer one.
    return {name for name in proven
            if not any(other != name and other.startswith(name)
                       for other in proven)}


def has_bureau_chief_label(text):
    """True when the whitespace-free text holds at least one 姓局長名：
    speaker label."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    return _CHIEF_LABEL_RE.search("".join(text.split())) is not None


def _label_boundary(text, pos):
    return pos == 0 or text[pos - 1].isspace() or text[pos - 1] in _BOUNDARY


def _speaker_matches(text):
    """LABEL_RE matches that open a speaker turn: each sits at a label
    boundary. A unit-title candidate (分局長, 大隊長, ...) is additionally
    dropped when it is prose, not a label — the surname is one of
    _LABEL_BAD_SURNAME except 謝 (a real surname), or the given name holds
    a _LABEL_BAD_GIVEN_CHARS character or a _LABEL_BAD_GIVEN_WORDS word —
    so 請分局長說明： keeps its text inside the surrounding turn."""
    matches = []
    for match in LABEL_RE.finditer(text):
        if not _label_boundary(text, match.start()):
            continue
        if match.group("title") in _UNIT_TITLES:
            surname = match.group("sur")
            given = match.group("given")
            if ((surname != "謝" and surname in _LABEL_BAD_SURNAME)
                    or any(char in given for char in _LABEL_BAD_GIVEN_CHARS)
                    or any(word in given for word in _LABEL_BAD_GIVEN_WORDS)):
                continue
        matches.append(match)
    return matches


# In the New Taipei city government only the police have 分局 (the tax
# office uses 分處), so these labels always count.
_ALWAYS_POLICE_TITLES = ("分局長", "副分局長")
# The fire and environment bureaus carry these titles too, so a label
# counts only when _police_unit_proven finds a police-prefix proof.
_PROVABLE_TITLES = ("大隊長", "副大隊長", "隊長", "副隊長", "督察長", "科長")
_POLICE_PREFIX = r"(?:警察局|(?:刑事|交通|保安|婦幼|少年|捷運)警察)"


def _police_unit_proven(haystacks, title, name, label):
    """A police prefix — 警察局 or 刑事/交通/保安/婦幼/少年/捷運+警察 —
    then 0-10 Han characters holding no 局/處/會/消防/環保, then title+full
    name (大隊長王大明) or the label itself (王大隊長大明)."""
    proof_re = re.compile(
        _POLICE_PREFIX + r"([一-鿿]{0,10})(?:" + re.escape(title + name)
        + "|" + re.escape(label) + r")")
    for haystack in haystacks:
        for match in proof_re.finditer(haystack):
            middle = match.group(1)
            if (any(char in "局處會" for char in middle)
                    or "消防" in middle or "環保" in middle):
                continue
            return True
    return False


def police_unit_head_labels(text, attendance_text=""):
    """Speaker labels (<姓><職稱><名>, e.g. 江分局長振茂) this page proves to
    be police unit heads. 分局長 and 副分局長 always count; 大隊長,
    副大隊長, 隊長, 副隊長, 督察長 and 科長 count only when the
    whitespace-free transcript — or the day's 摘要紀錄 attendance text —
    proves them (a police prefix, up to 10 clean Han characters, then
    title+name or the label itself). Every other title never counts.
    Candidate labels only ever come from transcript speaker labels, never
    from the attendance text."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    if not isinstance(attendance_text, str):
        raise ValueError("attendance_text must be a str")
    squashed = "".join(text.split())
    attendance = "".join(attendance_text.split())
    labels = set()
    for match in _speaker_matches(text):
        title = match.group("title")
        if title in _ALWAYS_POLICE_TITLES:
            labels.add(match.group("label"))
        elif title in _PROVABLE_TITLES:
            name = match.group("sur") + match.group("given")
            if _police_unit_proven(
                    (squashed, attendance), title, name,
                    match.group("label")):
                labels.add(match.group("label"))
    return labels


def transcript_turns(text, chiefs, deputies=(), unit_heads=()):
    """Split the transcript at speaker labels into merge_qa_turns turn dicts."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    chiefs = set(chiefs or ())
    deputies = set(deputies or ())
    unit_heads = set(unit_heads or ())
    matches = _speaker_matches(text)
    turns = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[match.end():end]
        label = match.group("label")
        title = match.group("title")
        name = match.group("sur") + match.group("given") if title else ""
        if title == "議員":
            turns.append({"key": ("councilor", name), "speaker": name,
                          "text": body, "index": index})
        elif (title == "局長" and name in chiefs
              or title == "副局長" and name in deputies
              or label in unit_heads):
            turns.append({"key": ("police", label),
                          "speaker": "警察局" + label,
                          "text": body, "index": index})
        else:
            turns.append({"key": ("other",), "speaker": label,
                          "text": body, "index": index})
    return turns


_HANDOFF_TITLES = ("議長", "市長", "秘書長")


def _drop_handoffs(turns):
    """Drop `other` groups that are only a chair/mayor hand-off to the police.

    A maximal group of consecutive `other` turns is removed only when it
    sits directly between a councilor turn and a police turn, every speaker
    in it (whitespace removed) is 主席 or carries 議長/市長/秘書長, and
    every text is at most 40 whitespace-free characters. Any other `other`
    turn stays, so another bureau's reply still ends the questioning and
    its question can never be paired with a police reply.
    """
    kept = []
    index = 0
    while index < len(turns):
        if turns[index]["key"][0] != "other":
            kept.append(turns[index])
            index += 1
            continue
        end = index
        while end < len(turns) and turns[end]["key"][0] == "other":
            end += 1
        group = turns[index:end]
        if (index > 0 and turns[index - 1]["key"][0] == "councilor"
                and end < len(turns) and turns[end]["key"][0] == "police"
                and all(
                    (speaker := "".join(turn["speaker"].split())) == "主席"
                    or any(title in speaker for title in _HANDOFF_TITLES)
                    for turn in group)
                and all(len("".join(turn["text"].split())) <= 40
                        for turn in group)):
            index = end
        else:
            kept.extend(group)
            index = end
    return kept


def extra_topic_exchanges(turns, main_runs):
    """One extra exchange per additional police topic a councilor raises.

    turns: transcript_turns output; main_runs: the merge_qa_turns(
    other_breaks=False) result already stored. Works on copies whose text
    has CJK line-wrap spaces removed (監視\\n器 -> 監視器); the input turns
    are never mutated. Candidates are every merge_qa_turns item of the
    hand-off-free turns, then every topic_qa_turns item; each councilor
    keeps one covered set of QA_TOPIC_GROUPS for the whole transcript,
    seeded from that councilor's main_runs excerpts, and yields at most
    MAX_EXTRA_TOPICS items. After those come the promise_qa_turns items,
    which ignore the covered set and do not count toward MAX_EXTRA_TOPICS.
    """
    kept = _drop_handoffs([
        {**turn, "text": clean_cjk_spaces(" ".join(turn["text"].split()))}
        for turn in turns
    ])
    main_answers = {}
    covered = {}
    for run in main_runs:
        main_answers.setdefault(run["councilor"], set()).add(
            run["answer_index"])
        seen = covered.setdefault(run["councilor"], set())
        for text in (excerpt_clean(run["question_text"]),
                     excerpt_clean(run["answer_text"])):
            seen.update(
                number for number, group in enumerate(QA_TOPIC_GROUPS)
                if any(term in text for term in group))
    results = []
    extras = {}
    shown = [
        (run["answer_index"], excerpt_clean(run["answer_text"]))
        for run in main_runs
    ]
    for item in list(merge_qa_turns(kept)) + list(topic_qa_turns(kept)):
        councilor = item["councilor"]
        if extras.get(councilor, 0) >= MAX_EXTRA_TOPICS:
            continue
        question = excerpt_clean(item["question_text"])
        answer = excerpt_clean(item["answer_text"])
        if (not question.strip() or not answer.strip()
                or topic_conflict(question, answer)):
            continue
        seen = covered.setdefault(councilor, set())
        if "topic" in item:
            group = next((number for number, entry
                          in enumerate(QA_TOPIC_GROUPS)
                          if entry[0] == item["topic"]), None)
            if group is None or group in seen:
                continue
            seen.add(group)
            topic = item["topic"]
        else:
            if item["answer_index"] in main_answers.get(councilor, ()):
                continue
            named = [number for number, entry in enumerate(QA_TOPIC_GROUPS)
                     if any(term in question for term in entry)]
            first = next((number for number in named if number not in seen),
                         None)
            if first is None:
                continue
            seen.update(named)
            topic = QA_TOPIC_GROUPS[first][0]
        results.append({
            "councilor": councilor,
            "first_index": item["first_index"],
            "topic": topic,
            "question": question,
            "answerer": item["answerer"],
            "answer": answer,
        })
        extras[councilor] = extras.get(councilor, 0) + 1
        shown.append((item["answer_index"], answer))
    for item in promise_qa_turns(kept, shown):
        results.append({
            "councilor": item["councilor"],
            "first_index": item["first_index"],
            "topic": item["topic"],
            "question": excerpt_clean(item["question_text"]),
            "answerer": item["answerer"],
            "answer": excerpt_clean(item["answer_text"]),
        })
    return results


def record_qa_records(meeting, page_html, attendance_text=""):
    """council_qa records pairing councilor questions with police answers."""
    if not isinstance(meeting, dict):
        raise ValueError("meeting must be a dict")
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    text = transcript_text(page_html)
    event_date = meeting.get("event_date") or transcript_date(text)
    if not event_date:
        return []
    chiefs = police_chief_names(text, event_date, attendance_text)
    deputies = police_deputy_names(text, attendance_text)
    unit_heads = police_unit_head_labels(text, attendance_text)
    turns = transcript_turns(text, chiefs, deputies, unit_heads)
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
    plain_runs = merge_qa_turns(turns, other_breaks=False)
    main_runs = merge_qa_turns(turns, other_breaks=False, context=True)
    records = []
    for run in main_runs:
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
    used = {record["external_id"] for record in records}
    for item in extra_topic_exchanges(turns, plain_runs):
        external_id = ("ntp-rec:" + str(meeting.get("agenda_id")) + ":"
                       + str(item["first_index"]) + ":" + item["topic"])
        if external_id in used:
            continue
        used.add(external_id)
        records.append({
            "kind": "council_qa",
            "external_id": external_id,
            "title": item["councilor"].strip()
                     + "議員問警察局：" + item["question"],
            "case_number": case_number,
            "event_date": event_date,
            "proposer": item["councilor"].strip(),
            "authority": item["answerer"],
            "outcome": item["answer"],
            "official_url": url,
        })
    return records
