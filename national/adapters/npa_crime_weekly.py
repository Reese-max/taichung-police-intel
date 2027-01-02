"""NPA 每週犯罪初步統計 ODS (data.gov.tw dataset 13166) → crime_statistic records."""
import io
import re
import zipfile
from datetime import date, datetime, timedelta, timezone
from urllib.parse import urlsplit
import xml.etree.ElementTree as ET

from .http import HttpAdapter

CRIME_SOURCE_ID = "N-NPA-CRIME-WEEKLY"
CRIME_DATASET_URL = "https://data.gov.tw/dataset/13166"
CRIME_ZIP_URL = (
    "https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/"
    "6D9C7F00-3E4C-4FC7-BEDB-28D70FF96FEE/resource/"
    "7291A312-3B33-4D15-8AB0-FD253093F2A3/download"
)
MAX_WEEKS = 8
RETENTION_DAYS = 70

TABLE_NS = "urn:oasis:names:tc:opendocument:xmlns:table:1.0"
OFFICE_NS = "urn:oasis:names:tc:opendocument:xmlns:office:1.0"
TEXT_NS = "urn:oasis:names:tc:opendocument:xmlns:text:1.0"
CONTENT_MAX_BYTES = 64 * 1024 * 1024
MAX_COLUMNS = 400
MAX_ROWS = 300

WEEK_NAME_RE = re.compile(
    r"^(\d{2,3})年(\d{1,2})月(\d{1,2})日至(?:(\d{2,3})年)?(\d{1,2})月(\d{1,2})日資料\.ods$")
NUMBER_RE = re.compile(r"^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$")

CATEGORIES = (
    ("全般刑案", "全般刑案"),
    ("暴力合計", "暴力犯罪"),
    ("竊盜合計", "竊盜"),
    ("汽車竊盜", "汽車竊盜"),
    ("機車竊盜", "機車竊盜"),
)
SUB_HEADINGS = (
    ("發生合計", "total"),
    ("當期發生", "current"),
    ("補報發生", "late"),
    ("破獲合計", "cleared"),
)
JURISDICTIONS = {
    "臺北市", "新北市", "桃園市", "臺中市", "臺南市", "高雄市",
    "基隆市", "新竹市", "嘉義市", "新竹縣", "苗栗縣", "彰化縣",
    "南投縣", "雲林縣", "嘉義縣", "屏東縣", "宜蘭縣", "花蓮縣",
    "臺東縣", "澎湖縣", "金門縣", "連江縣",
}

_FULLWIDTH_DIGITS = {0xFF10 + i: str(i) for i in range(10)}


def _digits(text):
    return text.translate(_FULLWIDTH_DIGITS)


def _plain(text):
    return "".join(str(text).split())


def member_name(info):
    """Decode a ZIP member name: UTF-8 when flagged, else Big5 via cp437 bytes."""
    if info.flag_bits & 0x800:
        return info.filename
    try:
        return info.filename.encode("cp437").decode("cp950")
    except UnicodeError:
        return info.filename


def week_period(name):
    """Return (start_iso, end_iso) for a 每週 .ods member name, else None."""
    if not isinstance(name, str):
        return None
    base = _digits("".join(name.rsplit("/", 1)[-1].split()))
    match = WEEK_NAME_RE.match(base)
    if match is None:
        return None
    y1, m1, d1, y2, m2, d2 = match.groups()
    y2 = y1 if y2 is None else y2
    try:
        start = date(int(y1) + 1911, int(m1), int(d1))
        end = date(int(y2) + 1911, int(m2), int(d2))
    except ValueError:
        return None
    if end < start:
        return None
    return start.isoformat(), end.isoformat()


def _cell_value(cell):
    if cell.get("{%s}value-type" % OFFICE_NS) == "float":
        return cell.get("{%s}value" % OFFICE_NS) or ""
    return "".join("".join(p.itertext()) for p in cell.iter("{%s}p" % TEXT_NS))


def sheet_rows(ods_bytes, name_part="20192", max_rows=MAX_ROWS):
    """Return the rows (lists of str) of the first table named 20192*.

    With the default name_part the match is a prefix; any other name_part
    matches the first table whose whitespace-free name contains it.
    """
    try:
        archive = zipfile.ZipFile(io.BytesIO(ods_bytes))
    except zipfile.BadZipFile:
        raise ValueError("not an ODS zip") from None
    with archive:
        info = archive.getinfo("content.xml")
        if info.file_size > CONTENT_MAX_BYTES:
            raise ValueError("content.xml exceeds 64 MB")
        content = archive.read(info)
    root = ET.fromstring(content)
    table = None
    for candidate in root.iter("{%s}table" % TABLE_NS):
        name = _plain(candidate.get("{%s}name" % TABLE_NS) or "")
        if (name.startswith(name_part) if name_part == "20192"
                else name_part in name):
            table = candidate
            break
    if table is None:
        return None
    rows = []
    for row in table.iter("{%s}table-row" % TABLE_NS):
        repeat = int(row.get("{%s}number-rows-repeated" % TABLE_NS) or "1")
        cells = []
        for cell in row:
            if len(cells) >= MAX_COLUMNS:
                break
            tag = cell.tag
            if tag == "{%s}covered-table-cell" % TABLE_NS:
                value = ""
            elif tag == "{%s}table-cell" % TABLE_NS:
                value = _cell_value(cell)
            else:
                continue
            count = int(cell.get("{%s}number-columns-repeated" % TABLE_NS) or "1")
            for _ in range(min(count, MAX_COLUMNS - len(cells))):
                cells.append(value)
        for _ in range(repeat):
            if len(rows) >= max_rows:
                break
            rows.append(list(cells))
        if len(rows) >= max_rows:
            break
    return rows


def _count(text):
    if not isinstance(text, str):
        return None
    value = _plain(text)
    value = _digits(value)
    if value in ("-", "－", "—"):
        return 0
    if not NUMBER_RE.match(value):
        return None
    integer, dot, fraction = value.replace(",", "").partition(".")
    if int(integer) < 0 or (dot and fraction.strip("0")):
        return None
    return int(integer)


def weekly_counts(rows):
    """Map sheet rows to {jurisdiction: {category: {total,current,late,cleared}}}."""
    data_start = None
    for index, row in enumerate(rows):
        if row and _plain(row[0]) == "總計":
            data_start = index
            break
    if data_start is None:
        raise ValueError("20192週 sheet has no 總計 row")
    header = rows[:data_start]
    category_index = None
    for index, row in enumerate(header):
        if any(_plain(cell) == "全般刑案" for cell in row):
            category_index = index
            break
    if category_index is None:
        raise ValueError("20192週 sheet has no 全般刑案 category row")
    category_row = header[category_index]
    categories = []
    current = ""
    for cell in category_row:
        text = _plain(cell)
        if text:
            current = text
        categories.append(current)
    width = len(category_row)
    sub_headings = []
    for column in range(width):
        sub_headings.append("".join(
            _plain(row[column]) if column < len(row) else ""
            for row in header[category_index + 1:]))
    wanted = {}
    for sheet_name, shown in CATEGORIES:
        slots = {}
        for column in range(width):
            if categories[column] != sheet_name:
                continue
            for heading, key in SUB_HEADINGS:
                if sub_headings[column] == heading and key not in slots:
                    slots[key] = column
        wanted[sheet_name] = (shown, slots)
    required = wanted["全般刑案"][1]
    if any(key not in required for _, key in SUB_HEADINGS):
        raise ValueError("20192週 sheet is missing a 全般刑案 column")
    result = {}
    seen = set()
    for row in rows[data_start:]:
        label = _plain(row[0]) if row else ""
        label = label.replace("台", "臺")
        jurisdiction = "全國" if label == "總計" else label if label in JURISDICTIONS else None
        if jurisdiction is None or jurisdiction in seen:
            continue
        seen.add(jurisdiction)
        counts = {}
        for sheet_name, shown in CATEGORIES:
            _, slots = wanted[sheet_name]
            values = {
                key: _count(row[column]) if column < len(row) else None
                for key, column in slots.items()}
            if any(values.get(key) is None for _, key in SUB_HEADINGS):
                continue
            counts[shown] = values
        if "全般刑案" not in counts:
            continue
        result[jurisdiction] = counts
    return result


def _roc(iso):
    year, month, day = (int(part) for part in iso.split("-"))
    return "{}年{}月{}日".format(year - 1911, month, day)


def crime_record(jurisdiction, counts, start, end):
    """Turn one jurisdiction's weekly counts into a crime_statistic record."""
    parts = []
    for _, shown in CATEGORIES:
        values = counts.get(shown)
        if values is None:
            continue
        parts.append(
            "{}發生{}件（當期{}、補報{}）、破獲{}件".format(
                shown, values["total"], values["current"],
                values["late"], values["cleared"]))
    title = "{}每週犯罪初步統計（{}至{}）：{}".format(
        jurisdiction, _roc(start), _roc(end), "；".join(parts))
    return {
        "kind": "crime_statistic",
        "external_id": "npa-crime:13166-{}-{}".format(start, jurisdiction),
        "title": title,
        "case_number": "警政署每週初步統計，正式數字以年度刑案統計為準",
        "event_date": end,
        "jurisdiction": jurisdiction,
        "official_url": CRIME_DATASET_URL,
    }


class NpaCrimeWeeklyAdapter(HttpAdapter):
    """Reads the dataset 13166 ZIP and emits records for the newest weeks."""

    REQUEST_PATHS = {urlsplit(CRIME_ZIP_URL).path}
    ZIP_MAX_BYTES = 32 * 1024 * 1024

    def __init__(self, source, *, session=None, today=None):
        super().__init__(source, session=session)
        if today is not None and type(today) is not date:
            raise ValueError("today must be a date")
        self.today = today if today is not None else datetime.now(timezone.utc).date()

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NPA weekly crime ZIP has no resume cursor")
        self.warnings = []
        response = self.response(CRIME_ZIP_URL, max_bytes=self.ZIP_MAX_BYTES)
        try:
            body = response.content
        finally:
            response.close()
        archive = zipfile.ZipFile(io.BytesIO(body))
        weeks = {}
        for info in archive.infolist():
            period = week_period(member_name(info))
            if period is not None and period not in weeks:
                weeks[period] = (info, member_name(info))
        cutoff = self.today - timedelta(days=RETENTION_DAYS)
        picked = sorted(
            (period for period in weeks
             if cutoff <= date.fromisoformat(period[1]) <= self.today),
            key=lambda period: period[1], reverse=True)[:MAX_WEEKS]
        records = []
        for period in picked:
            info, name = weeks[period]
            try:
                rows = sheet_rows(archive.read(info))
                if rows is None:
                    raise ValueError("no 20192 sheet")
                counts = weekly_counts(rows)
            except Exception as error:
                self.warnings.append(
                    "NPA weekly crime file skipped: {} ({})".format(
                        name, type(error).__name__))
                continue
            for jurisdiction, values in counts.items():
                records.append(crime_record(jurisdiction, values, *period))
        archive.close()
        self.base_records = len(records)
        return records, None


def crime_source():
    """Return the code-defined registry row for the NPA weekly crime source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": CRIME_SOURCE_ID,
        "provider": "內政部警政署",
        "official_authority": "內政部警政署",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_ODS",
        "transport": "HTTPS_ZIP",
        "endpoints": [CRIME_ZIP_URL],
        "allowed_hosts": ["https://opdadm.moi.gov.tw"],
        "official_url_hosts": ["https://data.gov.tw"],
        "robots": {"status": "HTML_NOT_ROBOTS", "failure_disallow_prefixes": ["/"],
                   "url": "https://opdadm.moi.gov.tw/robots.txt", "observed_at": "2026-12-11",
                   "http_status": 200,
                   "observed_text": "HTTP 200 text/html SPA index.html (soft-404), no robots directives"},
        "min_request_interval_seconds": 2,
        "license": "政府資料開放授權條款-第1版",
        "license_source_url": CRIME_DATASET_URL,
        "rights_class": "METADATA_ONLY",
        "public_fields": ["title", "case_number", "event_date", "jurisdiction",
                          "authority", "official_url", "license"],
        "required_secret": None,
        "scope": {"jurisdiction": "全國", "refresh_days": 1, "retention_days": RETENTION_DAYS},
        "capacity_estimate_mb": None,
        "verified_at": "2027-01-02",
        "notes": ["Defined in code (no registry row): the 犯罪資料統計數據 weekly ZIP "
                  "(data.gov.tw dataset 13166) becomes crime_statistic records for the "
                  "newest 8 weeks per city/county, holding the preliminary weekly title "
                  "line and the dataset link only (POLICE_KNOWLEDGE_SOURCES.md probe, "
                  "2027-01-02)."],
        "runner": "github-actions",
        "documented_open_api": False,
    }
