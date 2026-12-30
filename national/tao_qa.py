"""Parse Taoyuan council police work-report text into councilor Q / police A exchanges."""
import hashlib
import html
import re
from datetime import date
from urllib.parse import urljoin, urlsplit, unquote

from national.followup import followup_terms
from national.qa_shared import (
    EXCERPT_LIMIT,
    SURNAME_PATTERN,
    excerpt,
    excerpt_clean,
    merge_qa_turns,
)

TYCC_BASE = "https://www.tycc.gov.tw"
TAO_QA_CASE_NUMBER = "警察局工作報告及說明"
TAO_GI_QA_CASE_NUMBER = "市政總質詢"

DATE_RE = re.compile(r"[（(]\s*(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*[）)]")
MARKER_RE = re.compile(
    r"(?:^|(?<=[。！？；」]))[ 　\t]*"
    r"(?:(?P<sur>" + SURNAME_PATTERN + r")議員(?P<given>[一-鿿]{1,3})問[:：]"
    r"|再問[:：]"
    r"|(?P<label>[一-鿿]{0,8}(?:局長|隊長|科長|主任|所長))答[:：])",
    re.MULTILINE,
)
# 市政總質詢 marker set: every bureau answer is a turn boundary so police
# replies can be told apart from the 市長/處長/其他局處 turns around them.
GI_MARKER_RE = re.compile(
    r"(?:^|(?<=[。！？；」]))[ 　\t]*"
    r"(?:(?P<sur>" + SURNAME_PATTERN + r")議員(?P<given>[一-鿿]{1,3})問[:：]"
    r"|再問[:：]"
    r"|(?P<label>[一-鿿]{0,8}(?:市長|局長|處長|隊長|科長|主任委員|主任|主委|所長|秘書長|執行長))答[:：])",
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


def _pairs(text, dropped=None, unpaired=None):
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

    unpaired_runs = []
    runs = merge_qa_turns(turns, dropped=dropped, unpaired=unpaired_runs)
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


def parse_exchanges(text, dropped=None, unpaired=None):
    return [exchange for exchange, _ in _pairs(text, dropped=dropped, unpaired=unpaired)]


def _police_segments(text, *, unpaired=None, label_test=lambda label: "警察" in label):
    """Exchange dicts (same keys as parse_exchanges) for 市政總質詢 text,
    where one councilor questions many bureaus in a row: only answer turns
    whose label contains 警察 count as replies, and every other bureau's
    answer ends the run — unless a police reply follows it directly, which
    means the official handed the question to the police (請警察局長說明)."""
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
    while index < len(turns):
        if turns[index]["key"][0] != "other":
            kept.append(turns[index])
            index += 1
            continue
        end = index
        while end < len(turns) and turns[end]["key"][0] == "other":
            end += 1
        if end >= len(turns) or turns[end]["key"][0] != "police":
            kept.extend(turns[index:end])
        index = end

    unpaired_runs = []
    runs = merge_qa_turns(kept, unpaired=unpaired_runs)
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


def _is_police_label(label):
    return "警" in label or label.endswith("分局長")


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
    event_date = report_date(text)
    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()
    prefix = "tao-qa:" + url_hash + ":"
    dropped = []
    records = []
    joint = is_joint_report(url)
    unpaired = []
    exchanges = (_police_segments(text, label_test=_is_police_label, unpaired=unpaired) if joint
                 else parse_exchanges(text, dropped=dropped, unpaired=unpaired))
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
                "case_number": TAO_QA_CASE_NUMBER,
                "event_date": event_date,
                "proposer": councilor,
                "authority": answerer or "警察局",
                "outcome": answer,
                "official_url": url,
            }
        )
    _append_unpaired(records, unpaired, prefix, TAO_QA_CASE_NUMBER, event_date, url)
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
    event_date = report_date(text)
    url_hash = hashlib.sha256(url.encode("utf-8")).hexdigest()
    prefix = "tao-gi-qa:" + url_hash + ":"
    records = []
    unpaired = []
    for exchange in _police_segments(text, unpaired=unpaired):
        councilor = exchange["councilor"].strip()
        question = exchange["question_excerpt"].strip()
        answer = exchange["answer_excerpt"].strip()
        answerer = exchange["answerer"].strip()
        if "警察" not in answerer or not councilor or not question or not answer:
            continue
        records.append(
            {
                "kind": "council_qa",
                "external_id": prefix + str(exchange["turn_index"]),
                "title": councilor + "議員問警察局：" + question,
                "case_number": TAO_GI_QA_CASE_NUMBER,
                "event_date": event_date,
                "proposer": councilor,
                "authority": answerer,
                "outcome": answer,
                "official_url": url,
            }
        )
    _append_unpaired(records, unpaired, prefix, TAO_GI_QA_CASE_NUMBER, event_date, url)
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
