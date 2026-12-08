"""Parse Taipei gaz.tcc.gov.tw written-interpellation (書面質詢) list pages.

Catalog-only: returns list-row metadata and normalized catalog records.
Never fetches anything.
"""
import hashlib
import re
from datetime import date as _date
from urllib.parse import parse_qs, urlsplit

from national.adapters.html import Document, Node

GAZ_BASE = "https://gaz.tcc.gov.tw"
DQ_VIEWER_PATH = "/pdf/index/doc_viewer.html"
POLICE_LIST_URL = (
    "https://gaz.tcc.gov.tw/search/dq/deptID/"
    "%E8%AD%A6%E6%94%BF%E8%A1%9B%E7%94%9F/result.html?sort=desc&sortField=date"
)

ROC_DATE_RE = re.compile(r"(?<!\d)(\d{2,3})([-/.])(\d{1,2})\2(\d{1,2})(?!\d)")
SESSION_RE = re.compile(r"第\d+屆第\d+次\S*")
NUM_RE = re.compile(r"\d+")
DQ_PDF_RE = re.compile(r"/pdf/viewer\.html\?id=([0-9A-Za-z]+)")
DQ_REPLY_CALL_RE = re.compile(r"doReply\(\s*['\"]?(\d+)['\"]?\s*\)")
DQ_REPLY_URL_RE = re.compile(r"/pdf/docReply\.html\?rid=(\d+)")
DQ_AQ_RE = re.compile(r"AQ\d{4,}")


def _has_class(node, token):
    return token in (node.attrs.get("class") or "").split()


def _collapse(text):
    return " ".join(text.split())


def _walk(node, ancestors=()):
    for child in node.children:
        if isinstance(child, Node):
            yield child, ancestors
            yield from _walk(child, ancestors + (child,))


def _roc_date(text):
    match = ROC_DATE_RE.search(text)
    if not match:
        return None
    year, month, day = int(match.group(1)), int(match.group(3)), int(match.group(4))
    try:
        return _date(year + 1911, month, day).isoformat()
    except ValueError:
        return None


def _viewer_path(href):
    if not isinstance(href, str):
        return None
    try:
        parts = urlsplit(href.strip())
    except ValueError:
        return None
    if parts.path != DQ_VIEWER_PATH:
        return None
    if parts.scheme == "" and parts.netloc == "":
        pass
    elif parts.scheme == "https" and parts.netloc == "gaz.tcc.gov.tw":
        pass
    else:
        return None
    query = parse_qs(parts.query)
    data_index = query.get("dataIndex", [None])[0]
    from_page = query.get("fromPage", [None])[0]
    for value in (data_index, from_page):
        if not (isinstance(value, str) and value.isascii() and value.isdigit()):
            return None
    try:
        return (
            DQ_VIEWER_PATH
            + "?dataIndex=" + str(int(data_index))
            + "&fromPage=" + str(int(from_page))
        )
    except ValueError:
        return None


def _row_dict(members):
    num_match = NUM_RE.search(members[0][0].text())
    date_text = ""
    dept_parts = []
    anchor_title = ""
    viewer_path = None
    taghover_text = ""
    summary = ""
    starpage_text = ""
    seen = set()
    for node, ancestors in members:
        if "date" not in seen and _has_class(node, "date"):
            seen.add("date")
            date_text = node.text()
        if _has_class(node, "dept") and not any(
            _has_class(a, "dept") for a in ancestors
        ):
            dept_parts.append(_collapse(node.text()))
        if not anchor_title and node.tag == "a":
            attr = (node.attrs.get("title") or "").strip()
            if attr:
                anchor_title = _collapse(attr)
        if viewer_path is None and node.tag == "a":
            viewer_path = _viewer_path(node.attrs.get("href"))
        if "taghover" not in seen and _has_class(node, "taghover"):
            seen.add("taghover")
            taghover_text = node.text()
        if "readset" not in seen and _has_class(node, "readset"):
            seen.add("readset")
            paragraphs = node.find("p")
            summary = paragraphs[0].text() if paragraphs else node.text()
        if "starpage" not in seen and _has_class(node, "starpage"):
            seen.add("starpage")
            starpage_text = node.text()
    dept_text = " ".join(dept_parts)
    session_match = SESSION_RE.search(dept_text)
    return {
        "num": int(num_match.group(0)) if num_match else None,
        "date": _roc_date(date_text),
        "dept_text": dept_text,
        "session": session_match.group(0) if session_match else None,
        "is_police_dept": "警政衛生" in dept_text,
        "title": anchor_title or _collapse(taghover_text),
        "viewer_path": viewer_path,
        "summary": _collapse(summary),
        "councilor": "".join(starpage_text.split()),
    }


def list_dq_rows(page_html):
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    rows = []
    current = None
    for pair in _walk(Document(page_html).root):
        if _has_class(pair[0], "num"):
            if current is not None:
                rows.append(current)
            current = [pair]
        elif current is not None:
            current.append(pair)
    if current is not None:
        rows.append(current)
    result = []
    for members in rows:
        row = _row_dict(members)
        if row["title"]:
            result.append(row)
    return result


def _official_url(item, list_url):
    reply_url = item.get("reply_url")
    reply_prefix = GAZ_BASE + "/pdf/docReply.html?rid="
    if isinstance(reply_url, str) and reply_url.startswith(reply_prefix):
        rest = reply_url[len(reply_prefix):]
        if rest.isascii() and rest.isdigit():
            return reply_url
    pdf_url = item.get("question_pdf_url")
    pdf_prefix = GAZ_BASE + "/pdf/viewer.html?id="
    if isinstance(pdf_url, str) and pdf_url.startswith(pdf_prefix):
        rest = pdf_url[len(pdf_prefix):]
        if rest.isascii() and rest.isalnum():
            return pdf_url
    return list_url


def dq_catalog_records(rows, list_url=POLICE_LIST_URL):
    """Catalog records for Taipei written interpellations."""
    if isinstance(rows, (str, bytes)):
        raise ValueError("rows must be an iterable of dicts")
    try:
        items = list(rows)
    except TypeError:
        raise ValueError("rows must be an iterable of dicts") from None
    records = []
    seen = set()
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("each row must be a dict")
        title = item.get("title")
        if not isinstance(title, str) or not title.strip():
            continue
        if not item.get("is_police_dept"):
            continue
        row_date = item.get("date")
        row_councilor = item.get("councilor")
        external_id = "tpe-dq:" + hashlib.sha256(
            f"{'' if row_date is None else row_date}"
            f"|{'' if row_councilor is None else row_councilor}"
            f"|{title}".encode("utf-8")
        ).hexdigest()
        if external_id in seen:
            continue
        seen.add(external_id)
        session = item.get("session")
        record = {
            "kind": "council_written_interpellation",
            "external_id": external_id,
            "title": title[:120],
            "case_number": "書面質詢 " + session if session else "書面質詢",
            "event_date": item.get("date"),
            "official_url": _official_url(item, list_url),
        }
        councilor = item.get("councilor")
        if councilor:
            record["proposer"] = councilor
        records.append(record)
    return records


def parse_dq_viewer(page_html):
    """Parse a doc_viewer detail page into stable PDF and reply links."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    pdf_match = DQ_PDF_RE.search(page_html)
    call_match = DQ_REPLY_CALL_RE.search(page_html)
    url_match = DQ_REPLY_URL_RE.search(page_html)
    candidates = [m for m in (call_match, url_match) if m is not None]
    reply_match = min(candidates, key=lambda m: m.start()) if candidates else None
    aq_match = DQ_AQ_RE.search(page_html)
    return {
        "question_pdf_url": (
            GAZ_BASE + "/pdf/viewer.html?id=" + pdf_match.group(1)
            if pdf_match
            else None
        ),
        "reply_url": (
            GAZ_BASE + "/pdf/docReply.html?rid=" + reply_match.group(1)
            if reply_match
            else None
        ),
        "aq_number": aq_match.group(0) if aq_match else None,
    }
