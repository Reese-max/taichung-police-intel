"""Parse New Taipei 個人書面質詢及答復 PDF text into police question/reply excerpts.

Pure parser: no network, no PDF library. Keeps only cases whose 承辦局
label names the police bureau.
"""
import hashlib
import re
from datetime import date
from urllib.parse import unquote, urlsplit

from national.tao_qa import excerpt

NTP_DQ_CASE_NUMBER = "議員個人書面質詢及答復"

QUESTION_RE = re.compile(r"質詢事項[ 　\t]*[:：]")
ANSWER_RE = re.compile(r"答復內容[ 　\t]*[:：]")
AGENCY_RE = re.compile(r"承辦局[（(]處、會[）)][ 　\t]*[:：][ 　\t]*(\S+)")


def police_replies(text):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    results = []
    markers = list(QUESTION_RE.finditer(text))
    for index, match in enumerate(markers):
        end = markers[index + 1].start() if index + 1 < len(markers) else len(text)
        block = text[match.end() : end]
        answer_match = ANSWER_RE.search(block)
        if not answer_match:
            continue
        agency_match = AGENCY_RE.search(block)
        if not agency_match or "警察局" not in agency_match.group(1):
            continue
        if agency_match.start() > answer_match.start():
            answer = block[answer_match.end() : agency_match.start()]
        else:
            answer = block[answer_match.end() :]
        question = block[: answer_match.start()].strip()
        answer = answer.strip()
        if not question or not answer:
            continue
        results.append(
            {
                "question_excerpt": excerpt(question),
                "answer_excerpt": excerpt(answer),
                "agency": agency_match.group(1),
            }
        )
    return results


def reply_agency_labels(text):
    """Count 質詢事項 blocks and list distinct 承辦局 labels in PDF text."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    blocks = len(list(QUESTION_RE.finditer(text)))
    labels = []
    seen = set()
    for match in AGENCY_RE.finditer(text):
        label = match.group(1).strip()[:20]
        if not label or label in seen:
            continue
        seen.add(label)
        labels.append(label)
    return {"blocks": blocks, "labels": labels}


def written_reply_qa_records(text, url, councilor, event_date=None):
    """Loader-ready council_qa records for one New Taipei written-reply PDF."""
    valid = False
    if isinstance(url, str):
        try:
            parts = urlsplit(url)
        except ValueError:
            parts = None
        valid = (
            parts is not None
            and parts.scheme == "https"
            and parts.netloc == "ntpbook.ntp.gov.tw"
            and not parts.fragment
            and unquote(parts.path).startswith("/Mam/BookAnnex/")
            and parts.path.lower().endswith(".pdf")
        )
    if not valid:
        raise ValueError(
            "url must be an https ntpbook.ntp.gov.tw /Mam/BookAnnex/ PDF link"
        )
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    if not isinstance(councilor, str) or not councilor.strip():
        raise ValueError("councilor must be a non-empty str")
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
    for index, item in enumerate(police_replies(text)):
        question = item["question_excerpt"].strip()
        answer = item["answer_excerpt"].strip()
        agency = item["agency"].strip()
        if not question or not answer:
            continue
        records.append(
            {
                "kind": "council_qa",
                "external_id": "ntp-dq:" + url_hash + ":" + str(index),
                "title": councilor.strip() + "議員問警察局：" + question,
                "case_number": NTP_DQ_CASE_NUMBER,
                "event_date": event_date,
                "proposer": councilor.strip(),
                "authority": agency or "新北市政府警察局",
                "outcome": answer,
                "official_url": url,
            }
        )
    return records
