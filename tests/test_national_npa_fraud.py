"""Tests for parsing the 打詐儀錶板 CSV into fraud_statistic records."""
import pytest

from national.npa_fraud import (
    EXPECTED_HEADER,
    FRAUD_DATASET_URL,
    fraud_record,
    parse_fraud_csv,
)

HEADER = ",".join(EXPECTED_HEADER)
CSV_TEXT = (
    "\ufeff" + HEADER + "\n"
    '115,10,120,856,"1,234,567",89012\n'
    "115,9,100,700,5000,6000\n"
)

ROW_115_10 = {
    "roc_year": 115,
    "month": 10,
    "groups": 120,
    "people": 856,
    "seized_amount": 1234567,
    "prevented_amount": 89012,
}
ROW_115_9 = {
    "roc_year": 115,
    "month": 9,
    "groups": 100,
    "people": 700,
    "seized_amount": 5000,
    "prevented_amount": 6000,
}


def test_parse_rows_in_file_order():
    assert parse_fraud_csv(CSV_TEXT) == [ROW_115_10, ROW_115_9]


def test_duplicate_month_first_wins():
    text = (
        HEADER + "\n"
        '115,10,120,856,"1,234,567",89012\n'
        "115,9,100,700,5000,6000\n"
        "115,10,999,1,2,3\n"
    )
    assert parse_fraud_csv(text) == [ROW_115_10, ROW_115_9]


def test_bad_rows_and_blank_lines_skipped():
    text = (
        HEADER + "\n"
        "115,13,1,1,1,1\n"
        "abc,10,1,1,1,1\n"
        "115,10,120,-5,1,1\n"
        "115,10,120,1.5,1,1\n"
        "115,10,120,856,89012\n"
        "\n"
        "115,10,120,856,5000,6000\n"
    )
    assert parse_fraud_csv(text) == [
        {
            "roc_year": 115,
            "month": 10,
            "groups": 120,
            "people": 856,
            "seized_amount": 5000,
            "prevented_amount": 6000,
        }
    ]


def test_wrong_header_raises():
    swapped = (
        "月,年度,查緝不法犯罪集團團數,查緝不法犯罪集團人數,"
        "查扣不法所得金額,攔阻金額\n"
    )
    with pytest.raises(ValueError):
        parse_fraud_csv(swapped + "10,115,1,1,1,1\n")


def test_empty_input_raises():
    with pytest.raises(ValueError):
        parse_fraud_csv("")


def test_non_str_input_raises():
    for bad in (None, b"csv", 123, ["a"]):
        with pytest.raises(ValueError):
            parse_fraud_csv(bad)


def test_fraud_record_shape():
    record = fraud_record(parse_fraud_csv(CSV_TEXT)[0])
    assert record == {
        "kind": "fraud_statistic",
        "external_id": "npa-fraud:115-10",
        "title": "打詐儀錶板執行成效（115年10月）：查緝詐欺集團120團、"
        "856人，查扣不法所得金額1234567，攔阻金額89012",
        "case_number": "打詐儀錶板",
        "event_date": None,
        "official_url": FRAUD_DATASET_URL,
    }
    assert record["official_url"] == "https://data.gov.tw/dataset/172159"
    assert all(
        value is None or isinstance(value, str)
        for value in record.values()
    )


def test_fraud_record_missing_key_raises():
    row = dict(parse_fraud_csv(CSV_TEXT)[0])
    del row["groups"]
    with pytest.raises(ValueError):
        fraud_record(row)


def test_fraud_record_bool_metric_raises():
    row = dict(parse_fraud_csv(CSV_TEXT)[0])
    row["groups"] = True
    with pytest.raises(ValueError):
        fraud_record(row)


def test_fraud_record_non_dict_raises():
    with pytest.raises(ValueError):
        fraud_record(None)
