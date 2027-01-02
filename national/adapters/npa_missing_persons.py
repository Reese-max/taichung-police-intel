"""NPA 年度失蹤人口統計 ODS (data.gov.tw dataset 176408) → missing_person_statistic records."""
import io
import re
import zipfile
from urllib.parse import urlsplit

from .http import HttpAdapter
from .npa_crime_weekly import (
    JURISDICTIONS, _count, _digits, _plain, member_name, sheet_rows,
)

MISSING_SOURCE_ID = "N-NPA-MISSING-PERSONS"
MISSING_DATASET_URL = "https://data.gov.tw/dataset/176408"
MISSING_ZIP_URL = (
    "https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/"
    "6DF57930-81CC-42D2-AFA6-F483A6B1B28B/resource/"
    "F69667EA-EFD6-4748-BA5F-95CB3AD9FD53/download"
)
MISSING_MAX_ROWS = 2000

# The 尋齡 sheet ends a year label in a ROC year: a bare "104年" (optionally
# "民國" prefixed or with the Gregorian year appended, "114年2025"), or the
# earlier files' note-prefixed labels such as "總計含…數據88年" and
# "總計含…數據八十四年". Month rows ("114年1月", "115年1-6月") end in 月.
YEAR_SUFFIX_RE = re.compile(
    r"(?<!\d)(\d{1,3}|[〇零一二三四五六七八九十百]{2,})年(?:\d{4})?$")
_CN_DIGIT = {"〇": 0, "零": 0, "一": 1, "二": 2, "三": 3, "四": 4,
             "五": 5, "六": 6, "七": 7, "八": 8, "九": 9}


def _cn_number(text):
    """Parse a Chinese-numeral year such as 八十四 (84) or 一百十四 (114)."""
    value = 0
    section = text
    if "百" in section:
        head, _, section = section.partition("百")
        if head not in _CN_DIGIT or not head:
            return None
        value += _CN_DIGIT[head] * 100
    if "十" in section:
        head, _, tail = section.partition("十")
        if (head and head not in _CN_DIGIT) or (tail and tail not in _CN_DIGIT):
            return None
        value += _CN_DIGIT[head] * 10 if head else 10
        value += _CN_DIGIT[tail] if tail else 0
    elif section:
        digits = []
        for char in section:
            if char not in _CN_DIGIT:
                return None
            digits.append(str(_CN_DIGIT[char]))
        value += int("".join(digits))
    return value


def _year_label(text):
    """Return the Gregorian year when the normalized label ends in a ROC year."""
    match = YEAR_SUFFIX_RE.search(text)
    if match is None:
        return None
    token = match.group(1)
    if token.isdigit():
        return int(token) + 1911
    year = _cn_number(token)
    return None if year is None else year + 1911


def yearly_counts(rows):
    """Map 尋齡 sheet rows to {(year, jurisdiction): {reported, found, male, female}}."""
    first_year = None
    for index, row in enumerate(rows):
        label = _digits(_plain(row[0])) if row else ""
        if label and _year_label(label) is not None:
            first_year = index
            break
    if first_year is None:
        raise ValueError("尋齡 sheet has no year row")
    if not any(len(row) > 1 and "總計" in _plain(row[1])
               for row in rows[:first_year]):
        raise ValueError("尋齡 sheet header has no 總計 column")
    result = {}
    seen = set()
    current_year = None
    for row in rows:
        label = _digits(_plain(row[0])) if row else ""
        if not label:
            continue
        year = _year_label(label)
        if year is not None:
            current_year = year
            jurisdiction = "全國"
        elif label.endswith("月") or current_year is None:
            continue
        elif label == "總計":
            jurisdiction = "全國"
        else:
            jurisdiction = label.replace("台", "臺")
            if jurisdiction not in JURISDICTIONS:
                continue
        key = (current_year, jurisdiction)
        if key in seen:
            continue
        seen.add(key)
        counts = {
            "reported": _count(row[1]) if len(row) > 1 else None,
            "found": _count(row[2]) if len(row) > 2 else None,
            "male": _count(row[3]) if len(row) > 3 else None,
            "female": _count(row[5]) if len(row) > 5 else None,
        }
        if any(value is None for value in counts.values()):
            continue
        result[key] = counts
    return result


def missing_record(year, jurisdiction, counts):
    """Turn one year's counts into a missing_person_statistic record."""
    roc = year - 1911
    return {
        "kind": "missing_person_statistic",
        "external_id": "npa-missing:176408-{}-{}".format(roc, jurisdiction),
        "title": "{}失蹤人口統計（{}年）：發生數{}、查獲數{}；男發生數{}、女發生數{}".format(
            jurisdiction, roc, counts["reported"], counts["found"],
            counts["male"], counts["female"]),
        "case_number": "警政署年度失蹤人口統計",
        "event_date": "{}-12-31".format(year),
        "jurisdiction": jurisdiction,
        "official_url": MISSING_DATASET_URL,
    }


class NpaMissingPersonsAdapter(HttpAdapter):
    """Reads the dataset 176408 ZIP and emits yearly missing-person records."""

    REQUEST_PATHS = {urlsplit(MISSING_ZIP_URL).path}
    ZIP_MAX_BYTES = 8 * 1024 * 1024

    def fetch(self, source, cursor):
        if cursor is not None:
            raise ValueError("NPA missing persons ZIP has no resume cursor")
        self.warnings = []
        response = self.response(MISSING_ZIP_URL, max_bytes=self.ZIP_MAX_BYTES)
        try:
            body = response.content
        finally:
            response.close()
        archive = zipfile.ZipFile(io.BytesIO(body))
        counts = None
        for info in archive.infolist():
            if not member_name(info).endswith(".ods"):
                continue
            rows = sheet_rows(archive.read(info), name_part="尋齡",
                              max_rows=MISSING_MAX_ROWS)
            if rows is None:
                continue
            counts = yearly_counts(rows)
            break
        archive.close()
        if counts is None:
            raise ValueError("no ODS member in the ZIP has a 尋齡 sheet")
        records = [missing_record(year, jurisdiction, values)
                   for (year, jurisdiction), values in counts.items()]
        self.base_records = len(records)
        return records, None


def missing_source():
    """Return the code-defined registry row for the NPA yearly missing source.

    A new dict is built on every call so a caller mutating the result
    never affects the next call.
    """
    return {
        "national_source_id": MISSING_SOURCE_ID,
        "provider": "內政部警政署",
        "official_authority": "內政部警政署",
        "tier": "REFERENCE",
        "status": "IMPLEMENTED_ODS",
        "transport": "HTTPS_ZIP",
        "endpoints": [MISSING_ZIP_URL],
        "allowed_hosts": ["https://opdadm.moi.gov.tw"],
        "official_url_hosts": ["https://data.gov.tw"],
        "robots": {"status": "HTML_NOT_ROBOTS", "failure_disallow_prefixes": ["/"],
                   "url": "https://opdadm.moi.gov.tw/robots.txt", "observed_at": "2026-12-11",
                   "http_status": 200,
                   "observed_text": "HTTP 200 text/html SPA index.html (soft-404), no robots directives"},
        "min_request_interval_seconds": 2,
        "license": "政府資料開放授權條款-第1版",
        "license_source_url": MISSING_DATASET_URL,
        "rights_class": "METADATA_ONLY",
        "public_fields": ["title", "case_number", "event_date", "jurisdiction",
                          "authority", "official_url", "license"],
        "required_secret": None,
        "scope": {"jurisdiction": "全國", "refresh_days": 7},
        "capacity_estimate_mb": None,
        "verified_at": "2027-01-02",
        "notes": ["Defined in code (no registry row): the 失蹤人口統計 yearly ODS "
                  "(data.gov.tw dataset 176408) becomes missing_person_statistic "
                  "records, one per ROC year for 全國 plus one per year and "
                  "city/county where the sheet lists them, holding the yearly "
                  "title line and the dataset link only "
                  "(POLICE_KNOWLEDGE_SOURCES.md probe, 2027-01-02)."],
        "runner": "github-actions",
        "documented_open_api": False,
    }
