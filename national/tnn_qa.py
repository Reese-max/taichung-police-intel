"""Parse Tainan council proceedings page text into councilor Q / police A exchanges."""
import hashlib
import re
from datetime import date
from urllib.parse import urlsplit

from national.qa_shared import excerpt_clean, merge_qa_turns

TNN_QA_CASE_NUMBER = "臺南市議會議事錄"

_POLICE = r"(?P<police>警察局[一-鿿]{0,8}?(?:副局長|局長|分局長|大隊長|隊長|科長|主任)[一-鿿]{1,3})"
_COUNCILOR = r"(?P<sur>[一-鿿])議員(?P<given>[一-鿿]{1,3})"
_OTHER = r"(?P<other>[一-鿿]{1,12})"

MARKER_RE = re.compile(
    r"^[ 　\t]*(?:" + _POLICE + r"|" + _COUNCILOR + r"|" + _OTHER + r")[:：]",
    re.MULTILINE,
)

MEETING_DATE_RE = re.compile(r"時[ 　\t]*間[ 　\t]*[:：][ 　\t]*中華民國[ 　\t]*(\d{2,3})[ 　\t]*年[ 　\t]*(\d{1,2})[ 　\t]*月[ 　\t]*(\d{1,2})[ 　\t]*日")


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


def parse_exchanges(text):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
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
    # answer in the proceedings), but a different councilor does. Runs whose
    # police answers are all non-substantive (<15 real chars) yield nothing.
    return [
        {
            "councilor": run["councilor"],
            "question_excerpt": excerpt_clean(run["question_text"]),
            "answerer": run["answerer"],
            "answer_excerpt": excerpt_clean(run["answer_text"]),
            "turn_index": run["first_index"],
        }
        for run in merge_qa_turns(turns, other_breaks=False)
    ]


def proceedings_qa_records(pages, url, event_date=None):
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
        for exchange in parse_exchanges(page_text):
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
    return records
