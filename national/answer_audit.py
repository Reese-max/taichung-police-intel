"""Read-only audit: re-check stored council_qa answers against the official source.

Each city reader rebuilds a compacted view of the official page/PDF with
speaker/agency marks and dates positioned inside it; audit_record() then
checks whether the stored excerpt really sits under a police speaker mark,
on the stored date, and whether the question text is there at all.
Nothing here writes to any database or stores official full text.
"""
import bisect
import random
import re
import tempfile
from datetime import date
from urllib.parse import urlsplit
from uuid import UUID

from intel_v2 import http_fetch
from national.adapters.html import Document
from national.adapters.tao_qa import pdf_text
from national.adapters.tnn_qa import pdf_pages
from national.qa_shared import unify_ideographs
from national.tao_qa import _is_police_label
from national.tcc_dq import parse_dq_reply
from national.tnn_qa import following_text, strip_page_furniture

_WS_RE = re.compile(r"\s+")
ROC_DATE_RE = re.compile(
    r"(?:民國|中華民國)?\s*(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日")
_QUOTE_LABELS = ("主旨：", "主旨:", "說明：", "說明:")
_TAO_MARK_RE = re.compile(
    r"(?:^|(?<=[。！？；」\s]))([一-鿿]{1,28})(?:問|答)[:：]", re.MULTILINE)
_TNN_MARK_RE = re.compile(r"^\s*([一-鿿]{1,20})[:：]", re.MULTILINE)
_TAO_DATE_RE = re.compile(
    r"[（(]\s*(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*[）)]")
_TNN_DATE_RE = re.compile(
    r"時[ 　\t]*間[ 　\t]*[:：][ 　\t]*中華民國[ 　\t]*(\d{2,3})[ 　\t]*年"
    r"[ 　\t]*(\d{1,2})[ 　\t]*月[ 　\t]*(\d{1,2})[ 　\t]*日")
_TPE_ITEM_RE = re.compile(r"[一二三四五六七八九十]{1,3}、")

_KEEP_LABEL_KEYWORDS = (
    "議員", "主席", "議長", "市長", "秘書長", "局長", "處長", "隊長",
    "科長", "主任", "所長", "主委", "警察", "督察長", "主任秘書",
    "專門委員", "組長", "股長")
_OTHER_AGENCY_KEYWORDS = (
    "其他機關", "衛生", "環保", "環境", "消防", "交通局", "教育", "社會",
    "法務", "法制", "都發", "都市", "工務", "建設", "經濟", "農業",
    "民政", "新聞", "觀光", "水利", "地政", "財政", "勞工", "文化",
    "研考", "人事", "政風", "主計", "市長", "議員", "秘書長", "主席", "議長")

TXG_QA_SOURCE = "N-COUNCIL-TXG-QA"
TPE_QA_SOURCE = "N-COUNCIL-TPE-QA"
TAO_QA_SOURCE = "N-COUNCIL-TAO-QA"
TNN_QA_SOURCE = "N-COUNCIL-TNN-QA"


def compact(text):
    """Remove ALL whitespace, including the full-width space U+3000."""
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    return _WS_RE.sub("", unify_ideographs(text))


def clean_quote(text):
    """A stored excerpt as it appears inside compacted official text."""
    if not isinstance(text, str):
        return ""
    text = compact(text).strip("…")
    for label in _QUOTE_LABELS:
        text = text.replace(label, "")
    return text


def roc_date(text):
    """First valid 民國-style date in text as an ISO string, else None."""
    if not isinstance(text, str):
        return None
    for match in ROC_DATE_RE.finditer(text):
        try:
            return date(
                1911 + int(match.group(1)),
                int(match.group(2)),
                int(match.group(3))).isoformat()
        except ValueError:
            continue
    return None


def _keep_label(label):
    return label == "再" or (
        isinstance(label, str)
        and any(keyword in label for keyword in _KEEP_LABEL_KEYWORDS))


def _position(raw, match):
    """Position of a raw-text regex match inside the compacted text."""
    return len(compact(raw[:match.end()]))


def _dates_from(raw_text, pattern):
    dates = []
    for match in pattern.finditer(raw_text):
        try:
            iso = date(1911 + int(match.group(1)), int(match.group(2)),
                       int(match.group(3))).isoformat()
        except ValueError:
            continue
        dates.append((_position(raw_text, match), iso))
    return dates


def txg_document(detail):
    """Compacted view of one Taichung FrontDetail `data` object."""
    parts = []
    marks = []
    offset = 0
    last_speaker = None
    for row in detail["proceedingContents"]:
        if row.get("isDeleted"):
            continue
        content = row.get("content")
        if not isinstance(content, str) or not content.strip():
            continue
        speaker = (row.get("speaker") or {}).get("name")
        if speaker != last_speaker:
            marks.append((offset, speaker))
            last_speaker = speaker
        piece = compact(content)
        parts.append(piece)
        offset += len(piece)
    day = roc_date(detail.get("date") or "")
    return {"text": "".join(parts), "marks": marks,
            "dates": [(0, day)] if day else []}


def tao_document(raw_text):
    """Compacted view of one Taoyuan meeting PDF text."""
    marks = [(_position(raw_text, match), match.group(1))
             for match in _TAO_MARK_RE.finditer(raw_text)
             if _keep_label(match.group(1))]
    return {"text": compact(raw_text), "marks": marks,
            "dates": _dates_from(raw_text, _TAO_DATE_RE)}


def tnn_document(pages, page_number):
    """Compacted view of a Tainan page and its following meeting text."""
    page = (strip_page_furniture(pages[page_number - 1]) + "\n"
            + following_text(pages, page_number))
    marks = [(_position(page, match), match.group(1))
             for match in _TNN_MARK_RE.finditer(page)
             if _keep_label(match.group(1))]
    earlier = None
    for previous in pages[:page_number - 1]:
        for match in _TNN_DATE_RE.finditer(previous):
            try:
                earlier = date(1911 + int(match.group(1)),
                               int(match.group(2)),
                               int(match.group(3))).isoformat()
            except ValueError:
                continue
    dates = [(0, earlier)] if earlier else []
    dates += _dates_from(page, _TNN_DATE_RE)
    return {"text": compact(page), "marks": marks,
            "dates": sorted(dates)}


def tpe_document(page_html):
    """Compacted view of one Taipei docReply page."""
    reply = parse_dq_reply(page_html)
    doc_number = reply.get("doc_number")
    text = compact(Document(page_html).root.text())
    for label in _QUOTE_LABELS:
        text = text.replace(label, "")
    dates = [(0, reply["reply_date"])] if reply.get("reply_date") else []
    if isinstance(doc_number, str) and "警" in doc_number:
        marks = [(0, f"警察局（{doc_number}）")]
    else:
        items = list(_TPE_ITEM_RE.finditer(text))
        segments = [(0, 0, items[0].start() if items else len(text))]
        segments += [(match.start(), match.end(),
                      items[index + 1].start() if index + 1 < len(items)
                      else len(text))
                     for index, match in enumerate(items)]
        marks = []
        for position, start, end in segments:
            segment = text[start:end]
            if (doc_number is None or "警察局" in segment
                    or "分局" in segment):
                marks.append((position, ""))
            else:
                marks.append((position, f"其他機關（{doc_number}）"))
    return {"text": text, "marks": marks, "dates": dates}


def agency_verdict(label):
    """police | other | unknown for one speaker/agency mark label."""
    if isinstance(label, str):
        if "警" in label:
            return "police"
        if label == "再" or any(
                keyword in label for keyword in _OTHER_AGENCY_KEYWORDS):
            return "other"
        if _is_police_label(label):
            return "police"
    return "unknown"


def _at(entries, position):
    """The last entry at or before `position`, else None."""
    index = bisect.bisect_right([pos for pos, _ in entries], position) - 1
    return entries[index][1] if index >= 0 else None


def _occurrences(text, quote):
    positions = []
    start = 0
    while True:
        position = text.find(quote, start)
        if position < 0:
            return positions
        positions.append(position)
        start = position + 1


def audit_record(record, document):
    """Findings for one stored record against one source document."""
    outcome = record.get("outcome")
    if not isinstance(outcome, str) or not outcome.strip():
        return []
    findings = []
    text = document["text"]
    is_tpe = str(record.get("external_id") or "").startswith("tpe-dq-qa:")
    quote = clean_quote(outcome)
    positions = _occurrences(text, quote) if quote else []
    if not positions:
        findings.append({"kind": "quote_not_found", "detail": ""})
        positions = [0]
    else:
        verdicts = [(position, _at(document["marks"], position))
                    for position in positions]
        if not any(agency_verdict(label) == "police"
                   for _, label in verdicts):
            if any(agency_verdict(label) == "unknown"
                   for _, label in verdicts):
                label = next(label for _, label in verdicts
                             if agency_verdict(label) == "unknown")
                findings.append(
                    {"kind": "needs_review", "detail": (label or "")[:40]})
            else:
                findings.append({"kind": "wrong_agency",
                                 "detail": (verdicts[0][1] or "")[:40]})
    stored = record.get("event_date")
    source_dates = [_at(document["dates"], position)
                    for position in positions]
    if not isinstance(stored, str) or not stored.strip():
        findings.append({"kind": "date_missing", "detail": ""})
    elif all(source is None for source in source_dates):
        findings.append({"kind": "date_unverified", "detail": ""})
    else:
        def consistent(source):
            if source is None:
                return False
            if not is_tpe:
                return stored == source
            try:
                asked = date.fromisoformat(stored)
                replied = date.fromisoformat(source)
            except ValueError:
                return False
            return not (asked > replied or (replied - asked).days > 366)

        if not any(consistent(source) for source in source_dates):
            source = next((d for d in source_dates if d is not None), None)
            findings.append({"kind": "date_mismatch",
                             "detail": f"{stored} vs {source}"})
    if not is_tpe:
        title = record.get("title")
        if isinstance(title, str) and "：" in title:
            question = clean_quote(title.split("：", 1)[1])
            # A stored question may join two verbatim passages with "…"
            # (an earlier turn added as context to a short follow-up);
            # each part is checked on its own when the whole is not found.
            parts = [part for part in question.split("…") if part]
            if not question or (
                    question not in text
                    and not (len(parts) >= 2
                             and all(part in text for part in parts))):
                findings.append({"kind": "question_not_found", "detail": ""})
    return findings


def _document_key(source_id, record):
    """The fetch-once key for the official document behind one record."""
    if source_id == TXG_QA_SOURCE:
        parts = str(record.get("external_id") or "").split(":")
        if len(parts) < 3 or parts[0] != "txg-qa":
            raise ValueError("invalid txg-qa external_id")
        UUID(parts[1])
        return parts[1]
    if source_id in (TPE_QA_SOURCE, TAO_QA_SOURCE, TNN_QA_SOURCE):
        url = record.get("official_url")
        if not isinstance(url, str) or not url.strip():
            raise ValueError("record has no official_url")
        if source_id == TPE_QA_SOURCE:
            return url
        return url.split("#", 1)[0]
    raise ValueError("unsupported source: " + str(source_id))


def _tnn_page_number(record):
    fragment = urlsplit(record.get("official_url") or "").fragment
    match = re.fullmatch(r"page=(\d+)", fragment)
    if match is None:
        raise ValueError("official_url has no #page=N")
    return int(match.group(1))


def _fetch_documents(source_id, key, group, adapter):
    """(record, document, error) triples for one fetched document."""
    if source_id == TXG_QA_SOURCE:
        payload = adapter.request(
            adapter.origin
            + "/api/ProceedingsBackWeb/FrontDetail?id=" + key,
            max_bytes=adapter.DETAIL_MAX_BYTES)
        data = payload.get("data") if isinstance(payload, dict) else None
        if not isinstance(data, dict):
            raise ValueError("invalid transcript detail payload")
        document = txg_document(data)
        return [(record, document, None) for record in group]
    if source_id == TPE_QA_SOURCE:
        response = adapter.response(key, max_bytes=adapter.MAX_BYTES)
        try:
            page_html = response.content.decode("utf-8-sig")
        finally:
            response.close()
        document = tpe_document(page_html)
        return [(record, document, None) for record in group]
    if source_id == TAO_QA_SOURCE:
        response = adapter.response(key, max_bytes=adapter.PDF_MAX_BYTES)
        try:
            body = response.content
        finally:
            response.close()
        document = tao_document(pdf_text(body))
        return [(record, document, None) for record in group]
    if source_id == TNN_QA_SOURCE:
        with tempfile.TemporaryFile() as handle:
            response = adapter.response(key, max_bytes=adapter.PDF_MAX_BYTES,
                                        output_file=handle)
            try:
                handle.flush()
            finally:
                response.close()
            handle.seek(0)
            pages = pdf_pages(handle)
        results = []
        for record in group:
            try:
                results.append((record,
                                tnn_document(pages, _tnn_page_number(record)),
                                None))
            except ValueError as error:
                results.append((record, None, type(error).__name__))
        return results
    raise ValueError("unsupported source: " + str(source_id))


def read_documents(source_id, records, adapter):
    """Yield (record, document_or_None, error_or_None) per stored record.

    The adapter is used as transport only, so robots rules, allowed hosts
    and the request interval stay enforced. Each meeting/page/PDF is fetched
    once; a failed fetch marks only its own records, and RobotsDisallowed
    marks it and every remaining record.
    """
    groups = {}
    order = []
    for record in records:
        try:
            key = _document_key(source_id, record)
        except ValueError as error:
            yield record, None, type(error).__name__
            continue
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(record)
    stopped = None
    for key in order:
        group = groups[key]
        if stopped is not None:
            for record in group:
                yield record, None, stopped
            continue
        try:
            results = _fetch_documents(source_id, key, group, adapter)
        except http_fetch.RobotsDisallowed:
            stopped = "RobotsDisallowed"
            for record in group:
                yield record, None, stopped
            continue
        except Exception as error:
            for record in group:
                yield record, None, type(error).__name__
            continue
        for record, document, error in results:
            yield record, document, error


def choose_sample(records, size, seed, max_documents=None):
    """A deterministic sample of stored records, sorted by external_id.

    With max_documents the sample is drawn from at most that many
    different official documents (ignoring the `#...` fragment).
    """
    ordered = sorted(records, key=lambda r: str(r.get("external_id") or ""))
    rng = random.Random(seed)
    if max_documents is not None:
        documents = list(dict.fromkeys(
            (r.get("official_url") or "").split("#", 1)[0]
            for r in ordered))
        keep = set(rng.sample(documents, min(max_documents, len(documents))))
        ordered = [r for r in ordered
                   if (r.get("official_url") or "").split("#", 1)[0] in keep]
    if len(ordered) > size:
        ordered = rng.sample(ordered, size)
    return sorted(ordered, key=lambda r: str(r.get("external_id") or ""))
