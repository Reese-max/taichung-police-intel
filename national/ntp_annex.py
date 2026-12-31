"""List New Taipei council written-interpellation PDFs from an ntpbook BookAnnex page."""
from datetime import date
import hashlib
import html
import json
import re
from urllib.parse import parse_qs, unquote, urljoin, urlsplit

NTPBOOK_BASE = "https://ntpbook.ntp.gov.tw"

LINK_RE = re.compile(
    r"<a\b(?:[^>\"']|\"[^\"]*\"|'[^']*')*?\shref\s*=\s*([\"'])"
    r"(.*?)\1(?:[^>\"']|\"[^\"]*\"|'[^']*')*>(.*?)</a\s*>",
    re.IGNORECASE | re.DOTALL,
)
TAG_RE = re.compile(r"<[^>]+>")
COUNCILOR_RE = re.compile(
    r"([一-鿿])議員([一-鿿]{1,3}?(?:[．·‧・.]?[A-Za-z][A-Za-z．·‧・.]{0,30})?)(?=個人|書面)"
)
MONTH_DAY_RE = re.compile(r"(\d{1,2})月(\d{1,2})日")
GUID_RE = re.compile(
    r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-"
    r"[0-9a-fA-F]{4}-[0-9a-fA-F]{12}"
)
TERM_SESSION_RE = re.compile(r"第(\d+)屆第(\d+)次")
ANNEX_FOLDER_RE = re.compile(r"/Mam/BookAnnex/(\d{4})(\d{2})/")
MONTH_DAY_FMT_RE = re.compile(r"\d{2}-\d{2}")

_FW_DIGITS = str.maketrans("０１２３４５６７８９", "0123456789")
_CN_DIGITS = {"零": 0, "〇": 0, "一": 1, "二": 2, "兩": 2, "三": 3, "四": 4,
              "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}
_NUM_CHARS = "0-9０-９零〇一二三四五六七八九十兩"
_TERM_ITEM_RE = re.compile(
    r"第([" + _NUM_CHARS + r"、，,]+)屆第([" + _NUM_CHARS + r"]+)次定期會")


def _book_numeral(text):
    """An ASCII/full-width digit string or a Chinese numeral as an int."""
    text = text.translate(_FW_DIGITS)
    if text.isdigit():
        return int(text)
    digits = []
    total = 0
    for ch in text:
        if ch in _CN_DIGITS:
            digits.append(_CN_DIGITS[ch])
        elif ch == "十":
            total += (digits.pop() if digits else 1) * 10
        else:
            return None
    if total and digits:
        return total + int("".join(str(d) for d in digits))
    if total:
        return total
    if digits:
        return int("".join(str(d) for d in digits)) if len(digits) > 1 else digits[0]
    return None


def list_term_books(payload, term):
    """Regular-session (定期會) books of one council term parsed from the
    AdvancedSearch/GetMdslList JSON payload: dicts {book_id, term, session},
    newest first, without duplicate book ids. 臨時會, 成立大會, rows of other
    terms and rows without a valid GUID are left out."""
    if isinstance(term, bool) or not isinstance(term, int) or term < 1:
        raise ValueError("term must be a positive int")
    if isinstance(payload, (bytes, bytearray)):
        payload = payload.decode("utf-8-sig", errors="replace")
    if isinstance(payload, str):
        payload = json.loads(payload)
    if not isinstance(payload, list):
        raise ValueError("payload must be a JSON list")
    books = []
    seen = set()
    for item in payload:
        if not isinstance(item, dict):
            continue
        value = item.get("Value")
        label = item.get("Text")
        if not isinstance(value, str) or not isinstance(label, str):
            continue
        book_id = value.strip()
        if not GUID_RE.fullmatch(book_id):
            continue
        match = _TERM_ITEM_RE.search("".join(label.split()))
        if match is None:
            continue
        terms = [_book_numeral(part)
                 for part in re.split(r"[、，,]", match.group(1))]
        if term not in terms:
            continue
        session = _book_numeral(match.group(2))
        if session is None:
            continue
        book_id = book_id.lower()
        if book_id in seen:
            continue
        seen.add(book_id)
        books.append({"book_id": book_id, "term": term, "session": session})
    books.sort(key=lambda book: book["session"], reverse=True)
    return books


def list_written_interpellation_pdfs(page_html, base=NTPBOOK_BASE):
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    for match in LINK_RE.finditer(page_html):
        href = html.unescape(match.group(2)).strip()
        url = urljoin(base + "/", href)
        parts = urlsplit(url)
        if parts.scheme + "://" + parts.netloc != base:
            continue
        path = unquote(parts.path)
        if not path.startswith("/Mam/BookAnnex/") or not path.lower().endswith(".pdf"):
            continue
        title = "".join(html.unescape(TAG_RE.sub("", match.group(3))).split())
        if not title:
            title = path.rsplit("/", 1)[-1][:-4]
        if "書面質詢" not in title:
            continue
        if url in seen:
            continue
        seen.add(url)
        councilor = None
        name = COUNCILOR_RE.search(title)
        if name:
            councilor = name.group(1) + name.group(2)
        month_day = None
        date_match = MONTH_DAY_RE.search(title)
        if date_match:
            month, day = int(date_match.group(1)), int(date_match.group(2))
            if 1 <= month <= 12 and 1 <= day <= 31:
                month_day = f"{month:02d}-{day:02d}"
        results.append(
            {
                "title": title,
                "councilor": councilor,
                "month_day": month_day,
                "has_reply": "答復" in title or "答覆" in title,
                "url": url,
            }
        )
    return results


def written_interpellation_records(items, year):
    """Catalog-only metadata records for source N-COUNCIL-NWT."""
    if isinstance(year, bool) or not isinstance(year, int) or not 1990 <= year <= 2100:
        raise ValueError("year must be an int between 1990 and 2100")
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
        if item.get("month_day") is not None and not isinstance(item.get("month_day"), str):
            raise ValueError("item month_day must be a str or None")
        if not isinstance(item.get("has_reply"), bool):
            raise ValueError("item has_reply must be a bool")
    records = []
    seen = set()
    for item in items:
        url = item["url"]
        if not url.startswith(NTPBOOK_BASE + "/"):
            continue
        title = item["title"]
        if not title.strip():
            continue
        if url in seen:
            continue
        seen.add(url)
        event_date = None
        month_day = item.get("month_day")
        if isinstance(month_day, str):
            value = f"{year:04d}-{month_day}"
            try:
                if date.fromisoformat(value).isoformat() == value:
                    event_date = value
            except ValueError:
                pass
        records.append(
            {
                "kind": "council_written_interpellation",
                "external_id": "ntp-annex:"
                + hashlib.sha256(url.encode("utf-8")).hexdigest(),
                "title": title,
                "case_number": "議員個人書面質詢及答復" if item["has_reply"] else "議員個人書面質詢",
                "event_date": event_date,
                "official_url": url,
            }
        )
    return records


def list_annex_books(page_html, base=NTPBOOK_BASE):
    """List council session books linked from the ntpbook index page."""
    if not isinstance(page_html, str):
        raise ValueError("page_html must be a str")
    results = []
    seen = set()
    for match in LINK_RE.finditer(page_html):
        href = html.unescape(match.group(2)).strip()
        url = urljoin(base + "/", href)
        parts = urlsplit(url)
        if parts.scheme + "://" + parts.netloc != base:
            continue
        if unquote(parts.path).lower() not in ("/home/bookagenda", "/home/bookannex"):
            continue
        book_id = None
        for name, values in parse_qs(parts.query).items():
            if name.lower() == "cbookmdslid" and values:
                book_id = values[0].strip()
                break
        if not book_id or not GUID_RE.fullmatch(book_id):
            continue
        book_id = book_id.lower()
        if book_id in seen:
            continue
        seen.add(book_id)
        label = "".join(html.unescape(TAG_RE.sub("", match.group(3))).split())
        term = session = None
        term_match = TERM_SESSION_RE.search(label)
        if term_match:
            term, session = int(term_match.group(1)), int(term_match.group(2))
        results.append(
            {
                "book_id": book_id,
                "label": label,
                "term": term,
                "session": session,
                "annex_url": NTPBOOK_BASE
                + "/Home/BookAnnex?cBookMdslID="
                + book_id,
            }
        )
    return results


def annex_year(url, month_day):
    """Derive the question year from a PDF's /Mam/BookAnnex/YYYYMM/ upload folder."""
    if not isinstance(url, str):
        raise ValueError("url must be a str")
    if month_day is not None and not isinstance(month_day, str):
        raise ValueError("month_day must be a str or None")
    folder = ANNEX_FOLDER_RE.match(unquote(urlsplit(url).path))
    if not folder:
        return None
    folder_year, folder_month = int(folder.group(1)), int(folder.group(2))
    if not 1 <= folder_month <= 12:
        return None
    if month_day is None or not MONTH_DAY_FMT_RE.fullmatch(month_day):
        return folder_year
    month = int(month_day[:2])
    if not 1 <= month <= 12:
        return folder_year
    if month > folder_month:
        return folder_year - 1
    return folder_year
