"""Parse Taipei council 警政衛生部門質詢 oral transcripts into councilor/police Q&A."""
from datetime import date
import html
import re
from urllib.parse import parse_qs, quote, unquote, urljoin, urlsplit

from national.ntp_annex import LINK_RE, TAG_RE
from national.ntp_record import extra_topic_exchanges, transcript_date
from national.qa_shared import (SURNAME_PATTERN, excerpt_clean,
                              merge_qa_turns, unify_ideographs)

TCC_BASE = "https://www.tcc.gov.tw"
FILE_BASE = "https://obasfront.tcc.gov.tw"
# Start of the 14th council term.
START_DATE = "2022-12-25"
# Start of the 13th council term.
OLDER_START_DATE = "2018-12-25"
# Start of the 12th council term.
TWELFTH_START_DATE = "2014-12-25"

_DETAIL_PATH_RE = re.compile(r"/MeetingMinutesDetail\.aspx$", re.IGNORECASE)
_SN_RE = re.compile(r"(?:[0-9A-Fa-f]{16}|[0-9A-Fa-f]{32})")
_TR_RE = re.compile(r"<tr\b[^>]*>.*?</tr\s*>", re.IGNORECASE | re.DOTALL)
_TD_RE = re.compile(r"<td\b[^>]*>(.*?)</td\s*>", re.IGNORECASE | re.DOTALL)
_ROW_DATE_RE = re.compile(
    r"(?<![0-9])(\d{1,4})\s*[-/.]\s*(\d{1,2})\s*[-/.]\s*(\d{1,2})(?![0-9])")
_DOWNLOAD_PATH = "/Agenda/DownloadFile.aspx"

_GIVEN = r"[一-鿿]{1,3}"
_TITLES = ("議員", "議長", "副議長", "市長", "副市長", "秘書長", "局長",
           "副局長", "分局長", "副分局長", "大隊長", "副大隊長", "隊長",
           "處長", "主任", "主任秘書", "科長", "股長", "所長", "院長",
           "執行長", "主委", "主任委員", "督察長", "專門委員", "參議",
           "組長", "區長", "副區長", "技正")
_TITLE_RE = "|".join(sorted(_TITLES, key=len, reverse=True))
# A speaker label fills the start of a line and ends with a colon: either
# 主席 (optionally with a parenthesized councilor name) or an optional
# agency prefix followed by surname + title + given name.
LABEL_RE = re.compile(
    r"^(?:主[ 　]*席(?:[(（][^\n:：]{0,40}[)）])?"
    r"|(?P<agency>[^\n:：]*?)(?P<sur>" + SURNAME_PATTERN + r")"
    r"(?P<title>" + _TITLE_RE + r")(?P<given>" + _GIVEN + r"))[：:]",
    re.MULTILINE)

_PAGE_LINE_RE = re.compile(
    r"^\s*(?:[-–—―─－\s]*[0-9０-９]+[-–—―─－\s]*|第\s*[0-9０-９]+\s*頁)\s*$")


def _squashed(html_fragment):
    return "".join(html.unescape(TAG_RE.sub("", html_fragment)).split())


def _row_iso(text):
    """ISO date of a y/m/d cell: a 1-3 digit year is the ROC calendar."""
    for match in _ROW_DATE_RE.finditer(text):
        year = int(match.group(1))
        if year < 1000:
            year += 1911
        try:
            return date(year, int(match.group(2)),
                        int(match.group(3))).isoformat()
        except ValueError:
            continue
    return None


def _detail_sn(parts):
    for name, values in parse_qs(parts.query).items():
        if name.lower() == "filegrpkindsn" and values:
            value = values[0].strip()
            return value if _SN_RE.fullmatch(value) else None
    return None


def list_meetings(page_html):
    """One dict per list row linking to MeetingMinutesDetail.aspx with a
    16- or 32-hex FileGrpKindSN: {"sn", "session", "name", "date",
    "detail_url"}."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    meetings = []
    seen = set()
    for row in _TR_RE.finditer(page_html):
        block = row.group(0)
        chosen = None
        for link in LINK_RE.finditer(block):
            href = html.unescape(html.unescape(link.group(2))).strip()
            url = urljoin(TCC_BASE + "/", href)
            parts = urlsplit(url)
            if parts.hostname != urlsplit(TCC_BASE).hostname:
                continue
            if not _DETAIL_PATH_RE.search(unquote(parts.path)):
                continue
            sn = _detail_sn(parts)
            if sn is None or sn.lower() in seen:
                continue
            chosen = (link, url, sn)
            break
        if chosen is None:
            continue
        link, url, sn = chosen
        seen.add(sn.lower())
        cells = [_squashed(cell) for cell in _TD_RE.findall(block)]
        date_iso = None
        for cell in reversed(cells[1:]):
            date_iso = _row_iso(cell)
            if date_iso is not None:
                break
        meetings.append({"sn": sn,
                         "session": cells[0] if cells else "",
                         "name": _squashed(link.group(3)),
                         "date": date_iso,
                         "detail_url": url})
    return meetings


def list_pdf_links(page_html):
    """{"url", "key"} per DownloadFile.aspx link whose decoded FileName ends
    in .pdf; key is the decoded name without the suffix."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    for match in LINK_RE.finditer(page_html):
        href = html.unescape(html.unescape(match.group(2))).strip()
        url = urljoin(FILE_BASE + "/", href)
        parts = urlsplit(url)
        if (parts.scheme + "://" + (parts.hostname or "")) != FILE_BASE:
            continue
        if unquote(parts.path) != _DOWNLOAD_PATH:
            continue
        file_name = None
        for pair in parts.query.split("&"):
            name, eq, value = pair.partition("=")
            if eq and name.lower() == "filename":
                file_name = unquote(value)
                break
        if not file_name or not file_name.lower().endswith(".pdf"):
            continue
        clean = quote(unquote(url), safe=":/?&=#")
        if clean in seen:
            continue
        seen.add(clean)
        results.append({"url": clean, "key": file_name[:-4]})
    return results


_LABEL_GROUP_RE = re.compile(r"第[0-9０-９零一二三四五六七八九十]+")


def meeting_label(name):
    """case_number label for a meeting row name: 警政衛生部門質詢 rows keep
    the fixed 警政衛生部門質詢 label, other 警政衛生 rows (專案報告,
    部門工作報告, 分組審查 committee meetings) are 警政衛生委員會,
    總質詢 rows are 市政總質詢, and any other name loses whitespace and
    its trailing 第…組-style group part (or falls back to 大會質詢 when
    nothing is left)."""
    if not name:
        return "警政衛生部門質詢"
    if "警政衛生" in name:
        return "警政衛生部門質詢" if "質詢" in name else "警政衛生委員會"
    if "總質詢" in name:
        return "市政總質詢"
    clean = "".join(str(name).split())
    match = _LABEL_GROUP_RE.search(clean)
    if match:
        clean = clean[:match.start()]
    return clean or "大會質詢"


def prepared_text(text):
    """Transcript text with compatibility ideographs unified and lines that
    hold only a page number (12 / - 12 - / 第 12 頁) dropped."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    return "\n".join(
        line for line in unify_ideographs(text).splitlines()
        if not _PAGE_LINE_RE.match(line))


def police_speaker_names(texts):
    """Bare speaker labels (e.g. 李局長西河) that an agency prefix containing
    警察局 introduces in any of the texts. A label another agency's prefix
    also introduces is left out: it cannot be proven police."""
    police = set()
    other = set()
    for text in texts:
        if not isinstance(text, str):
            raise ValueError("texts must hold str values")
        for match in LABEL_RE.finditer(text):
            if match.group("sur") is None:
                continue
            agency = match.group("agency") or ""
            if not agency:
                continue
            bare = (match.group("sur") + match.group("title")
                    + match.group("given"))
            if "警察局" in agency:
                police.add(bare)
            else:
                other.add(bare)
    return police - other


def oral_turns(text, police_names):
    """Split the transcript at speaker labels into merge_qa_turns turns."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    names = set(police_names or ())
    matches = list(LABEL_RE.finditer(text))
    turns = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[match.end():end]
        if match.group("sur") is None:
            turns.append({"key": ("other",), "speaker": "主席",
                          "text": body, "index": index})
            continue
        agency = match.group("agency") or ""
        title = match.group("title")
        bare = match.group("sur") + title + match.group("given")
        if "警察局" in agency or (not agency and bare in names):
            turns.append({"key": ("police", bare),
                          "speaker": "警察局" + bare,
                          "text": body, "index": index})
        elif title == "議員":
            name = match.group("sur") + match.group("given")
            turns.append({"key": ("councilor", name), "speaker": name,
                          "text": body, "index": index})
        else:
            turns.append({"key": ("other",), "speaker": agency + bare,
                          "text": body, "index": index})
    return turns


def oral_qa_records(meeting, parts):
    """council_qa records pairing councilor questions with police answers.

    meeting: {"session", "name", "date"}; parts: [{"url", "key", "text"}].
    Police speaker names are proven over ALL parts together: a later part
    often uses only the bare label another part introduced."""
    if not isinstance(meeting, dict):
        raise ValueError("meeting must be a dict")
    if not isinstance(parts, list):
        raise ValueError("parts must be a list")
    texts = [prepared_text(part["text"]) for part in parts]
    names = police_speaker_names(texts)
    case_number = ((meeting.get("session") or "")
                   + " " + meeting_label(meeting.get("name"))).strip()
    records = []
    used = set()
    for part, text in zip(parts, texts):
        pos = text.find("質詢日期")
        event_date = (transcript_date(text[pos:]) if pos >= 0 else None
                      ) or meeting.get("date")
        if not event_date:
            continue
        key = part["key"]
        url = part["url"]
        turns = oral_turns(text, names)
        main_runs = merge_qa_turns(turns, other_breaks=False, context=True)
        for run in main_runs:
            external_id = "tpe-oral:" + key + ":" + str(run["first_index"])
            question = excerpt_clean(run["question_text"])
            answer = excerpt_clean(run["answer_text"])
            if not question or not answer or external_id in used:
                continue
            used.add(external_id)
            records.append({
                "kind": "council_qa",
                "external_id": external_id,
                "title": run["councilor"].strip()
                         + "議員問警察局：" + question,
                "case_number": case_number,
                "event_date": event_date,
                "proposer": run["councilor"].strip(),
                "authority": run["answerer"],
                "outcome": answer,
                "official_url": url,
            })
        for item in extra_topic_exchanges(turns, main_runs):
            external_id = ("tpe-oral:" + key + ":"
                           + str(item["first_index"]) + ":" + item["topic"])
            question = excerpt_clean(item["question"])
            answer = excerpt_clean(item["answer"])
            if not question or not answer or external_id in used:
                continue
            used.add(external_id)
            records.append({
                "kind": "council_qa",
                "external_id": external_id,
                "title": item["councilor"].strip()
                         + "議員問警察局：" + question,
                "case_number": case_number,
                "event_date": event_date,
                "proposer": item["councilor"].strip(),
                "authority": item["answerer"],
                "outcome": answer,
                "official_url": url,
            })
    return records
