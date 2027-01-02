"""Parse Taoyuan council police work-report text into councilor Q / police A exchanges."""
import hashlib
import html
import re
from bisect import bisect_right
from datetime import date
from urllib.parse import quote, urljoin, urlsplit, unquote

from national.followup import followup_terms
from national.qa_shared import (
    EXCERPT_LIMIT,
    SURNAME_PATTERN,
    clean_cjk_spaces,
    excerpt,
    excerpt_clean,
    is_other_answer,
    merge_qa_turns,
    promise_qa_turns,
    topic_conflict,
    topic_qa_turns,
    unify_ideographs,
)

TYCC_BASE = "https://www.tycc.gov.tw"
TAO_QA_CASE_NUMBER = "警察局工作報告及說明"
TAO_GI_QA_CASE_NUMBER = "市政總質詢"

DATE_RE = re.compile(r"[（(]\s*(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*[）)]")
MARKER_RE = re.compile(
    r"(?:^|(?<=[。！？；」]))[ 　\t]*"
    r"(?:(?P<sur>" + SURNAME_PATTERN + r")議員(?P<given>[一-鿿]{1,3})問[:：]"
    r"|再問[:：]"
    r"|(?P<label>(?:[一-鿿]{0,8}"
    r"|(?:桃園市政府|桃園市)?[一-鿿]{2,5}[局處會][一-鿿]{0,16})"
    r"(?:主任秘書|專門委員|督察長|局長|隊長|科長|組長|股長|主任|所長))答[:：])",
    re.MULTILINE,
)
# 市政總質詢 marker set: every bureau answer is a turn boundary so police
# replies can be told apart from the 市長/處長/其他局處 turns around them.
# Speaker names may hold CJK compatibility ideographs (黎/劉/李 in 第1屆
# session volumes are U+F900 block), which the surname and label classes
# therefore accept alongside 一-鿿.
GI_MARKER_RE = re.compile(
    r"(?:^|(?<=[。！？；」]))[ 　\t]*"
    r"(?:(?P<sur>" + SURNAME_PATTERN + r"|[豈-﫿])議員"
    r"(?P<given>[一-鿿豈-﫿]{1,3})問[:：]"
    r"|再問[:：]"
    r"|(?P<label>(?:[一-鿿豈-﫿]{0,8}"
    r"|(?:桃園市政府|桃園市)?[一-鿿豈-﫿]{2,5}[局處會][一-鿿豈-﫿]{0,16})"
    r"(?:主任委員|主任秘書|專門委員|秘書長|執行長|督察長|市長|局長|處長|隊長|科長|組長|股長|主委|主任|所長))答[:：])",
    re.MULTILINE,
)


def report_date(text):
    match = DATE_RE.search(text)
    if not match:
        return None
    year, month, day = (int(group) for group in match.groups())
    try:
        return date(year + 1911, month, day).isoformat()
    except ValueError:
        return None


def regular_session_on(event_date):
    """(term, session) of the regular session `event_date` sits in, else None.

    Taoyuan holds two regular sessions a year — the March-to-July sitting is
    the odd one and the August-to-November sitting, plus December 1-24, is
    the even one — so a four-year term has eight, the same pattern
    VOLUME_SESSIONS and OLDER_VOLUME_SESSIONS record. Days outside a sitting
    (January, February, December 25 onward, where a new term opens on 12-25)
    and anything that is not a valid ISO date string return None."""
    if not isinstance(event_date, str):
        return None
    try:
        day = date.fromisoformat(event_date)
    except ValueError:
        return None
    if day.isoformat() != event_date or day.year < 2015:
        return None
    term = (day.year - 2015) // 4 + 1
    offset = (day.year - 2015) % 4
    if 3 <= day.month <= 7:
        return term, offset * 2 + 1
    if 8 <= day.month <= 11 or (day.month == 12 and day.day <= 24):
        return term, offset * 2 + 2
    return None


def _session_case_number(base, event_date, url):
    """`第{term}屆第{session}次定期會 {base}` for a dated daily-PDF record.

    `base` is kept when the date falls outside a regular sitting, and when
    the PDF's own file name says 臨時會/臨時大會 — those meetings are not
    part of the numbered regular sessions."""
    found = regular_session_on(event_date)
    if found is None:
        return base
    filename = ""
    if isinstance(url, str):
        try:
            filename = unquote(urlsplit(url).path.rsplit("/", 1)[-1])
        except ValueError:
            filename = ""
    if "臨時會" in filename or "臨時大會" in filename:
        return base
    return f"第{found[0]}屆第{found[1]}次定期會 {base}"


def _report_turns(text):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    matches = list(MARKER_RE.finditer(text))
    turns = []
    councilor = None
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[match.end() : end]
        if match.group("sur") is not None:
            councilor = match.group("sur") + match.group("given")
            turns.append({
                "key": ("councilor", councilor),
                "speaker": councilor,
                "text": body,
                "index": index,
            })
        elif match.group("label") is not None:
            turns.append({
                "key": ("police", match.group("label")),
                "speaker": match.group("label"),
                "text": body,
                "index": index,
            })
        elif councilor is not None:
            turns.append({
                "key": ("councilor", councilor),
                "speaker": councilor,
                "text": body,
                "index": index,
            })
        else:
            turns.append({
                "key": ("other",),
                "speaker": "",
                "text": body,
                "index": index,
            })
    return turns


def _pairs(text, dropped=None, unpaired=None, context=False):
    turns = _report_turns(text)
    unpaired_runs = []
    runs = merge_qa_turns(turns, dropped=dropped, unpaired=unpaired_runs,
                          context=context)
    _collect_unpaired(unpaired, unpaired_runs)

    # Consecutive turns of one councilor merge into a single exchange; runs
    # whose police answers are all non-substantive (<15 real chars) yield none.
    return [
        (
            {
                "councilor": run["councilor"],
                "question_excerpt": excerpt_clean(run["question_text"]),
                "answerer": run["answerer"],
                "answer_excerpt": excerpt_clean(run["answer_text"]),
                "turn_index": run["first_index"],
            },
            run["answer_text"],
        )
        for run in runs
    ]


def _collect_unpaired(unpaired, runs):
    if isinstance(unpaired, list):
        unpaired.extend({"councilor": run["councilor"],
                         "question_excerpt": excerpt_clean(run["question_text"]),
                         "turn_index": run["first_index"]} for run in runs)


def parse_exchanges(text, dropped=None, unpaired=None, context=False):
    return [exchange for exchange, _ in _pairs(
        text, dropped=dropped, unpaired=unpaired, context=context)]


def _is_police_label(label):
    """True when an answerer label is a police speaker.

    Any label containing 警 (許警察局長, 警察局刑事警察大隊大隊長), a
    派出所/分駐所 head (內壢派出所所長), or a plain <區>分局長 counts — but
    a 分局長 of another agency's branch does not (地方稅務局中壢分局長,
    or one whose label names 健保/消防/工程/檢疫)."""
    return ("警" in label
            or "派出所" in label or "分駐所" in label
            or (label.endswith("分局長") and not any(
                word in label
                for word in ("稅", "健保", "消防", "工程", "檢疫"))))


def _police_turns(text, label_test):
    """GI_MARKER_RE turns where an answer turn is a police turn only when
    `label_test` says so; `other` turns directly before a police turn are
    dropped (the official handed the question to the police). When the
    dropped group is a real other-bureau answer (is_other_answer), every
    police turn up to the next councilor turn is flagged with
    "after_other": True so merge_qa_turns re-checks that the paired
    question was actually addressed to the police — dropped groups in
    between (a mayor's handoff, another bureau answering again) do not
    stop the flagging. Turn `index` values do not change."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    matches = list(GI_MARKER_RE.finditer(text))
    turns = []
    councilor = None
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[match.end() : end]
        if match.group("sur") is not None:
            councilor = match.group("sur") + match.group("given")
            turns.append({
                "key": ("councilor", councilor),
                "speaker": councilor,
                "text": body,
                "index": index,
            })
        elif match.group("label") is not None:
            label = match.group("label")
            turns.append({
                "key": ("police", label) if label_test(label) else ("other",),
                "speaker": label,
                "text": body,
                "index": index,
            })
        elif councilor is not None:
            turns.append({
                "key": ("councilor", councilor),
                "speaker": councilor,
                "text": body,
                "index": index,
            })
        else:
            turns.append({
                "key": ("other",),
                "speaker": "",
                "text": body,
                "index": index,
            })

    kept = []
    index = 0
    after_other = False
    while index < len(turns):
        role = turns[index]["key"][0]
        if role == "other":
            end = index
            while end < len(turns) and turns[end]["key"][0] == "other":
                end += 1
            if end >= len(turns) or turns[end]["key"][0] != "police":
                kept.extend(turns[index:end])
            elif is_other_answer(turns[index:end]):
                after_other = True
            index = end
            continue
        if role == "councilor":
            after_other = False
        elif after_other:
            turns[index]["after_other"] = True
        kept.append(turns[index])
        index += 1
    return kept


def _police_segments(text, *, unpaired=None, label_test=_is_police_label,
                     context=False):
    """Exchange dicts (same keys as parse_exchanges) for 市政總質詢 text,
    where one councilor questions many bureaus in a row: only answer turns
    whose label passes `label_test` count as replies, and every other
    bureau's answer ends the run — unless a police reply follows it
    directly, which means the official handed the question to the police
    (請警察局長說明)."""
    kept = _police_turns(text, label_test)
    unpaired_runs = []
    runs = merge_qa_turns(kept, unpaired=unpaired_runs, context=context)
    _collect_unpaired(unpaired, unpaired_runs)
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


def followup_exchanges(text):
    return [
        {**exchange, "followup_terms": terms}
        for exchange, body in _pairs(text)
        if (terms := followup_terms(body))
    ]


def _topic_exchanges(turns):
    """Extra exchanges per additional police topic, plus up to two promise
    items quoting a still-open promise to report back.

    `topic_qa_turns`/`promise_qa_turns` see copies whose text has CJK
    line-wrap spaces removed (PDF line breaks split words such as 監視\n器);
    the input turns are never mutated. Items whose councilor, question or
    answer is blank, or whose question and answer are on different topics,
    are dropped."""
    copies = [
        {**turn, "text": clean_cjk_spaces(" ".join(turn["text"].split()))}
        for turn in turns
    ]
    items = []
    topics = list(topic_qa_turns(copies))
    shown = [
        (run["answer_index"], excerpt_clean(run["answer_text"]))
        for run in merge_qa_turns(copies)
    ] + [(item["answer_index"], item["answer_text"]) for item in topics]
    for run in topics + promise_qa_turns(copies, shown):
        question = excerpt_clean(run["question_text"])
        answer = excerpt_clean(run["answer_text"])
        if (not run["councilor"].strip() or not question.strip()
                or not answer.strip()
                or topic_conflict(question, answer)):
            continue
        items.append({
            "councilor": run["councilor"],
            "question_excerpt": question,
            "answerer": run["answerer"],
            "answer_excerpt": answer,
            "turn_index": run["first_index"],
            "answer_index": run["answer_index"],
            "topic": run["topic"],
        })
    return items


def _topic_record(item, external_id, case_number, event_date, url):
    councilor = item["councilor"].strip()
    return {
        "kind": "council_qa",
        "external_id": external_id,
        "title": councilor + "議員問警察局：" + item["question_excerpt"].strip(),
        "case_number": case_number,
        "event_date": event_date,
        "proposer": councilor,
        "authority": item["answerer"].strip() or "警察局",
        "outcome": item["answer_excerpt"].strip(),
        "official_url": url,
    }


def _append_topics(records, items, prefix, case_number, event_date, url,
                   answerer_test):
    used = {record["external_id"] for record in records}
    for item in items:
        if not answerer_test(item["answerer"].strip()):
            continue
        external_id = prefix + str(item["turn_index"]) + ":" + item["topic"]
        if external_id in used:
            continue
        records.append(
            _topic_record(item, external_id, case_number, event_date, url))
        used.add(external_id)


def _check_tycc_pdf_url(url):
    valid = False
    if isinstance(url, str):
        try:
            parts = urlsplit(url)
        except ValueError:
            parts = None
        valid = (
            parts is not None
            and parts.scheme == "https"
            and parts.netloc == "www.tycc.gov.tw"
            and not parts.query
            and not parts.fragment
            and unquote(parts.path).startswith("/upload/41/")
            and parts.path.lower().endswith(".pdf")
        )
    if not valid:
        raise ValueError("url must be a tycc.gov.tw /upload/41/ PDF link")


def is_joint_report(url):
    if not isinstance(url, str):
        return False
    try:
        filename = unquote(urlsplit(url).path.rsplit("/", 1)[-1])
    except ValueError:
        return False
    if "工作報告" not in filename:
        return False
    agencies = re.split(r"[：:]", filename.split("工作報告", 1)[0])[-1]
    pieces = [piece.strip() for piece in re.split(r"[、，,及與和]", agencies) if piece.strip()]
    return any("警察" in piece for piece in pieces) and any(
        "警察" not in piece for piece in pieces
    )


def _retract_unused_questions(text, prefix, records, retracted):
    if not isinstance(retracted, list):
        return
    used = {record["external_id"] for record in records}
    asked = {
        index
        for pattern in (MARKER_RE, GI_MARKER_RE)
        for index, match in enumerate(pattern.finditer(text))
        if match.group("label") is None
    }
    for index in sorted(asked):
        candidate = prefix + str(index)
        if candidate not in used and candidate not in retracted:
            retracted.append(candidate)


def _append_unpaired(records, items, prefix, case_number, event_date, url):
    used = {record["external_id"] for record in records}
    for item in items:
        external_id = prefix + str(item["turn_index"])
        councilor = item["councilor"].strip()
        question = item["question_excerpt"].strip()
        if external_id in used or not councilor or not question:
            continue
        records.append({"kind": "council_qa", "external_id": external_id,
                        "title": councilor + "議員問警察局：" + question,
                        "case_number": case_number, "event_date": event_date,
                        "proposer": councilor, "authority": "警察局", "outcome": None,
                        "official_url": url})
        used.add(external_id)


def report_qa_records(text, url, retracted=None):
    """Loader-ready council_qa records for one Taoyuan police work-report PDF.

    When `retracted` is a list it receives the external id of every run whose
    question and reply could not be paired on-topic and of every skipped
    exchange, so stored rows from earlier parses are withdrawn on re-read."""
    _check_tycc_pdf_url(url)
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    text = unify_ideographs(text)
    event_date = report_date(text)
    case_number = _session_case_number(TAO_QA_CASE_NUMBER, event_date, url)
    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()
    prefix = "tao-qa:" + url_hash + ":"
    dropped = []
    records = []
    joint = is_joint_report(url)
    unpaired = []
    exchanges = (_police_segments(text, label_test=_is_police_label, unpaired=unpaired,
                                  context=True) if joint
                 else parse_exchanges(text, dropped=dropped, unpaired=unpaired,
                                      context=True))
    topic_items = _topic_exchanges(
        _police_turns(text, _is_police_label) if joint
        else _report_turns(text))
    for exchange in exchanges:
        councilor = exchange["councilor"].strip()
        question = exchange["question_excerpt"].strip()
        answer = exchange["answer_excerpt"].strip()
        answerer = exchange["answerer"].strip()
        if not councilor or not question or not answer or (joint and not _is_police_label(answerer)):
            dropped.append(exchange["turn_index"])
            continue
        records.append(
            {
                "kind": "council_qa",
                "external_id": prefix + str(exchange["turn_index"]),
                "title": councilor + "議員問警察局：" + question,
                "case_number": case_number,
                "event_date": event_date,
                "proposer": councilor,
                "authority": answerer or "警察局",
                "outcome": answer,
                "official_url": url,
            }
        )
    _append_unpaired(records, unpaired, prefix, case_number, event_date, url)
    _append_topics(records, topic_items, prefix, case_number,
                   event_date, url,
                   _is_police_label if joint else lambda answerer: True)
    if joint:
        _retract_unused_questions(text, prefix, records, retracted)
    elif isinstance(retracted, list):
        used = {record["external_id"] for record in records}
        retracted.extend(prefix + str(index) for index in dropped
                         if prefix + str(index) not in used)
    return records


def interpellation_qa_records(text, url, retracted=None):
    """Loader-ready council_qa records holding only police answers from one
    Taoyuan 市政總質詢 PDF; excerpts are already capped at 120 chars by
    `excerpt`. Each councilor block paired with police replies yields one
    record; other bureaus' answers split runs but never join them, so a
    police answer survives a longer 市長/局處 reply to the same councilor.
    Record turn indexes can move when a run is split this way, so when
    `retracted` is a list it receives the external id of every
    councilor/再問 marker position (under both MARKER_RE and GI_MARKER_RE
    numbering) that no returned record uses, withdrawing rows stored by
    earlier parses."""
    _check_tycc_pdf_url(url)
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    text = unify_ideographs(text)
    event_date = report_date(text)
    case_number = _session_case_number(TAO_GI_QA_CASE_NUMBER, event_date, url)
    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()
    prefix = "tao-gi-qa:" + url_hash + ":"
    records = []
    unpaired = []
    topic_items = _topic_exchanges(_police_turns(text, _is_police_label))
    for exchange in _police_segments(text, unpaired=unpaired, context=True):
        councilor = exchange["councilor"].strip()
        question = exchange["question_excerpt"].strip()
        answer = exchange["answer_excerpt"].strip()
        answerer = exchange["answerer"].strip()
        if not _is_police_label(answerer) or not councilor or not question or not answer:
            continue
        records.append(
            {
                "kind": "council_qa",
                "external_id": prefix + str(exchange["turn_index"]),
                "title": councilor + "議員問警察局：" + question,
                "case_number": case_number,
                "event_date": event_date,
                "proposer": councilor,
                "authority": answerer,
                "outcome": answer,
                "official_url": url,
            }
        )
    _append_unpaired(records, unpaired, prefix, case_number, event_date, url)
    _append_topics(records, topic_items, prefix, case_number,
                   event_date, url, _is_police_label)
    _retract_unused_questions(text, prefix, records, retracted)
    return records


def list_report_pdfs(page_html, base=TYCC_BASE):
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    hrefs = re.findall(r"href\s*=\s*[\"']([^\"']+)[\"']", page_html, re.IGNORECASE)
    results = []
    seen = set()
    for value in hrefs:
        value = html.unescape(value).strip()
        url = urljoin(base + "/TC/", value)
        parts = urlsplit(url)
        if parts.scheme + "://" + parts.netloc != base:
            continue
        path = unquote(parts.path)
        if not path.startswith("/upload/41/") or not path.lower().endswith(".pdf"):
            continue
        filename = unquote(path).rsplit("/", 1)[-1]
        stem = filename[:-4]
        digits, rest = re.match(r"^(\d*)(.*)$", stem).groups()
        title = rest.strip()
        uploaded_on = None
        if len(digits) >= 8:
            try:
                uploaded_on = date(
                    int(digits[:4]), int(digits[4:6]), int(digits[6:8])
                ).isoformat()
            except ValueError:
                uploaded_on = None
        if "警察局" in title:
            kind = "police_report"
        elif "市政總質詢" in title:
            kind = "general_interpellation"
        else:
            continue
        if url in seen:
            continue
        seen.add(url)
        results.append(
            {"title": title, "kind": kind, "uploaded_on": uploaded_on, "url": url}
        )
    return results


def report_pdf_records(items):
    """Catalog-only metadata records for source N-COUNCIL-TAO."""
    if isinstance(items, (str, bytes)):
        raise ValueError("items must be an iterable of dicts")
    try:
        items = list(items)
    except TypeError:
        raise ValueError("items must be an iterable of dicts") from None
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("each item must be a dict")
        if not isinstance(item.get("url"), str):
            raise ValueError("item url must be a str")
        if not isinstance(item.get("title"), str):
            raise ValueError("item title must be a str")
        if item.get("kind") not in ("police_report", "general_interpellation"):
            raise ValueError(
                "item kind must be police_report or general_interpellation"
            )
        if item.get("uploaded_on") is not None and not isinstance(
            item.get("uploaded_on"), str
        ):
            raise ValueError("item uploaded_on must be a str or None")
    records = []
    seen = set()
    for item in items:
        url = item["url"]
        if not url.startswith(TYCC_BASE + "/"):
            continue
        if not item["title"].strip():
            continue
        if url in seen:
            continue
        seen.add(url)
        event_date = None
        uploaded_on = item.get("uploaded_on")
        if isinstance(uploaded_on, str):
            try:
                if date.fromisoformat(uploaded_on).isoformat() == uploaded_on:
                    event_date = uploaded_on
            except ValueError:
                event_date = None
        records.append(
            {
                "kind": "council_transcript",
                "external_id": "tao-report:"
                + hashlib.sha256(url.encode("utf-8")).hexdigest(),
                "title": item["title"],
                "case_number": "警察局工作報告及說明"
                if item["kind"] == "police_report"
                else "市政總質詢",
                "event_date": event_date,
                "official_url": url,
            }
        )
    return records


# Session volumes on file.aspx?mid=44: (term, session) -> calendar year.
# Later sessions are covered by the mid=41 police PDFs already and would be
# stored twice, so they are deliberately left out.
VOLUME_SESSIONS = {(2, 7): 2022, (2, 8): 2022, (3, 1): 2023,
                   (3, 2): 2023, (3, 3): 2024}
# The earlier regular sessions on the same mid=44 list, in the same
# two-sessions-a-year pattern, taking police Q&A back to 2015.
OLDER_VOLUME_SESSIONS = {(1, 1): 2015, (1, 2): 2015, (1, 3): 2016,
                         (1, 4): 2016, (1, 5): 2017, (1, 6): 2017,
                         (1, 7): 2018, (1, 8): 2018, (2, 1): 2019,
                         (2, 2): 2019, (2, 3): 2020, (2, 4): 2020,
                         (2, 5): 2021, (2, 6): 2021}

_VOLUME_STEM_RE = re.compile(
    r"^壹、第\s*([0-9一二三四五六七八九十]+)\s*屆第\s*([0-9一二三四五六七八九十]+)\s*次定期會")
_VOLUME_CJK_NUM = {"一": 1, "二": 2, "三": 3, "四": 4, "五": 5,
                   "六": 6, "七": 7, "八": 8, "九": 9, "十": 10}
# 第1屆 volume text writes the ROC year with the compatibility ideograph
# 年 (U+F9A6) instead of 年.
_VOLUME_TAIL_DATE_RE = re.compile(
    r"[（(]([0-9]{2,3})[年年]([0-9]{1,2})月([0-9]{1,2})日[）)]$")
_VOLUME_TIME_DATE_RE = re.compile(
    r"^(?:會議)?時間：(?:中華)?民國([0-9]{2,3})[年年]([0-9]{1,2})月([0-9]{1,2})日")
_VOLUME_PAGE_ONLY_RE = re.compile(r"[．.]*[0-9]+[．.]*")

# mid=41 page number observed 2026-09-23 (第20次會議 report PDF): every page's first line is ` - 12 - `.
_PAGE_NUMBER_RE = re.compile(
    r"[．.\-–—－]*([0-9０-９]{1,4})[．.\-–—－]*"
    r"|第([0-9０-９]{1,4})頁(?:[，,]?共[0-9０-９]+頁)?"
    r"|([0-9０-９]{1,4})/[0-9０-９]+")


def strip_page_numbers(pages):
    """Copy of `pages` with printed page numbers blanked at page edges.

    A PDF's own page number sits on the first or last non-blank line of a
    page; when a reply or a question runs over a page break the number lands
    inside the stored excerpt and can be misread as a statistic. Only those
    two edge lines are candidates — lines in the middle are never touched —
    and only when the line, all whitespace removed, is completely one of the
    _PAGE_NUMBER_RE shapes (ASCII or full-width digits; the page number is
    the first number). A real figure wrapped onto an edge line is protected
    by the offset rule: a candidate is blanked only when its offset (page
    number minus the page's index in the list) is also found on another
    page, so a document's own numbering — one offset throughout — is
    stripped while a stray statistic, or a one-page document, is not."""
    if isinstance(pages, (str, bytes)):
        raise ValueError("pages must be a list of str")
    try:
        pages = list(pages)
    except TypeError:
        raise ValueError("pages must be a list of str") from None
    if any(not isinstance(page, str) for page in pages):
        raise ValueError("each page must be a str")
    candidates = []
    offsets = {}
    for index, page in enumerate(pages):
        lines = page.split("\n")
        non_blank = [i for i, line in enumerate(lines) if line.strip()]
        for i in {non_blank[0], non_blank[-1]} if non_blank else ():
            match = _PAGE_NUMBER_RE.fullmatch("".join(lines[i].split()))
            if match is None:
                continue
            number = int(next(g for g in match.groups() if g is not None))
            offset = number - index
            candidates.append((index, i, offset))
            offsets.setdefault(offset, set()).add(index)
    blank = {(index, i) for index, i, offset in candidates
             if len(offsets[offset]) >= 2}
    result = []
    for index, page in enumerate(pages):
        lines = page.split("\n")
        for i in range(len(lines)):
            if (index, i) in blank:
                lines[i] = ""
        result.append("\n".join(lines))
    return result


def _volume_number(text):
    """A session number written in Arabic or Chinese (1-10) numerals."""
    if text.isdigit():
        return int(text)
    return _VOLUME_CJK_NUM.get(text)


def list_session_volumes(page_html, sessions=None):
    """壹、第N屆第M次定期會 volume links of file.aspx?mid=44, in page order.

    Only /upload/44/ PDF or ZIP links on www.tycc.gov.tw whose (term,
    session) is in `sessions` — VOLUME_SESSIONS when None — are kept;
    貳、/參、 volumes, 臨時會 volumes, other hosts and duplicate URLs are
    dropped. 第2屆第5次定期會 is published only as a ZIP of the session's
    files, so both extensions count as the volume. The volume name is read
    from the file name and, on older pages whose file names are bare
    timestamps, from the link's title or text; term and session may be
    Arabic or Chinese numerals. Returned URLs are percent-encoded."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    wanted = VOLUME_SESSIONS if sessions is None else sessions
    results = []
    seen = set()
    for anchor in re.finditer(
            r"<a\b([^>]*)>(.*?)</a>", page_html, re.IGNORECASE | re.DOTALL):
        attrs, inner = anchor.group(1), anchor.group(2)
        href = re.search(r"(?<![-\w])href\s*=\s*[\"']([^\"']+)[\"']",
                         attrs, re.IGNORECASE)
        if href is None:
            continue
        value = html.unescape(href.group(1)).strip()
        url = urljoin(TYCC_BASE + "/TC/", value)
        parts = urlsplit(url)
        if parts.scheme + "://" + parts.netloc != TYCC_BASE:
            continue
        path = unquote(parts.path)
        if not path.startswith("/upload/44/") or \
                not path.lower().endswith((".pdf", ".zip")):
            continue
        filename = path.rsplit("/", 1)[-1]
        title = re.sub(r"^[0-9]+", "", filename)
        if title.lower().endswith((".pdf", ".zip")):
            title = title[:-4]
        match = _VOLUME_STEM_RE.match(title.strip())
        if match is None:
            title_attr = re.search(
                r"(?<![-\w])title\s*=\s*[\"']([^\"']*)[\"']", attrs,
                re.IGNORECASE)
            title = (html.unescape(title_attr.group(1)).strip()
                     if title_attr else "")
            if not title:
                title = html.unescape(
                    re.sub(r"<[^>]+>", "", inner)).strip()
            title = re.sub(r"^(?:pdf|zip)\s*", "", title,
                           flags=re.IGNORECASE).strip()
            match = _VOLUME_STEM_RE.match(title)
            if match is None:
                continue
        term = _volume_number(match.group(1))
        session = _volume_number(match.group(2))
        if term is None or session is None or (term, session) not in wanted:
            continue
        encoded = TYCC_BASE + quote(unquote(parts.path), safe="/")
        if encoded in seen:
            continue
        seen.add(encoded)
        results.append({"title": title.strip(), "term": term,
                        "session": session, "url": encoded})
    return results


def _check_tycc_volume_url(url):
    valid = False
    if isinstance(url, str):
        try:
            parts = urlsplit(url)
        except ValueError:
            parts = None
        valid = (
            parts is not None
            and parts.scheme == "https"
            and parts.netloc == "www.tycc.gov.tw"
            and not parts.query
            and not parts.fragment
            and unquote(parts.path).startswith("/upload/44/")
            and parts.path.lower().endswith((".pdf", ".zip"))
        )
    if not valid:
        raise ValueError(
            "url must be a tycc.gov.tw /upload/44/ PDF or ZIP link")


def _volume_heading_date(line, expected_year):
    """ROC date of a date-heading line, else None.

    With whitespace removed a heading is either a short sentence-free line
    ending in a parenthesised ROC date — （二十一）警察局（111年8月30日）,
    including a bare （111年8月17日） left when the bureau name wrapped to the
    previous line — or starts with 時間：/會議時間： followed by an optional
    中華 and 民國<y>年<m>月<d>日. An invalid date or a date of another year
    is not a heading."""
    squashed = "".join(line.split())
    if not squashed:
        return None
    match = _VOLUME_TIME_DATE_RE.match(squashed)
    if match is None and len(squashed) <= 60 and not any(
            mark in squashed for mark in "。？！?!"):
        match = _VOLUME_TAIL_DATE_RE.search(squashed)
    if match is None:
        return None
    roc_year, month, day = (int(group) for group in match.groups())
    if roc_year + 1911 != expected_year:
        return None
    try:
        return date(roc_year + 1911, month, day).isoformat()
    except ValueError:
        return None


def volume_qa_records(pages, url, term, session, retracted=None):
    """Loader-ready council_qa records for one mid=44 session volume.

    The volume text is split into sections at date heading lines and
    _police_segments runs per section, so a question never pairs with a
    reply of another sitting; only answerers _is_police_label accepts
    count. Text before the first heading yields records with event_date
    None. Each external_id is tao-vol-qa:<sha256 of url>:<n> where n is the question
    marker's position among all GI_MARKER_RE matches of the whole volume,
    and official_url carries the marker's 1-based #page. When `retracted`
    is a list it receives the ids of question markers no record uses."""
    _check_tycc_volume_url(url)
    if isinstance(pages, (str, bytes)):
        raise ValueError("pages must be a list of str")
    try:
        pages = list(pages)
    except TypeError:
        raise ValueError("pages must be a list of str") from None
    if any(not isinstance(page, str) for page in pages):
        raise ValueError("each page must be a str")
    pages = [unify_ideographs(page) for page in pages]
    expected_year = VOLUME_SESSIONS.get(
        (term, session), OLDER_VOLUME_SESSIONS.get((term, session)))
    if expected_year is None:
        raise ValueError(
            "(term, session) must be in VOLUME_SESSIONS or "
            "OLDER_VOLUME_SESSIONS")
    case_number = f"議事錄 第{term}屆第{session}次定期會"
    prefix = ("tao-vol-qa:"
              + hashlib.sha256(url.encode("utf-8")).hexdigest() + ":")

    starts = []
    chunks = []
    pos = 0
    for page in pages:
        starts.append(pos)
        cleaned = "\n".join(
            "" if _VOLUME_PAGE_ONLY_RE.fullmatch(line.strip()) else line
            for line in page.splitlines())
        chunks.append(cleaned)
        pos += len(cleaned) + 1
    text = "\n".join(chunks)

    sections = []
    section_date = None
    section_start = 0
    section_lines = []
    pos = 0
    for line in text.split("\n"):
        heading = _volume_heading_date(line, expected_year)
        if heading is not None:
            sections.append((section_date, section_start, section_lines))
            section_date = heading
            section_start = pos
            section_lines = [line]
        else:
            section_lines.append(line)
        pos += len(line) + 1
    sections.append((section_date, section_start, section_lines))

    records = []
    topic_records = []
    used_ids = set()
    used_questions = set()
    question_marks = []
    gi_offset = 0
    for event_date, start, lines in sections:
        section_text = "\n".join(lines)
        matches = list(GI_MARKER_RE.finditer(section_text))
        question_marks.extend(
            gi_offset + index for index, match in enumerate(matches)
            if match.group("label") is None)
        unpaired = []
        topic_items = _topic_exchanges(
            _police_turns(section_text, _is_police_label))
        for exchange in _police_segments(section_text, unpaired=unpaired,
                                         context=True):
            councilor = exchange["councilor"].strip()
            question = exchange["question_excerpt"].strip()
            answer = exchange["answer_excerpt"].strip()
            answerer = exchange["answerer"].strip()
            if (not _is_police_label(answerer) or not councilor
                    or not question or not answer):
                continue
            n = gi_offset + exchange["turn_index"]
            page_no = bisect_right(
                starts,
                start + matches[exchange["turn_index"]].start())
            records.append({
                "kind": "council_qa",
                "external_id": prefix + str(n),
                "title": councilor + "議員問警察局：" + question,
                "case_number": case_number,
                "event_date": event_date,
                "proposer": councilor,
                "authority": answerer,
                "outcome": answer,
                "official_url": url + "#page=" + str(page_no),
            })
            used_ids.add(records[-1]["external_id"])
            used_questions.add(n)
        for item in unpaired:
            n = gi_offset + item["turn_index"]
            councilor = item["councilor"].strip()
            question = item["question_excerpt"].strip()
            external_id = prefix + str(n)
            if external_id in used_ids or not councilor or not question:
                continue
            page_no = bisect_right(
                starts, start + matches[item["turn_index"]].start())
            records.append({
                "kind": "council_qa", "external_id": external_id,
                "title": councilor + "議員問警察局：" + question,
                "case_number": case_number, "event_date": event_date,
                "proposer": councilor, "authority": "警察局",
                "outcome": None,
                "official_url": url + "#page=" + str(page_no)})
            used_ids.add(external_id)
            used_questions.add(n)
        for item in topic_items:
            if not _is_police_label(item["answerer"].strip()):
                continue
            n = gi_offset + item["turn_index"]
            external_id = prefix + str(n) + ":" + item["topic"]
            if external_id in used_ids:
                continue
            page_no = bisect_right(
                starts, start + matches[item["answer_index"]].start())
            topic_records.append(
                _topic_record(item, external_id, case_number, event_date,
                              url + "#page=" + str(page_no)))
            used_ids.add(external_id)
        gi_offset += len(matches)
    records.extend(topic_records)
    if isinstance(retracted, list):
        for n in question_marks:
            candidate = prefix + str(n)
            if (n not in used_questions and candidate not in used_ids
                    and candidate not in retracted):
                retracted.append(candidate)
    return records
