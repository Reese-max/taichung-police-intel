"""Parse Taipei gaz.tcc.gov.tw written-interpellation (書面質詢) list pages.

Catalog-only: returns list-row metadata and normalized catalog records.
Never fetches anything.
"""
import hashlib
import re
from datetime import date as _date
from urllib.parse import parse_qs, urlsplit

from national.adapters.html import Document, Node
from national.tao_qa import excerpt

GAZ_BASE = "https://gaz.tcc.gov.tw"
TPE_POLICE_AUTHORITY = "臺北市政府警察局"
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
DQ_REPLY_DATE_RE = re.compile(
    r"民國\s*(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日"
)
DQ_DOC_NUMBER_RE = re.compile(r"([一-鿿]+)\s*(\d+)\s*號")
DQ_EXCERPT_LABELS = ("主旨：", "說明：")
NEW_WINDOW_PREFIX = "另開視窗至:"
DQ_POLICE_ACT_RE = re.compile(
    r"(?<=[一二三四五六七八九十]、)\s*(?:有關)?本府警察局"
    r"|(?<!移)(?:由|請)(?:本府)?警察局"
    r"|(?<!移請)(?<!移請本府)(?:本府)?警察局(?:（下稱警察局）)?"
    r"(?:[^，。；、]{0,12}分局|(?:已|將|依|辦理|表示|說明))"
)
DQ_COOPERATE_SUFFIXES = (
    "會同", "協同", "偕同", "配合", "協助", "協請", "函請", "轉請",
    "商請", "洽請", "移請",
)
DQ_POINT_MARKER_RE = re.compile(r"[一二三四五六七八九十]{1,3}、")
DQ_POINT_MARKER_PREV = frozenset("。．；;：:！!？?」）)")
DQ_OTHER_BUREAU_RE = re.compile(
    r"[。；]\s*(?:另，?)?本府(?:"
    "衛生局|環境保護局|環保局|消防局|社會局|交通局|教育局|工務局|"
    "民政局|都市發展局|都發局|勞動局|文化局|產業發展局|地政局|法務局|"
    "觀光傳播局|商業處|建築管理工程處)"
)
DQ_CLAUSE_BOUNDARY = frozenset("。．；;：:！!？?，,」）)")
DQ_LEAD_MARKER_RE = re.compile(
    r"^(?:[一二三四五六七八九十]{1,3}、|[0-9０-９]{1,2}[、.．])")
DQ_SUBJECT_CONNECTORS = (
    "另外", "此外", "另", "又", "爰", "故", "惟", "並", "且", "而",
    "現", "目前", "為此", "因此", "經查", "次查", "查", "經", "據",
)
DQ_TOPIC_LEAD_RE = re.compile(
    r"^(?:有關|關於|針對|就).{1,40}(?:部分|一節|乙節|一案|乙案)$")
DQ_PERIOD_LEAD_RE = re.compile(
    r"^(?:自|截至)?[0-9０-９][0-9０-９年月日至迄起止底間~～－./\s-]*$")


def _police_is_subject(before):
    """True when the text left of 警察局 leaves it the subject of its clause."""
    before = before.rstrip()
    for name in ("本府", "臺北市政府", "台北市政府", "市府", "本市"):
        if before.endswith(name):
            before = before[:-len(name)]
            break
    before = before.rstrip()
    clause_start = 0
    boundary = ""
    i = 0
    while i < len(before):
        if before[i] in DQ_CLAUSE_BOUNDARY:
            clause_start = i + 1
            boundary = before[i]
            i += 1
            continue
        marker = DQ_POINT_MARKER_RE.match(before, i)
        if marker is not None and (i == 0 or before[i - 1].isspace()):
            clause_start = marker.end()
            boundary = "marker"
            i = marker.end()
            continue
        i += 1
    lead = DQ_LEAD_MARKER_RE.sub(
        "", before[clause_start:].strip(), count=1).strip()
    if not lead or lead in DQ_SUBJECT_CONNECTORS or lead in ("有關", "關於"):
        return True
    if DQ_TOPIC_LEAD_RE.match(lead) or DQ_PERIOD_LEAD_RE.match(lead):
        return True
    if lead in ("由", "請"):
        return boundary not in ("，", ",")
    return False


def _police_act_match(reply_text):
    """First DQ_POLICE_ACT_RE match that is not another bureau's cooperation mention."""
    for match in DQ_POLICE_ACT_RE.finditer(reply_text):
        offset = match.group(0).find("警察局")
        left = reply_text[:match.start() + offset]
        before = left.rstrip()
        if before.endswith("本府"):
            before = before[:-2].rstrip()
        if before.endswith(DQ_COOPERATE_SUFFIXES):
            continue
        if _police_is_subject(left):
            return match
    return None


def _police_quote_end(reply_text, start):
    """Position after start where the police point ends: next point or another bureau."""
    rest = reply_text[start:]
    cut = len(rest)
    for match in DQ_POINT_MARKER_RE.finditer(rest):
        pos = match.start()
        if pos == 0 or rest[pos - 1].isspace() \
                or rest[pos - 1] in DQ_POINT_MARKER_PREV:
            cut = pos
            break
    bureau_match = DQ_OTHER_BUREAU_RE.search(rest)
    if bureau_match is not None:
        cut = min(cut, bureau_match.start() + 1)
    return start + cut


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


def _strip_new_window(title):
    if title.startswith(NEW_WINDOW_PREFIX):
        title = title[len(NEW_WINDOW_PREFIX):]
    return title.strip()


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
            "title": _strip_new_window(title)[:120],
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


def parse_dq_reply(page_html):
    """Parse a docReply page into reply date, doc number and an excerpt."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    head_node = None
    body_node = None
    for node, ancestors in _walk(Document(page_html).root):
        if head_node is None and node.attrs.get("id") == "htitle":
            head_node = node
        if body_node is None and _has_class(node, "cptable") and any(
            a.tag == "section" and _has_class(a, "cp") for a in ancestors
        ):
            body_node = node
        if head_node is not None and body_node is not None:
            break
    head_text = _collapse(head_node.text()) if head_node is not None else ""
    reply_date = None
    date_match = DQ_REPLY_DATE_RE.search(head_text)
    if date_match is not None:
        try:
            reply_date = _date(
                int(date_match.group(1)) + 1911,
                int(date_match.group(2)),
                int(date_match.group(3)),
            ).isoformat()
        except ValueError:
            reply_date = None
    tail = head_text[date_match.end():] if date_match is not None else head_text
    number_match = DQ_DOC_NUMBER_RE.search(tail)
    prefix = number_match.group(1) if number_match else ""
    doc_prefix = prefix
    for marker in ("北市警", "府授", "北市"):
        if marker in doc_prefix:
            doc_prefix = doc_prefix[doc_prefix.find(marker):]
            break
    doc_number = (
        doc_prefix + number_match.group(2) + "號"
        if number_match is not None
        else None
    )
    reply_text = ""
    excerpt = None
    if body_node is not None:
        text = _collapse(body_node.text())
        parts = re.split(r"說明\s*[:：]", text, maxsplit=1)
        if len(parts) == 2:
            reply_text = parts[1].strip()
            text = reply_text
            # Drop only a first point consisting entirely of the council letter citation.
            text = re.sub(r"^一、\s*復貴會[^。]*號函[。．]\s*(?=二、)", "", text)
            text = re.sub(r"^[一二三四五六七八九十]+、\s*", "", text)
            if prefix and "警" not in prefix:
                act_match = _police_act_match(reply_text)
                if act_match is not None:
                    end = _police_quote_end(reply_text, act_match.end())
                    text = reply_text[act_match.start():end].strip()
        else:
            for label in DQ_EXCERPT_LABELS:
                text = text.replace(label, "")
        if text:
            excerpt = _collapse(text)[:120]
    return {
        "reply_date": reply_date,
        "doc_number": doc_number,
        "is_police": bool(
            ("警" in prefix) or _police_act_match(reply_text) is not None
        ),
        "excerpt": excerpt,
    }


def _iso_date(value):
    if not isinstance(value, str):
        return None
    try:
        if value == _date.fromisoformat(value).isoformat():
            return value
    except ValueError:
        pass
    return None


def dq_qa_record(row, reply_url, reply):
    """One council_qa record for a police-answered Taipei written interpellation, or None."""
    if not isinstance(row, dict):
        raise ValueError("row must be a dict")
    if not isinstance(reply, dict):
        raise ValueError("reply must be a dict")
    reply_prefix = GAZ_BASE + "/pdf/docReply.html?rid="
    if not isinstance(reply_url, str) or not reply_url.startswith(reply_prefix):
        raise ValueError("reply_url must be a gaz.tcc.gov.tw docReply link")
    rid = reply_url[len(reply_prefix):]
    if not (rid.isascii() and rid.isdigit()):
        raise ValueError("reply_url must be a gaz.tcc.gov.tw docReply link")
    if not row.get("is_police_dept"):
        return None
    if reply.get("is_police") is not True:
        return None
    title = row.get("title")
    if not isinstance(title, str) or not title.strip():
        return None
    councilor = row.get("councilor")
    if not isinstance(councilor, str) or not councilor.strip():
        return None
    reply_excerpt = reply.get("excerpt")
    if not isinstance(reply_excerpt, str) or not reply_excerpt.strip():
        return None
    session = row.get("session")
    event_date = _iso_date(row.get("date"))
    if event_date is None:
        event_date = _iso_date(reply.get("reply_date"))
    return {
        "kind": "council_qa",
        "external_id": "tpe-dq-qa:" + rid,
        "title": (
            councilor.strip() + "議員問警察局：" + excerpt(_strip_new_window(title))
        ),
        "case_number": (
            "書面質詢 " + session.strip()
            if isinstance(session, str) and session.strip()
            else "書面質詢"
        ),
        "event_date": event_date,
        "proposer": councilor.strip(),
        "authority": TPE_POLICE_AUTHORITY,
        "outcome": excerpt(reply_excerpt.strip()),
        "official_url": reply_url,
    }
