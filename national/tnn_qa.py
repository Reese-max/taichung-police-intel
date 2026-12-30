"""Parse Tainan council proceedings page text into councilor Q / police A exchanges."""
import hashlib
import re
from datetime import date
from urllib.parse import urlsplit

from national.qa_shared import (excerpt_clean, is_substantive,
                                merge_qa_turns, topic_conflict)

TNN_QA_CASE_NUMBER = "臺南市議會議事錄"

_POLICE = r"(?P<police>警察局[一-鿿]{0,8}?(?:副局長|局長|分局長|大隊長|隊長|科長|主任)[一-鿿]{1,3})"
_COUNCILOR = r"(?P<sur>[一-鿿])議員(?P<given>[一-鿿]{1,3})"
_OTHER = r"(?P<other>[一-鿿]{1,12})"

MARKER_RE = re.compile(
    r"^[ 　\t]*(?:" + _POLICE + r"|" + _COUNCILOR + r"|" + _OTHER + r")[:：]",
    re.MULTILINE,
)

MEETING_DATE_RE = re.compile(r"時[ 　\t]*間[ 　\t]*[:：][ 　\t]*中華民國[ 　\t]*(\d{2,3})[ 　\t]*年[ 　\t]*(\d{1,2})[ 　\t]*月[ 　\t]*(\d{1,2})[ 　\t]*日")

# Every Tainan proceedings page carries a running head: the meeting title plus
# a page number. The patterns below match whitespace-free text, so lines are
# squashed before matching — the PDF text layer may space every character
# (第 4 屆第 6 次). Numbers may be ASCII digits, full-width digits or Chinese
# numerals, common (〇一二…十百千) and financial (壹貳參…拾佰仟) forms alike.
_CN_NUM = ("〇零一二三四五六七八九十百千兩两万萬亿億廿卅卌"
           "壹貳參参肆伍陸柒捌玖拾佰仟")
_MEETING_NUM = r"[0-9０-９" + _CN_NUM + r"]+"
_PAGE_NUMBER = r"(?:[0-9０-９]{1,5}|[" + _CN_NUM + r"]{1,10})"
_DASH = r"[-‐‑‒–—―−－]"
_MEETING_TITLE = (
    r"(?:臺南市議會|台南市議會)?"
    r"第" + _MEETING_NUM + r"屆"
    r"第" + _MEETING_NUM + r"次"
    r"(?:定期大會|定期會|臨時會)"
    r"(?:議事錄|會議紀錄|會議記錄)?"
)
_TITLE_WITH_PAGE_RE = re.compile(
    r"(?:" + _PAGE_NUMBER + r")?" + _MEETING_TITLE + r"(?:" + _PAGE_NUMBER + r")?")
_PAGE_ONLY_RE = re.compile(
    r"(?:" + _DASH + r"*" + _PAGE_NUMBER + _DASH + r"*"
    r"|第" + _MEETING_NUM + r"頁)")
_FURNITURE_LINE_RE = re.compile(
    r"(?:" + _TITLE_WITH_PAGE_RE.pattern + r"|" + _PAGE_ONLY_RE.pattern + r")")
_SQUASH_RE = re.compile(r"\s+")


def strip_page_furniture(text):
    """Blank each line that holds only page furniture (the running title or a
    bare page number), keeping the newline so other lines stay where they are.
    A line with any other text is left exactly as it is, even one that mentions
    the meeting title inside a sentence."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    lines = text.split("\n")
    for index, line in enumerate(lines):
        squashed = _SQUASH_RE.sub("", line)
        if squashed and _FURNITURE_LINE_RE.fullmatch(squashed):
            lines[index] = ""
    return "\n".join(lines)


def is_page_furniture_answer(outcome):
    """True for a stored council_qa outcome that is only page furniture:
    the meeting title (with its adjacent page number) or a bare page number.
    Removing the title must leave nothing substantive, so a real answer that
    mentions the meeting title is kept."""
    if not isinstance(outcome, str) or not outcome.strip():
        return False
    squashed = _SQUASH_RE.sub("", outcome)
    if _PAGE_ONLY_RE.fullmatch(squashed):
        return True
    stripped = _TITLE_WITH_PAGE_RE.sub("", squashed)
    return stripped != squashed and not is_substantive(stripped)


def meeting_date(text):
    """ISO date of the last valid 時間：中華民國… line in text, else None."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    found = None
    for match in MEETING_DATE_RE.finditer(text):
        try:
            found = date(
                int(match.group(1)) + 1911,
                int(match.group(2)),
                int(match.group(3)),
            ).isoformat()
        except ValueError:
            continue
    return found


def parse_exchanges(text, dropped=None):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    # Furniture lines hold no colon, so marker order and turn_index — and the
    # external ids derived from them — are unchanged by the strip.
    text = strip_page_furniture(text)
    matches = list(MARKER_RE.finditer(text))
    turns = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[match.end():end]
        if match.group("police") is not None:
            turns.append({
                "key": ("police", match.group("police")),
                "speaker": match.group("police"),
                "text": body,
                "index": index,
            })
        elif match.group("sur") is not None:
            name = match.group("sur") + match.group("given")
            turns.append({
                "key": ("councilor", name),
                "speaker": name,
                "text": body,
                "index": index,
            })
        else:
            turns.append({
                "key": ("other",),
                "speaker": match.group("other"),
                "text": body,
                "index": index,
            })

    # Consecutive turns of one councilor merge into a single exchange; chairs
    # and other agencies do not end the run (they sit between question and
    # answer in the proceedings), but a different councilor does. A question
    # another bureau already answered is no longer used for a later police
    # reply: a substantive reply by another titled official followed by a
    # councilor turn bounds the search to turns after it. Runs whose
    # police answers are all non-substantive (<15 real chars) yield nothing.
    return [
        {
            "councilor": run["councilor"],
            "question_excerpt": excerpt_clean(run["question_text"]),
            "answerer": run["answerer"],
            "answer_excerpt": excerpt_clean(run["answer_text"]),
            "turn_index": run["first_index"],
        }
        for run in merge_qa_turns(turns, other_breaks=False, dropped=dropped)
    ]


def is_mismatched_pair(title, outcome):
    """True for a stored council_qa row whose question and answer excerpts are
    on different topics (a 警力 question stored with a 查緝毒品 reply)."""
    if not isinstance(title, str) or not isinstance(outcome, str):
        return False
    marker = "議員問警察局："
    if marker not in title:
        return False
    return topic_conflict(title.split(marker, 1)[1], outcome)


def proceedings_qa_records(pages, url, event_date=None, retracted=None):
    """Loader-ready council_qa records for one Tainan proceedings download."""
    valid = False
    if isinstance(url, str):
        try:
            parts = urlsplit(url)
        except ValueError:
            parts = None
        valid = (
            parts is not None
            and parts.scheme == "https"
            and parts.netloc == "www.tncc.gov.tw"
            and not parts.fragment
        )
    if not valid:
        raise ValueError(
            "url must be an https www.tncc.gov.tw link without a fragment"
        )
    if isinstance(pages, (str, bytes)):
        raise ValueError("pages must be an iterable of page text strings")
    try:
        pages = list(pages)
    except TypeError:
        raise ValueError("pages must be an iterable of page text strings") from None
    for page in pages:
        if not isinstance(page, str):
            raise ValueError("each page must be a str")
    if event_date is not None:
        valid_date = isinstance(event_date, str)
        if valid_date:
            try:
                valid_date = (
                    date.fromisoformat(event_date).isoformat() == event_date
                )
            except ValueError:
                valid_date = False
        if not valid_date:
            raise ValueError("event_date must be an ISO date str or None")

    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()
    records = []
    current = None
    for n, page_text in enumerate(pages, start=1):
        if event_date is None:
            found = meeting_date(page_text)
            if found is not None:
                current = found
        page_date = current if event_date is None else event_date
        dropped = []
        for exchange in parse_exchanges(page_text, dropped=dropped):
            councilor = exchange["councilor"].strip()
            question = exchange["question_excerpt"].strip()
            answer = exchange["answer_excerpt"].strip()
            answerer = exchange["answerer"].strip()
            if not councilor or not question or not answer:
                continue
            records.append(
                {
                    "kind": "council_qa",
                    "external_id": "tnn-qa:"
                    + url_hash
                    + ":"
                    + str(n)
                    + ":"
                    + str(exchange["turn_index"]),
                    "title": councilor + "議員問警察局：" + question,
                    "case_number": TNN_QA_CASE_NUMBER,
                    "event_date": page_date,
                    "proposer": councilor,
                    "authority": answerer or "警察局",
                    "outcome": answer,
                    "official_url": url + "#page=" + str(n),
                }
            )
        if isinstance(retracted, list):
            for index in dropped:
                retracted.append(
                    "tnn-qa:" + url_hash + ":" + str(n) + ":" + str(index))
    return records
