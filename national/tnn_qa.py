"""Parse Tainan council proceedings page text into councilor Q / police A exchanges."""
import hashlib
import re
from datetime import date
from urllib.parse import urlsplit

from national.ntp_record import extra_topic_exchanges
from national.qa_shared import (PROMISE_TOPICS, QA_TOPIC_GROUPS,
                                SURNAME_PATTERN, excerpt_clean,
                                is_mismatched_pair, is_substantive,
                                merge_qa_turns)

TNN_QA_CASE_NUMBER = "臺南市議會議事錄"

_POLICE = r"(?P<police>警察局[一-鿿]{0,8}?(?:副局長|局長|分局長|大隊長|隊長|科長|主任)[一-鿿]{1,3})"
_COUNCILOR = r"(?P<sur>" + SURNAME_PATTERN + r")議員(?P<given>[一-鿿]{1,3})"
_OTHER = r"(?P<other>[一-鿿]{1,12})"

MARKER_RE = re.compile(
    r"^[ 　\t]*(?:" + _POLICE + r"|" + _COUNCILOR + r"|" + _OTHER + r")[:：]",
    re.MULTILINE,
)

MEETING_DATE_RE = re.compile(r"時[ 　\t]*間[ 　\t]*[:：][ 　\t]*中華民國[ 　\t]*(\d{2,3})[ 　\t]*年[ 　\t]*(\d{1,2})[ 　\t]*月[ 　\t]*(\d{1,2})[ 　\t]*日")
FOLLOWING_PAGES = 3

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
_MEETING_TITLE_STEM = (
    r"(?:臺南市議會|台南市議會)?"
    r"第" + _MEETING_NUM + r"屆"
    r"第" + _MEETING_NUM + r"次"
    r"(?:定期大會|定期會|臨時會)"
)
_MEETING_TITLE = _MEETING_TITLE_STEM + r"(?:議事錄|會議紀錄|會議記錄)?"
_TITLE_WITH_PAGE_RE = re.compile(
    r"(?:" + _PAGE_NUMBER + r")?" + _MEETING_TITLE + r"(?:" + _PAGE_NUMBER + r")?")
_MEETING_TYPE = (r"(?:市政總質詢|發言紀錄|發言記錄|市政府業務報告及質詢|"
                 r"業務報告及質詢|業務報告|業務質詢|施政報告及質詢|"
                 r"施政報告|議案審議)")
_TYPED_TITLE_WITH_PAGE = (
    r"(?:" + _PAGE_NUMBER + _MEETING_TITLE_STEM + _MEETING_TYPE
    + r"|" + _MEETING_TITLE_STEM + _MEETING_TYPE + _PAGE_NUMBER + r")")
_PAGE_ONLY_RE = re.compile(
    r"(?:" + _DASH + r"*" + _PAGE_NUMBER + _DASH + r"*"
    r"|第" + _MEETING_NUM + r"頁)")
_FURNITURE_LINE_RE = re.compile(
    r"(?:" + _TITLE_WITH_PAGE_RE.pattern + r"|" + _TYPED_TITLE_WITH_PAGE
    + r"|" + _PAGE_ONLY_RE.pattern + r")")
_SQUASH_RE = re.compile(r"\s+")

# A typed running head is a whole line reading: an optional page number, the
# meeting title stem, the meeting type, an optional page number. The type is
# captured so it can be stored; 發言紀錄/發言記錄 lines carry no meeting type.
_HEADER_TYPE_RE = re.compile(
    r"(?:" + _PAGE_NUMBER + r")?" + _MEETING_TITLE_STEM
    + r"(" + _MEETING_TYPE + r")(?:" + _PAGE_NUMBER + r")?")
_IGNORED_HEADER_TYPES = frozenset(("發言紀錄", "發言記錄"))


def _header_types(text):
    """Distinct meeting types named by the page's running-head lines."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    types = set()
    for line in text.split("\n"):
        squashed = _SQUASH_RE.sub("", line)
        if not squashed:
            continue
        match = _HEADER_TYPE_RE.fullmatch(squashed)
        if match is not None and match.group(1) not in _IGNORED_HEADER_TYPES:
            types.add(match.group(1))
    return types


def page_header_type(text):
    """The meeting type printed in the page's running head, else None.

    A line only matches as a whole, so a sentence mentioning the meeting
    title does not count. A page whose heads name two or more different
    types returns None."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    types = _header_types(text)
    return next(iter(types)) if len(types) == 1 else None


def page_meeting_types(pages):
    """One meeting type (str or None) per page of the proceedings.

    A page keeps its own header type. An untyped page borrows the type of
    the nearest typed page within two pages on each side, but only when
    both neighbours carry the same type; a page mixing two different type
    headers is never filled in from its neighbours."""
    own = [_header_types(page) for page in pages]
    types = [next(iter(found)) if len(found) == 1 else None for found in own]
    result = []
    for index, found in enumerate(own):
        if found:
            result.append(types[index])
            continue
        before = next((types[j] for j in (index - 1, index - 2)
                       if 0 <= j and types[j] is not None), None)
        after = next((types[j] for j in (index + 1, index + 2)
                      if j < len(types) and types[j] is not None), None)
        result.append(before if before is not None and before == after else None)
    return result


_QA_CASE_NUMBER_TYPES = {
    "市政總質詢": TNN_QA_CASE_NUMBER + " 市政總質詢",
    "業務質詢": TNN_QA_CASE_NUMBER + " 業務質詢",
    "市政府業務報告及質詢": TNN_QA_CASE_NUMBER + " 業務質詢（市政府業務報告及質詢）",
    "業務報告及質詢": TNN_QA_CASE_NUMBER + " 業務質詢（業務報告及質詢）",
}


def qa_case_number(meeting_type):
    """case_number label for a page's meeting type; the bare label else."""
    return _QA_CASE_NUMBER_TYPES.get(meeting_type, TNN_QA_CASE_NUMBER)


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


def following_text(pages, page_number, limit=FOLLOWING_PAGES):
    """Return subsequent pages up to the next meeting or the page limit."""
    following = []
    for page in pages[page_number:page_number + limit]:
        if MEETING_DATE_RE.search(page):
            break
        following.append(strip_page_furniture(page))
    return "\n".join(following)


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


def _page_turns(text):
    """The MARKER_RE speaker turns of one proceedings page, in order.

    Furniture lines hold no colon, so marker order and turn_index — and the
    external ids derived from them — are unchanged by the strip."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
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
    return turns


def parse_exchanges(text, dropped=None, unpaired=None, context=False):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    turns = _page_turns(text)

    # Consecutive turns of one councilor merge into a single exchange; chairs
    # and other agencies do not end the run (they sit between question and
    # answer in the proceedings), but a different councilor does. A question
    # another bureau already answered is no longer used for a later police
    # reply: a substantive reply by another titled official followed by a
    # councilor turn bounds the search to turns after it. Runs whose
    # police answers are all non-substantive (<15 real chars) yield nothing.
    unpaired_runs = []
    runs = merge_qa_turns(turns, other_breaks=False, dropped=dropped,
                          unpaired=unpaired_runs, context=context)
    if isinstance(unpaired, list):
        unpaired.extend({"councilor": run["councilor"],
                         "question_excerpt": excerpt_clean(run["question_text"]),
                         "turn_index": run["first_index"]} for run in unpaired_runs)
    return [
        {
            "councilor": run["councilor"],
            "question_excerpt": excerpt_clean(run["question_text"]),
            "answerer": run["answerer"],
            "answer_excerpt": excerpt_clean(run["answer_text"]),
            "turn_index": run["first_index"],
        }
        for run in runs
    ]


def proceedings_qa_records(pages, url, event_date=None, retracted=None):
    """Build page-anchored records, completing replies and pairing page breaks.

    After a page's main and unanswered records, one extra record is stored per
    additional police topic the councilor raises on that page, its external id
    carrying the topic label. A topic already stored for the same councilor and
    meeting date is never stored again, so a questioning running over several
    pages still yields each topic only once."""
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

    meeting_types = page_meeting_types(pages)
    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()
    records = []
    stored_topics = {}
    current = None
    for n, page_text in enumerate(pages, start=1):
        if event_date is None:
            found = meeting_date(page_text)
            if found is not None:
                current = found
        page_date = current if event_date is None else event_date
        dropped = []
        unpaired = []
        page_start = len(records)
        own = strip_page_furniture(page_text)
        after = following_text(pages, n)
        own_marks = list(MARKER_RE.finditer(own))
        page_input = own
        if own_marks and own_marks[-1].group("police") is not None:
            tail = own[own_marks[-1].end():].rstrip()
            if not tail or tail[-1] not in "。！？!?」":
                next_marker = MARKER_RE.search(after)
                page_input += "\n" + after[:next_marker.start() if next_marker else None]
        exchanges = parse_exchanges(page_input, dropped=dropped,
                                    unpaired=unpaired, context=True)

        combined = own + "\n" + after
        marks = list(MARKER_RE.finditer(combined))
        councilor_index = next((i for i in range(len(own_marks) - 1, -1, -1)
                               if own_marks[i].group("sur") is not None), None)
        if councilor_index is not None:
            question_mark = marks[councilor_index]
            next_index = councilor_index + 1
            question_end = marks[next_index].start() if next_index < len(marks) else len(combined)
            question_text = combined[question_mark.end():question_end]
            qualifies = is_substantive(question_text) or any(
                mark in question_text for mark in "？?嗎呢")
            while qualifies and next_index < len(marks):
                marker = marks[next_index]
                if marker.group("police") is not None:
                    if marker.start() >= len(own) + 1:
                        end = (marks[next_index + 1].start()
                               if next_index + 1 < len(marks) else len(combined))
                        cross_unpaired = []
                        cross_page = parse_exchanges(combined[question_mark.start():end],
                                                     unpaired=cross_unpaired,
                                                     context=True)
                        if cross_page:
                            cross_page[0]["turn_index"] = councilor_index
                            exchanges.append(cross_page[0])
                        else:
                            for item in cross_unpaired:
                                item["turn_index"] = councilor_index
                                unpaired.append(item)
                            if isinstance(retracted, list):
                                dropped.append(councilor_index)
                    break
                speaker = marker.group("other") or ""
                end = (marks[next_index + 1].start()
                       if next_index + 1 < len(marks) else len(combined))
                if not ((speaker.startswith("主席") or "議長" in speaker)
                        and len(_SQUASH_RE.sub("", combined[marker.end():end])) <= 40):
                    break
                next_index += 1

        for exchange in exchanges:
            councilor = exchange["councilor"].strip()
            question = exchange["question_excerpt"].strip()
            answer = exchange["answer_excerpt"].strip()
            answerer = exchange["answerer"].strip()
            if not councilor or not question or not answer or is_page_furniture_answer(answer):
                continue
            external_id = "tnn-qa:" + url_hash + ":" + str(n) + ":" + str(exchange["turn_index"])
            if any(record["external_id"] == external_id for record in records[page_start:]):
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
                    "case_number": qa_case_number(meeting_types[n - 1]),
                    "event_date": page_date,
                    "proposer": councilor,
                    "authority": answerer or "警察局",
                    "outcome": answer,
                    "official_url": url + "#page=" + str(n),
                }
            )
            covered = stored_topics.setdefault((councilor, page_date), set())
            covered.update(
                group[0] for group in QA_TOPIC_GROUPS
                if any(term in question or term in answer for term in group))
        used = {record["external_id"] for record in records[page_start:]}
        for item in unpaired:
            external_id = "tnn-qa:" + url_hash + ":" + str(n) + ":" + str(item["turn_index"])
            if external_id in used:
                continue
            councilor = item["councilor"].strip()
            question = item["question_excerpt"].strip()
            if not councilor or not question:
                continue
            records.append({"kind": "council_qa", "external_id": external_id,
                            "title": councilor + "議員問警察局：" + question,
                            "case_number": qa_case_number(meeting_types[n - 1]),
                            "event_date": page_date,
                            "proposer": councilor, "authority": "警察局", "outcome": None,
                            "official_url": url + "#page=" + str(n)})
            used.add(external_id)
        turns = _page_turns(page_input)
        main_runs = merge_qa_turns(turns, other_breaks=False, context=True)
        for item in extra_topic_exchanges(turns, main_runs):
            councilor = item["councilor"].strip()
            question = item["question"].strip()
            answer = item["answer"].strip()
            answerer = item["answerer"].strip()
            if (not councilor or not question or not answer
                    or is_page_furniture_answer(answer)):
                continue
            external_id = ("tnn-qa:" + url_hash + ":" + str(n) + ":"
                           + str(item["first_index"]) + ":" + item["topic"])
            if external_id in used:
                continue
            covered = stored_topics.setdefault((councilor, page_date), set())
            if item["topic"] not in PROMISE_TOPICS and item["topic"] in covered:
                continue
            records.append({"kind": "council_qa", "external_id": external_id,
                            "title": councilor + "議員問警察局：" + question,
                            "case_number": qa_case_number(meeting_types[n - 1]),
                            "event_date": page_date,
                            "proposer": councilor,
                            "authority": answerer or "警察局", "outcome": answer,
                            "official_url": url + "#page=" + str(n)})
            used.add(external_id)
            if item["topic"] not in PROMISE_TOPICS:
                covered.add(item["topic"])
        if isinstance(retracted, list):
            for index in dropped:
                external_id = "tnn-qa:" + url_hash + ":" + str(n) + ":" + str(index)
                if external_id not in used:
                    retracted.append(external_id)
    return records
