"""Parse the NPA 打詐儀錶板 monthly fraud-enforcement CSV (dataset 172159).

Pure parser: parse_fraud_csv() reads the 內政部警政署打詐儀錶板
打擊詐欺犯罪執行成效 CSV text into monthly statistic rows, and
fraud_record() maps one parsed row to a national record. Never
fetches, downloads or stores anything.
"""
import csv
import io
import re

FRAUD_DATASET_URL = "https://data.gov.tw/dataset/172159"
FRAUD_CSV_URL = (
    "https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/"
    "7F7EEF1C-0946-4A09-87E5-EC34C14C3A80/resource/"
    "A5BEF027-71D5-4967-BC5E-2B3320A81C13/download"
)
EXPECTED_HEADER = (
    "年度",
    "月",
    "查緝不法犯罪集團團數",
    "查緝不法犯罪集團人數",
    "查扣不法所得金額",
    "攔阻金額",
)
TITLE_MAX = 120

ROC_YEAR_RE = re.compile(r"^\d{2,3}$")
MONTH_RE = re.compile(r"^\d{1,2}$")
METRIC_RE = re.compile(r"^(?:\d+|[1-9]\d{0,2}(?:,\d{3})+)$")

ROW_KEYS = (
    "roc_year",
    "month",
    "groups",
    "people",
    "seized_amount",
    "prevented_amount",
)


def parse_fraud_csv(text):
    """Parse the 打詐儀錶板 CSV text into monthly statistic rows.

    The first non-blank row must equal EXPECTED_HEADER after stripping
    each cell, else ValueError("unexpected fraud CSV header") — empty
    input included. Later non-blank rows need exactly 6 cells: 年度
    2-3 digits > 0, 月 1-2 digits in 1..12, and four plain-integer or
    thousands-separated metric cells; any failing row is skipped.
    Rows are deduplicated by (roc_year, month), first occurrence in
    file order winning. Returns dicts in file order.
    """
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    if text.startswith("\ufeff"):
        text = text[1:]
    rows = [
        [cell.strip() for cell in row]
        for row in csv.reader(io.StringIO(text))
    ]
    rows = [row for row in rows if any(cell for cell in row)]
    if not rows or tuple(rows[0]) != EXPECTED_HEADER:
        raise ValueError("unexpected fraud CSV header")
    results = []
    seen = set()
    for row in rows[1:]:
        if len(row) != 6:
            continue
        if not ROC_YEAR_RE.match(row[0]):
            continue
        roc_year = int(row[0])
        if roc_year <= 0:
            continue
        if not MONTH_RE.match(row[1]):
            continue
        month = int(row[1])
        if not 1 <= month <= 12:
            continue
        metrics = []
        for cell in row[2:]:
            if not METRIC_RE.match(cell):
                metrics = None
                break
            metrics.append(int(cell.replace(",", "")))
        if metrics is None:
            continue
        key = (roc_year, month)
        if key in seen:
            continue
        seen.add(key)
        results.append(
            {
                "roc_year": roc_year,
                "month": month,
                "groups": metrics[0],
                "people": metrics[1],
                "seized_amount": metrics[2],
                "prevented_amount": metrics[3],
            }
        )
    return results


def fraud_record(row):
    """Turn one parsed CSV row into a fraud_statistic record.

    Returns the normalize()-shaped record dict; event_date stays None
    because the CSV gives a month, not a publish date.
    """
    if not isinstance(row, dict):
        raise ValueError("row must be a dict")
    for key in ROW_KEYS:
        value = row.get(key)
        if isinstance(value, bool) or not isinstance(value, int):
            raise ValueError("row " + key + " must be an int")
    title = (
        "打詐儀錶板執行成效（{}年{}月）：查緝詐欺集團{}團、{}人，"
        "查扣不法所得金額{}，攔阻金額{}".format(
            row["roc_year"],
            row["month"],
            row["groups"],
            row["people"],
            row["seized_amount"],
            row["prevented_amount"],
        )
    )
    return {
        "kind": "fraud_statistic",
        "external_id": "npa-fraud:{}-{:02d}".format(
            row["roc_year"], row["month"]
        ),
        "title": title[:TITLE_MAX],
        "case_number": "打詐儀錶板",
        "event_date": None,
        "official_url": FRAUD_DATASET_URL,
    }
