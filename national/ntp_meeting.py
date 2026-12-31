"""Parse New Taipei ntpbook plenary (ViewRecord) transcripts into police Q/A records.

Pure parser: no network. A ViewRecord page is one HTML text flow whose
speakers are labelled inline as 「姓氏＋職稱＋名：」. Markers may sit
mid-line, so they are accepted at the start, after whitespace, or after
any character that is not a Chinese character, letter or digit.
"""
from datetime import date
import html
import re
from urllib.parse import parse_qs, unquote, urljoin, urlsplit

from national.ntp_annex import GUID_RE, LINK_RE, NTPBOOK_BASE
from national.qa_shared import (
    SURNAME_PATTERN,
    excerpt_clean,
    is_mismatched_pair,
)
from national.txg_qa import (
    pair_police_exchanges, topic_exchanges, unanswered_questions)

NTP_POLICE_CHIEFS = ("方仰寧",)

_TITLES = (
    "副分局長", "分局長", "副局長", "局長", "副市長", "市長",
    "副秘書長", "秘書長", "大隊長", "隊長", "處長", "主任委員",
    "主委", "主任", "科長", "所長",
)
_TITLE_RE = "(?:" + "|".join(_TITLES) + ")"
# An agency prefix is only recognised when it ends with a bureau-type
# suffix, so 警察局局長方仰寧 is read as agency+title+name while
# 警察局方局長仰寧 stays agency+surname+title+given.
_AGENCY_END = r"(?:局|處|會|所|院|署|部|廳|區|委員會|公所|中心|大隊|分局|校)"
_LATIN_TAIL = r"(?:[．·‧・.\-']?[A-Za-z][A-Za-z．·‧・.\-']*)?"
_EDGE = r"(?<![一-鿿A-Za-z0-9０-９Ａ-Ｚａ-ｚ])"

MARKER_RE = re.compile(
    _EDGE
    + r"(?:(?P<csur>" + SURNAME_PATTERN + r")議員"
    + r"(?P<cgiven>[一-鿿]{1,3}?)" + _LATIN_TAIL
    + r"|主[ 　]*席(?:[（(][^）)]{0,30}[）)])?"
    + r"|(?P<bagency>[一-鿿]{1,7}?" + _AGENCY_END + r")"
    + r"(?P<btitle>" + _TITLE_RE + r")"
    + r"(?P<bname>" + SURNAME_PATTERN + r"[一-鿿]{1,2})"
    + r"|(?P<aagency>[一-鿿]{0,8}?)(?P<asur>" + SURNAME_PATTERN + r")"
    + r"(?P<atitle>" + _TITLE_RE + r")(?P<agiven>[一-鿿]{1,3}?))"
    + r"[ 　]*[:：]")

_MARKER_TAIL_RE = re.compile(r"[ 　]*[:：]\s*$")

_SCRIPT_STYLE_RE = re.compile(
    r"<(script|style)\b[^>]*>.*?</\1[^>]*>", re.IGNORECASE | re.DOTALL)
_COMMENT_RE = re.compile(r"<!--.*?-->", re.DOTALL)
_BR_RE = re.compile(r"<br\b[^>]*>", re.IGNORECASE)
_BLOCK_END_RE = re.compile(
    r"</(?:p|div|tr|td|th|li|ul|ol|dl|dt|dd|table|thead|tbody|tfoot|caption|"
    r"h[1-6]|blockquote|pre|section|article|header|footer|nav|main|aside|"
    r"figure|figcaption|form|fieldset|select|option|button)\b[^>]*>",
    re.IGNORECASE)
_TAG_RE = re.compile(r"<[^>]+>")

_FW_DIGITS = str.maketrans("０１２３４５６７８９", "0123456789")
_ROC_DATE_RE = re.compile(
    r"(?:中華民國)?\s*([0-9０-９]{2,3})\s*年\s*([0-9０-９]{1,2})\s*月"
    r"\s*([0-9０-９]{1,2})\s*日")
_ROW_DATE_RE = re.compile(
    r"([0-9０-９]{4})[-/.]([0-9０-９]{1,2})[-/.]([0-9０-９]{1,2})"
    r"|(?:中華民國)?\s*([0-9０-９]{2,3})\s*年\s*([0-9０-９]{1,2})\s*月"
    r"\s*([0-9０-９]{1,2})\s*日"
    r"|(?<![\d/.])([0-9０-９]{2,3})\s*[-/.]\s*([0-9０-９]{1,2})\s*[-/.]"
    r"\s*([0-9０-９]{1,2})(?![\d/.])")


def _digits(value):
    return int(value.translate(_FW_DIGITS))


def _checked_date(year, month, day):
    try:
        return date(year, month, day).isoformat()
    except ValueError:
        return None


def meeting_type(text):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    if "總質詢" in text:
        return "市政總質詢"
    if "業務質詢" in text or ("業務報告" in text and "質詢" in text):
        return "業務質詢"
    return "院會"


def _row_date(row_text):
    for match in _ROW_DATE_RE.finditer(row_text):
        if match.group(1) is not None:
            found = _checked_date(
                _digits(match.group(1)), _digits(match.group(2)),
                _digits(match.group(3)))
        elif match.group(4) is not None:
            found = _checked_date(
                _digits(match.group(4)) + 1911, _digits(match.group(5)),
                _digits(match.group(6)))
        else:
            found = _checked_date(
                _digits(match.group(7)) + 1911, _digits(match.group(8)),
                _digits(match.group(9)))
        if found is not None:
            return found
    return None


_ROW_BOUNDARY_RE = re.compile(r"<(/?)(tr|li)(?=[\s>/])", re.IGNORECASE)


def _row_text(page_html, match, previous_end, bounds):
    """Text of the row holding this link: enclosing <tr>, else <li>,
    else the segment between the previous ViewRecord link and this one."""
    start, end = match.start(), match.end()
    for tag in ("tr", "li"):
        last_open = last_close = next_close = -1
        for pos, is_close, name in bounds:
            if name != tag:
                continue
            if pos < start:
                if is_close:
                    last_close = pos
                else:
                    last_open = pos
            elif pos >= end and is_close:
                next_close = pos
                break
        if last_open > last_close and next_close >= 0:
            row_end = page_html.find(">", next_close) + 1
            segment = page_html[last_open:row_end]
            return html.unescape(_TAG_RE.sub("", segment))
    segment = page_html[previous_end:end]
    return html.unescape(_TAG_RE.sub("", segment))


def list_plenary_records(page_html, base=NTPBOOK_BASE):
    """Plenary (ViewRecord) links on an ntpbook agenda page, in page order."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    previous_end = 0
    bounds = [(m.start(), m.group(1) == "/", m.group(2).lower())
              for m in _ROW_BOUNDARY_RE.finditer(page_html)]
    for match in LINK_RE.finditer(page_html):
        href = html.unescape(match.group(2)).strip()
        url = urljoin(base + "/", href)
        parts = urlsplit(url)
        if parts.scheme + "://" + parts.netloc != base:
            continue
        if unquote(parts.path).lower() != "/home/bookagenda/viewrecord":
            continue
        agenda_id = None
        for name, values in parse_qs(parts.query).items():
            if name.lower() == "cbookagendaid" and values:
                agenda_id = values[0].strip()
                break
        if not agenda_id or not GUID_RE.fullmatch(agenda_id):
            continue
        agenda_id = agenda_id.lower()
        if agenda_id in seen:
            previous_end = match.end()
            continue
        seen.add(agenda_id)
        row_text = _row_text(page_html, match, previous_end, bounds)
        previous_end = match.end()
        results.append({
            "agenda_id": agenda_id,
            "url": NTPBOOK_BASE + "/Home/BookAgenda/ViewRecord?cBookAgendaID="
            + agenda_id,
            "date": _row_date(row_text),
            "meeting_type": meeting_type(row_text),
        })
    return results


def transcript_text(page_html):
    """Plain text of a ViewRecord page: scripts, styles and comments go,
    <br> and closing block tags become newlines, entities are unescaped."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    text = _SCRIPT_STYLE_RE.sub("", page_html)
    text = _COMMENT_RE.sub("", text)
    text = _BR_RE.sub("\n", text)
    text = _BLOCK_END_RE.sub("\n", text)
    return html.unescape(_TAG_RE.sub("", text))


def _preamble(text):
    """Transcript text up to the first speaker marker."""
    first = MARKER_RE.search(text)
    return text[: first.start()] if first else text


def transcript_date(text):
    """First valid ROC date appearing before the first speaker marker."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    for match in _ROC_DATE_RE.finditer(_preamble(text)):
        found = _checked_date(
            _digits(match.group(1)) + 1911,
            _digits(match.group(2)),
            _digits(match.group(3)))
        if found is not None:
            return found
    return None


def _split_name(name):
    match = re.match(SURNAME_PATTERN, name)
    return match.group(0), name[match.end():]


def _parsed_markers(text):
    """Marker matches in order, each parsed into a speaker description."""
    parsed = []
    for match in MARKER_RE.finditer(text):
        entry = {"start": match.start(), "end": match.end()}
        if match.group("csur") is not None:
            entry["kind"] = "councilor"
            entry["label"] = (match.group("csur") + "議員"
                              + match.group("cgiven"))
        elif match.group("bagency") is not None:
            sur, given = _split_name(match.group("bname"))
            entry.update(kind="official", agency=match.group("bagency"),
                         sur=sur, title=match.group("btitle"), given=given,
                         label=_MARKER_TAIL_RE.sub("", match.group(0)))
        elif match.group("asur") is not None:
            entry.update(kind="official", agency=match.group("aagency"),
                         sur=match.group("asur"), title=match.group("atitle"),
                         given=match.group("agiven"),
                         label=_MARKER_TAIL_RE.sub("", match.group(0)))
        else:
            entry["kind"] = "chair"
            entry["label"] = "主席"
        parsed.append(entry)
    return parsed


def _is_police(entry, squashed, officials):
    """A bare 姓氏＋局長＋名 marker is only police when the page itself ties
    it to the police bureau; other bureaus' chiefs look identical."""
    agency, sur, title, given = (
        entry["agency"], entry["sur"], entry["title"], entry["given"])
    name = sur + given
    if "警察" in agency:
        return True
    if title in ("分局長", "副分局長"):
        return True
    if title in ("局長", "副局長"):
        if ("警察局" + title + name in squashed
                or "警察局長" + name in squashed
                or "警察局" + sur + title + given in squashed):
            return True
        if ("警察局" + sur + title in squashed and not any(
                other is not entry and other["sur"] == sur
                and other["title"] == title and other["given"] != given
                for other in officials)):
            return True
    if title == "局長" and name in NTP_POLICE_CHIEFS:
        return True
    return False


def paragraphs(text):
    """txg_qa-shaped turns: [{"ordinal", "speaker", "content"}]."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    parsed = _parsed_markers(text)
    squashed = "".join(text.split())
    officials = [entry for entry in parsed if entry["kind"] == "official"]
    turns = []
    for index, entry in enumerate(parsed):
        if entry["kind"] == "official" and _is_police(
                entry, squashed, officials):
            label = ("警察局" + entry["sur"] + entry["title"]
                     + entry["given"])
        else:
            label = entry["label"]
        end = (parsed[index + 1]["start"] if index + 1 < len(parsed)
               else len(text))
        turns.append({"ordinal": index, "speaker": label,
                      "content": text[entry["end"]:end].strip()})
    return turns


def meeting_qa_records(text, agenda_id, event_date, session_label,
                       meeting_type, retracted=None):
    """Loader-ready council_qa records for one ViewRecord transcript."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    if (not isinstance(agenda_id, str)
            or not GUID_RE.fullmatch(agenda_id)):
        raise ValueError("agenda_id must be a GUID str")
    agenda_id = agenda_id.lower()
    if not isinstance(event_date, str):
        raise ValueError("event_date must be a str")
    try:
        if date.fromisoformat(event_date).isoformat() != event_date:
            raise ValueError
    except ValueError:
        raise ValueError("event_date must be YYYY-MM-DD") from None
    for key, value in (("session_label", session_label),
                       ("meeting_type", meeting_type)):
        if value is not None and not isinstance(value, str):
            raise ValueError(key + " must be a str or None")
    if retracted is not None and not isinstance(retracted, list):
        raise ValueError("retracted must be a list or None")
    labels = [value.strip() for value in (session_label, meeting_type)
              if isinstance(value, str) and value.strip()]
    case_number = " ".join(labels) or None
    official_url = (NTPBOOK_BASE + "/Home/BookAgenda/ViewRecord?cBookAgendaID="
                    + agenda_id)

    turns = paragraphs(text)
    dropped = []
    exchanges = (pair_police_exchanges(turns, dropped=dropped)
                 + topic_exchanges(turns) + unanswered_questions(turns))
    records = []
    seen = set()
    for item in exchanges:
        external_id = ("ntp-mtg:" + agenda_id + ":"
                       + str(item["question_ordinal"]))
        if "topic" in item:
            external_id += ":" + item["topic"]
        if external_id in seen:
            continue
        seen.add(external_id)
        councilor = item["councilor"].strip()
        question = excerpt_clean(item["question_excerpt"])
        unanswered = item.get("unanswered", False)
        answer = ("" if unanswered
                  else excerpt_clean(item["answer_excerpt"]))
        if not councilor or not question or (
                unanswered is not True and not answer):
            continue
        records.append({
            "kind": "council_qa",
            "external_id": external_id,
            "title": councilor + "議員問警察局：" + question,
            "case_number": case_number,
            "event_date": event_date,
            "proposer": councilor,
            "authority": item["answerer"].strip() or "警察局",
            "outcome": None if unanswered else answer,
            "official_url": official_url,
        })
    if isinstance(retracted, list):
        used = {record["external_id"] for record in records}
        for index in dropped:
            external_id = "ntp-mtg:" + agenda_id + ":" + str(index)
            if external_id not in used and external_id not in retracted:
                retracted.append(external_id)
    kept = []
    for record in records:
        if is_mismatched_pair(record["title"], record["outcome"]):
            if (isinstance(retracted, list)
                    and record["external_id"] not in retracted):
                retracted.append(record["external_id"])
        else:
            kept.append(record)
    return kept
