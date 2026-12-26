#!/usr/bin/env python3
"""Fail-closed source contract checks with last-known-good preservation."""

from __future__ import annotations

import argparse
import base64
from contextlib import contextmanager
import copy
import csv
import hashlib
import importlib.util
import io
import json
import os
import re
import signal
import sys
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_STATE = ROOT / "state/schema-drift-state.json"
DEFAULT_OUTPUT = ROOT / "apps/web/public/data/schema-drift.json"
VALID_STATUSES = {
    "NO_DRIFT",
    "ADDITIVE_COMPATIBLE",
    "BREAKING_DRIFT",
    "CONTENT_SHAPE_UNKNOWN",
    "SOURCE_UNAVAILABLE",
}
GOOD_STATUSES = {"NO_DRIFT", "ADDITIVE_COMPATIBLE"}
# 1.1: the observed schema fingerprint became shape-only (pagination marker types
# instead of values, per-record type sets instead of the first record, a date
# coverage class instead of an n/m ratio, no entry counts). Persisted 1.0
# fingerprints describe the older signature and are not comparable.
CONTRACT_VERSION = "1.1"
MAX_ROW_REASONS = 10
MAX_SIGNATURE_NAMES = 500
MAX_OBSERVATION_TEXT = 4096
LIVE_SOURCE_BUDGET_SECONDS = 60
LIVE_REQUEST_TIMEOUT = (5, 15)
# A source the hosted runner cannot reach (S-001 and Taichung's download host
# refuse non-Taiwan addresses) may be observed by a Taiwan host and relayed. A
# relay only stands in when the live fetch got no response at all, and only
# while it is recent.
RELAY_SCHEMA = "govintel-source-relay/v1"
# Files listed on data.gov.tw but served by Taichung's download host. Each release
# has its own URL, so the live listing decides which URLs a relay may carry.
RELAY_DOWNLOAD_SOURCES = frozenset({"S-028", "CTX-POP"})
RELAY_DOWNLOAD_URL = re.compile(
    r"https://newdatacenter\.taichung\.gov\.tw/api/v1/no-auth/resource\.download\?rid=([0-9A-Fa-f-]{36})")
RELAY_SOURCES = frozenset({"S-001"}) | RELAY_DOWNLOAD_SOURCES
# Captures land 12h apart and GitHub starts the schedule 6.5-10h late; under 24h a relay that missed one capture is still rejected.
RELAY_MAX_AGE_SECONDS = 13 * 3600
RELAY_MAX_FUTURE_SECONDS = 300
RELAY_MAX_BODY_BYTES = 5 * 1024 * 1024
# base64 of the largest body plus its metadata; a larger file is not read at all
RELAY_MAX_FILE_BYTES = RELAY_MAX_BODY_BYTES * 4 // 3 + 64 * 1024
RELAY_ORIGIN = "TAIWAN_RELAY"
OBSERVATION_KEYS = {
    "body": (bytes, str),
    "http_status": (int,),
    "content_type": (str,),
    # A failed probe legitimately records these as null instead of a value.
    "resource_id": (str, type(None)),
    "observed_at": (str,),
    "requested_url": (str, type(None)),
    "final_url": (str, type(None)),
    "error_reason": (str,),
    # Provenance of a relayed observation; absent on a direct live fetch.
    "observation_origin": (str,),
    "relay_captured_by": (str,),
    "live_error_reason": (str,),
    "relay_rejected": (str,),
}
PROVENANCE_KEYS = ("observation_origin", "relay_captured_by", "live_error_reason", "relay_rejected")


def _news(source_id: str, name: str, pattern: str, *, published_required: bool = True) -> dict[str, Any]:
    required_fields = ["stable_key", "title", "detail_url"]
    if published_required:
        required_fields.append("published")
    return {
        "source_id": source_id,
        "source_name": name,
        "contract_version": CONTRACT_VERSION,
        "transport": "HTML_LIST_DETAIL",
        "expected_content_types": ["text/html"],
        "parser_version": "online_collect:p0-live-1",
        "required_fields": required_fields,
        "optional_fields": ["detail", "body_sha256", "attachments"] + ([] if published_required else ["published"]),
        "published_required": published_required,
        "id_pattern": pattern,
    }


def _rss_news(source_id: str, name: str) -> dict[str, Any]:
    return {
        "source_id": source_id,
        "source_name": name,
        "contract_version": CONTRACT_VERSION,
        "transport": "RSS_LIST_DETAIL",
        "expected_content_types": ["application/xml", "text/xml"],
        "parser_version": "online_collect:p0-live-1",
        "required_fields": ["stable_key", "title", "detail_url", "published"],
        "optional_fields": ["detail", "body_sha256", "attachments"],
        "published_required": True,
    }


def _fire_live(source_id: str, name: str) -> dict[str, Any]:
    return {
        "source_id": source_id,
        "source_name": name,
        "contract_version": CONTRACT_VERSION,
        "transport": "HTML_LIVE_SNAPSHOT",
        "expected_content_types": ["text/html"],
        "parser_version": "online_collect:p0-live-1",
        "required_fields": [
            "stable_key",
            "category",
            "event_type",
            "district",
            "observed_at",
            "dispatch_unit",
            "status",
            "source_modified_at",
        ],
        "optional_fields": [],
    }


CONTRACTS: dict[str, dict[str, Any]] = {
    "S-001": _news(
        "S-001",
        "臺中市政府警察局警政新聞",
        r"news_view\.jsp[^\"']*dataserno=(\d+)",
    ),
    "S-032": _news(
        "S-032",
        "臺中市政府交通局最新消息",
        r"index-1\.asp\?Parser=9,4,20,,,,(\d+)",
    ),
    "S-031": _fire_live("S-031", "臺中市政府消防局即時災情"),
    "S-007": {
        "source_id": "S-007",
        "source_name": "臺中市議會議事資訊系統－議事錄",
        "contract_version": CONTRACT_VERSION,
        "transport": "JSON_API",
        "expected_content_types": ["application/json"],
        "parser_version": "online_collect:p0-live-1",
        "required_paths": ["success", "data", "data.data", "data.totalPages", "data.totalCount"],
        "type_paths": {
            "success": "boolean",
            "data": "object",
            "data.data": "array",
            "data.totalPages": "integer",
            "data.totalCount": "integer",
        },
        "record_required_fields": ["proceedingsId", "date", "speaker", "content"],
        # Optional fields are the ones the source published on every production run
        # (2026-11-12 to 2026-11-26); only a field outside both lists is additive.
        "record_optional_fields": ["meetingTypeName", "name", "sessionDisplay", "sessionType", "sessionTypeSort", "subTerm", "term"],
        "record_type_fields": {
            "proceedingsId": "string",
            "date": "string",
            "speaker": "string",
            "content": "string",
        },
        "pagination_paths": ["data.totalPages", "data.totalCount"],
        "record_count_path": "data.totalCount",
        "page_count_path": "data.totalPages",
    },
    "S-009": {
        "source_id": "S-009",
        "source_name": "臺中市議會議事資訊系統－各項提案",
        "contract_version": CONTRACT_VERSION,
        "transport": "JSON_API",
        "expected_content_types": ["application/json"],
        "parser_version": "online_collect:p0-live-1",
        "required_paths": ["success", "data", "data.data", "data.totalPages", "data.totalCount"],
        "type_paths": {
            "success": "boolean",
            "data": "object",
            "data.data": "array",
            "data.totalPages": "integer",
            "data.totalCount": "integer",
        },
        "record_required_fields": ["billId"],
        "record_optional_fields": [
            "billAttribute", "billAttributeSort", "billNumber", "billType", "billTypeSort", "closureType",
            "closureTypeSort", "committee", "execution", "executionSort", "jointSignatory", "proposalRationale",
            "proposalRationaleSort", "resolution", "resolutionSort", "seq", "session", "sponsor",
        ],
        "record_type_fields": {"billId": "string"},
        "pagination_paths": ["data.totalPages", "data.totalCount"],
        "record_count_path": "data.totalCount",
        "page_count_path": "data.totalPages",
    },
    "S-028": {
        "source_id": "S-028",
        "source_name": "臺中市受（處）理刑事案件－分局別",
        "contract_version": CONTRACT_VERSION,
        "transport": "DATA_GOV_JSON",
        "expected_content_types": ["application/json", "application/octet-stream"],
        "parser_version": "canary-s028-165:1",
        "dataset_id": "88147",
        "required_fields": ["項目", "欄位名稱", "數值", "資料時間日期", "資料週期"],
        "optional_fields": ["地區", "市話", "機關代碼", "縣市別代碼", "行動電話", "行政區域代碼", "郵遞區號", "電子郵件"],
        "field_types": {field: "string" for field in ["項目", "欄位名稱", "數值", "資料時間日期", "資料週期"]},
        "resource_id_required": True,
    },
    "CTX-POP": {
        "source_id": "CTX-POP",
        "source_name": "臺中市各區戶數、人口數按戶別及性別分",
        "contract_version": CONTRACT_VERSION,
        "transport": "DATA_GOV_JSON",
        "expected_content_types": ["application/json", "application/octet-stream"],
        "parser_version": "canary-s028-165:1",
        "dataset_id": "103703",
        "required_fields": ["地區", "項目", "欄位名稱", "數值", "資料時間日期", "資料週期"],
        "optional_fields": ["市話", "機關代碼", "縣市別代碼", "行動電話", "行政區域代碼", "郵遞區號", "電子郵件"],
        "field_types": {field: "string" for field in ["地區", "項目", "欄位名稱", "數值", "資料時間日期", "資料週期"]},
        "resource_id_required": True,
    },
    "CTX-165": {
        "source_id": "CTX-165",
        "source_name": "165反詐騙諮詢專線－遭停止解析涉詐網站",
        "contract_version": CONTRACT_VERSION,
        "transport": "DATA_GOV_CSV",
        "expected_content_types": ["text/csv", "application/csv", "application/octet-stream"],
        "parser_version": "canary-s028-165:1",
        "dataset_id": "176455",
        "required_fields": ["民國年月", "網域", "網站性質", "法律依據", "聲請單位"],
        "resource_id_required": True,
        # Republished under a new resource id about daily (14 ids in 14 days), so a
        # changed id alone is not a reason for review; the header check still is.
        "resource_id_rotates": True,
        "expected_column_count": 5,
    },
}


def sha256(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def canonical_hash(value: Any) -> str:
    return sha256(json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8"))


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def type_name(value: Any) -> str:
    if value is None:
        return "null"
    if isinstance(value, bool):
        return "boolean"
    if isinstance(value, int):
        return "integer"
    if isinstance(value, float):
        return "number"
    if isinstance(value, str):
        return "string"
    if isinstance(value, list):
        return "array"
    if isinstance(value, dict):
        return "object"
    return type(value).__name__


def get_path(value: Any, path: str) -> tuple[bool, Any]:
    current = value
    for part in path.split("."):
        if not isinstance(current, dict) or part not in current:
            return False, None
        current = current[part]
    return True, current


def _base_result(contract: dict[str, Any], body: bytes, observed_at: str | None, **meta: Any) -> dict[str, Any]:
    return {
        "source_id": contract["source_id"],
        "source_name": contract["source_name"],
        "contract_version": contract["contract_version"],
        "transport": contract["transport"],
        "parser_version": contract["parser_version"],
        "observed_schema_fingerprint": None,
        "fingerprint_signature": None,
        "sample_sha256": sha256(body),
        "resource_id": meta.get("resource_id"),
        "resource_id_changed": False,
        "status": "CONTENT_SHAPE_UNKNOWN",
        "window_completeness": "PARTIAL",
        "source_health": "DEGRADED",
        "reasons": [],
        "review_required": False,
        "http_status": meta.get("http_status"),
        "observed_at": observed_at or now_iso(),
        "requested_url": meta.get("requested_url"),
        "final_url": meta.get("final_url"),
        **{key: meta[key] for key in PROVENANCE_KEYS if meta.get(key) is not None},
    }


def _signature(result: dict[str, Any], signature: Any) -> dict[str, Any]:
    """Record the observed shape so the fingerprint never encodes data volume."""
    # Every fingerprint is scoped to its own source. Two datasets that publish
    # the same column names must not report the same schema fingerprint, so the
    # scope is injected here rather than repeated in each signature literal.
    scoped = {**signature, "source_id": result["source_id"]}
    result["fingerprint_signature"] = scoped
    result["observed_schema_fingerprint"] = canonical_hash(scoped)
    return result


def _coverage_class(covered: int, total: int) -> str:
    if not total:
        return "EMPTY"
    if covered == total:
        return "ALL"
    return "NONE" if covered == 0 else "PARTIAL"


def _bounded(names: list[str]) -> list[str]:
    """Cap remote-derived names so one response cannot inflate the published receipt."""
    return sorted(names)[:MAX_SIGNATURE_NAMES]


def _observed_types(records: list[dict[str, Any]], fields: list[str]) -> dict[str, list[str]]:
    return {
        field: sorted({type_name(record[field]) for record in records if field in record})
        for field in _bounded(fields)
    }


def _partially_present_fields(records: list[dict[str, Any]], required: list[str]) -> list[str]:
    """Required fields the union of keys still hides because only some rows carry them."""
    return sorted(field for field in required if any(field not in record for record in records))


def _record_contract_failures(
    required: list[str],
    records: list[dict[str, Any]],
    wrong_types: list[str],
) -> list[str]:
    """Report a partly-missing required field and a type change in one fail-closed verdict."""
    partial_fields = _partially_present_fields(records, required)
    if not partial_fields and not wrong_types:
        return []
    reasons: list[str] = []
    if partial_fields:
        reasons.append("REQUIRED_FIELD_MISSING_IN_SOME_ROWS")
        reasons.extend(f"MISSING_IN_SOME_ROWS_{field}" for field in partial_fields)
    if wrong_types:
        reasons.append("TYPE_CHANGED")
        reasons.extend(f"TYPE_{field}" for field in wrong_types)
    return reasons


def _is_blank_separator(row: list[str]) -> bool:
    """A line with no delimiter at all is padding, not a record.

    Only a single empty or whitespace-only cell counts. A line that carries
    delimiters is a record even when every cell is blank, so a short all-blank
    row is still a column-count mismatch instead of disappearing silently.
    """
    if not row:
        return True
    return len(row) == 1 and not row[0].strip()


def _apply_pagination_coverage(
    result: dict[str, Any], contract: dict[str, Any], payload: Any, records: list[Any]
) -> dict[str, Any]:
    """Report an uncovered window instead of implying the first page is the whole window.

    The bounded collector only requests one page, so a source with more matches
    than ``pageSize`` is expected to land here every run. The contract verdict
    is untouched; only the window claim and the evidence for it change.
    """
    count_path = contract.get("record_count_path")
    present, declared = get_path(payload, count_path) if count_path else (False, None)
    pages_path = contract.get("page_count_path")
    has_pages, declared_pages = get_path(payload, pages_path) if pages_path else (False, None)
    result["observed_record_count"] = len(records)
    result["declared_total_count"] = declared if present else None
    result["declared_total_pages"] = declared_pages if has_pages else None
    declared_count = declared if isinstance(declared, int) and not isinstance(declared, bool) else None
    declared_page_count = (
        declared_pages if isinstance(declared_pages, int) and not isinstance(declared_pages, bool) else None
    )
    # One observation is one page, so a source that declares more than one page
    # is never fully observed even when the record total happens to line up.
    uncovered = len(records) < declared_count if declared_count is not None else False
    if declared_page_count is not None and declared_page_count > 1:
        uncovered = True
    if not uncovered:
        return result
    result["window_completeness"] = "PARTIAL"
    result["reasons"] = sorted(set(result["reasons"]) | {"PAGINATION_WINDOW_NOT_COVERED"})
    return result


def _finish(result: dict[str, Any], signature: Any, status: str, reasons: list[str]) -> dict[str, Any]:
    if status not in VALID_STATUSES:
        raise ValueError(f"invalid drift status: {status}")
    _signature(result, signature)
    result["status"] = status
    result["reasons"] = sorted(set(reasons))
    result["review_required"] = status in {"BREAKING_DRIFT", "CONTENT_SHAPE_UNKNOWN", "SOURCE_UNAVAILABLE"} or bool(result.get("resource_id_changed"))
    if status in GOOD_STATUSES:
        result["window_completeness"] = "COMPLETE_WITH_ITEMS"
        result["source_health"] = "PASS"
    elif status == "SOURCE_UNAVAILABLE":
        result["source_health"] = "FAILED"
    return result


def _list_sample_coverage(result: dict[str, Any]) -> dict[str, Any]:
    """A parsed list/feed proves its schema, not a complete collection window.

    These probes observe one response, with no window bounds or terminal-page
    proof. Keep their good schema verdict and baseline, while declining a
    coverage claim even when a pager is absent or looks terminal.
    """
    if result["status"] in GOOD_STATUSES:
        result["window_completeness"] = "PARTIAL"
        result["reasons"] = sorted(set(result["reasons"]) | {"LIST_WINDOW_NOT_PROVEN"})
    return result


def _base_content_type(content_type: str) -> str:
    return (content_type or "").split(";", 1)[0].strip().lower()


def _content_type_ok(content_type: str, expected: list[str]) -> bool:
    return _base_content_type(content_type) in {item.lower() for item in expected}


def _resource_drift(result: dict[str, Any], previous: dict[str, Any] | None) -> None:
    old = previous.get("resource_id") if previous else None
    current = result.get("resource_id")
    if old and current and old != current:
        result["resource_id_changed"] = True
        result["reasons"].append("RESOURCE_ID_CHANGED")
        if result["status"] == "NO_DRIFT":
            result["status"] = "ADDITIVE_COMPATIBLE"


def observe(
    contract: dict[str, Any],
    body: bytes | str,
    *,
    http_status: int = 200,
    content_type: str = "",
    resource_id: str | None = None,
    observed_at: str | None = None,
    requested_url: str | None = None,
    final_url: str | None = None,
    error_reason: str | None = None,
    previous: dict[str, Any] | None = None,
    observation_origin: str | None = None,
    relay_captured_by: str | None = None,
    live_error_reason: str | None = None,
    relay_rejected: str | None = None,
) -> dict[str, Any]:
    raw = body.encode("utf-8") if isinstance(body, str) else body
    result = _base_result(
        contract,
        raw,
        observed_at,
        resource_id=resource_id,
        requested_url=requested_url,
        final_url=final_url,
        http_status=http_status,
        observation_origin=observation_origin,
        relay_captured_by=relay_captured_by,
        live_error_reason=live_error_reason,
        relay_rejected=relay_rejected,
    )
    if http_status < 200 or http_status >= 300:
        result["reasons"] = [error_reason or (f"HTTP_{http_status}" if http_status else "TRANSPORT_FAILURE")]
        result["status"] = "SOURCE_UNAVAILABLE"
        result["review_required"] = True
        return result
    if not _content_type_ok(content_type, contract["expected_content_types"]):
        return _finish(
            result,
            {
                "transport": contract["transport"],
                "expected_content_types": sorted(_base_content_type(item) for item in contract["expected_content_types"]),
                "actual_content_type": _base_content_type(content_type),
            },
            "CONTENT_SHAPE_UNKNOWN",
            ["CONTENT_TYPE_MISMATCH"],
        )

    transport = contract["transport"]
    if contract.get("resource_id_required") and not resource_id:
        return _finish(
            result,
            {"transport": transport, "resource_id": None},
            "BREAKING_DRIFT",
            ["RESOURCE_ID_MISSING"],
        )
    if transport == "HTML_LIST_DETAIL":
        result = _observe_html(contract, raw, result, previous)
    elif transport == "RSS_LIST_DETAIL":
        result = _observe_rss(contract, raw, result, previous)
    elif transport == "HTML_LIVE_SNAPSHOT":
        result = _observe_fire_live(contract, raw, result, previous)
    elif transport == "JSON_API":
        result = _observe_json_api(contract, raw, result, previous)
    elif transport == "DATA_GOV_JSON":
        result = _observe_data_gov_json(contract, raw, result, previous)
    elif transport == "DATA_GOV_CSV":
        result = _observe_data_gov_csv(contract, raw, result, previous)
    else:
        result["reasons"] = ["UNSUPPORTED_TRANSPORT"]
    if not contract.get("resource_id_rotates"):
        _resource_drift(result, previous)
    result["review_required"] = result["status"] in {"BREAKING_DRIFT", "CONTENT_SHAPE_UNKNOWN", "SOURCE_UNAVAILABLE"} or bool(result.get("resource_id_changed"))
    return result


def _observe_html(contract: dict[str, Any], body: bytes, result: dict[str, Any], previous: dict[str, Any] | None) -> dict[str, Any]:
    try:
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        from online_collect import parse_news_list

        entries = parse_news_list(body, result["final_url"] or "https://invalid.local/", contract["id_pattern"])
    except Exception as error:
        result["reasons"] = ["HTML_LIST_ID_OR_SELECTOR_FAILED", type(error).__name__.upper()]
        result["status"] = "BREAKING_DRIFT"
        _signature(result, {"transport": contract["transport"], "parse": "failed"})
        result["review_required"] = True
        return result
    fields = sorted({key for entry in entries for key in entry})
    date_coverage = sum(entry.get("published") is not None for entry in entries)
    signature = {
        "transport": contract["transport"],
        "entry_fields": _bounded(fields),
        "date_coverage": _coverage_class(date_coverage, len(entries)),
        "id_pattern": contract["id_pattern"],
    }
    reasons: list[str] = []
    status = "NO_DRIFT"
    if set(contract["required_fields"]) - set(fields):
        status = "BREAKING_DRIFT"
        reasons.append("REQUIRED_FIELD_MISSING")
    elif contract.get("published_required", True) and date_coverage != len(entries):
        status = "BREAKING_DRIFT"
        reasons.append("REQUIRED_PUBLISHED_DATE_MISSING")
    return _list_sample_coverage(_finish(result, signature, status, reasons))


def _observe_rss(contract: dict[str, Any], body: bytes, result: dict[str, Any], previous: dict[str, Any] | None) -> dict[str, Any]:
    try:
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        from online_collect import parse_news_rss

        entries = parse_news_rss(body, result["final_url"] or "https://invalid.local/")
    except Exception as error:
        result["reasons"] = ["RSS_LIST_SHAPE_FAILED", type(error).__name__.upper()]
        result["status"] = "BREAKING_DRIFT"
        _signature(result, {"transport": contract["transport"], "parse": "failed"})
        result["review_required"] = True
        return result
    fields = sorted({key for entry in entries for key in entry})
    signature = {
        "transport": contract["transport"],
        "entry_fields": _bounded(fields),
        "date_coverage": _coverage_class(sum(entry.get("published") is not None for entry in entries), len(entries)),
    }
    missing = set(contract["required_fields"]) - set(fields)
    return _list_sample_coverage(_finish(result, signature, "BREAKING_DRIFT" if missing else "NO_DRIFT", ["REQUIRED_FIELD_MISSING"] if missing else []))


def _observe_fire_live(contract: dict[str, Any], body: bytes, result: dict[str, Any], previous: dict[str, Any] | None) -> dict[str, Any]:
    try:
        if str(ROOT) not in sys.path:
            sys.path.insert(0, str(ROOT))
        from online_collect import FireLiveValidationError, parse_fire_live

        entries = parse_fire_live(body, page_url=result["final_url"] or result["requested_url"])
    except FireLiveValidationError as error:
        result["reasons"] = [error.reason]
        result["status"] = error.status
        result["parse_diagnostics"] = error.diagnostics
        _signature(result, {"transport": contract["transport"], "parse": "failed", "validation_failure": error.reason})
        result["review_required"] = True
        return result
    except Exception as error:
        result["reasons"] = ["HTML_LIVE_SHAPE_FAILED", type(error).__name__.upper()]
        result["status"] = "BREAKING_DRIFT"
        _signature(result, {"transport": contract["transport"], "parse": "failed"})
        result["review_required"] = True
        return result
    fields = sorted({key for entry in entries for key in entry})
    signature = {
        "transport": contract["transport"],
        "entry_fields": _bounded(fields),
    }
    missing = sorted(set(contract["required_fields"]) - set(fields))
    status = "BREAKING_DRIFT" if missing else "NO_DRIFT"
    result = _finish(result, signature, status, ["REQUIRED_FIELD_MISSING"] if missing else [])
    if status in GOOD_STATUSES:
        result["window_completeness"] = "PARTIAL"
    return result


def _decode_json(body: bytes) -> Any:
    return json.loads(body.decode("utf-8-sig"))


def _observe_json_api(contract: dict[str, Any], body: bytes, result: dict[str, Any], previous: dict[str, Any] | None) -> dict[str, Any]:
    try:
        payload = _decode_json(body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return _finish(result, {"transport": contract["transport"], "parse": "invalid_json"}, "CONTENT_SHAPE_UNKNOWN", ["INVALID_JSON"])
    missing = [path for path in contract["required_paths"] if not get_path(payload, path)[0]]
    wrong_types = [
        path for path, expected in contract["type_paths"].items()
        if get_path(payload, path)[0] and type_name(get_path(payload, path)[1]) != expected
    ]
    if missing:
        reasons = ["REQUIRED_PATH_MISSING", *[f"MISSING_{path}" for path in missing]]
        if set(missing) & set(contract.get("pagination_paths", [])):
            reasons.append("PAGINATION_MARKER_MISSING")
        return _finish(result, {"transport": contract["transport"], "missing_paths": missing}, "BREAKING_DRIFT", reasons)
    if wrong_types:
        return _finish(result, {"transport": contract["transport"], "wrong_types": wrong_types}, "BREAKING_DRIFT", ["TYPE_CHANGED", *[f"TYPE_{path}" for path in wrong_types]])
    records = get_path(payload, "data.data")[1]
    if not records:
        return _finish(result, {"transport": contract["transport"], "record_fields": []}, "CONTENT_SHAPE_UNKNOWN", ["NO_RECORD_FOR_SCHEMA_CHECK"])
    if not all(isinstance(record, dict) for record in records):
        return _finish(result, {"transport": contract["transport"], "record_types": [type_name(record) for record in records]}, "BREAKING_DRIFT", ["RECORD_NOT_OBJECT"])
    fields = sorted({key for record in records for key in record})
    missing_fields = sorted(set(contract["record_required_fields"]) - set(fields))
    wrong_record_types = [
        field for field, expected in contract["record_type_fields"].items()
        if any(field in record and type_name(record[field]) != expected for record in records)
    ]
    if missing_fields:
        return _finish(result, {"transport": contract["transport"], "record_fields": _bounded(fields)}, "BREAKING_DRIFT", ["REQUIRED_FIELD_MISSING", *[f"MISSING_{field}" for field in missing_fields]])
    contract_failures = _record_contract_failures(
        contract["record_required_fields"], records, wrong_record_types
    )
    if contract_failures:
        return _finish(
            result,
            {"transport": contract["transport"], "record_fields": _bounded(fields), "record_types": _observed_types(records, fields)},
            "BREAKING_DRIFT",
            contract_failures,
        )
    extra = sorted(set(fields) - set(contract["record_required_fields"]) - set(contract.get("record_optional_fields", ())))
    status = "ADDITIVE_COMPATIBLE" if extra else "NO_DRIFT"
    reasons = ["ADDITIVE_FIELDS"] if extra else []
    signature = {
        "transport": contract["transport"],
        "record_fields": _bounded(fields),
        "record_types": _observed_types(records, fields),
        "pagination": {
            path: type_name(get_path(payload, path)[1])
            for path in contract["pagination_paths"]
            if get_path(payload, path)[0]
        },
    }
    return _apply_pagination_coverage(
        _finish(result, signature, status, reasons), contract, payload, records
    )


def _observe_data_gov_json(contract: dict[str, Any], body: bytes, result: dict[str, Any], previous: dict[str, Any] | None) -> dict[str, Any]:
    try:
        payload = _decode_json(body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return _finish(result, {"transport": contract["transport"], "parse": "invalid_json"}, "CONTENT_SHAPE_UNKNOWN", ["INVALID_JSON"])
    if not isinstance(payload, list):
        return _finish(result, {"transport": contract["transport"], "top_level": type_name(payload)}, "BREAKING_DRIFT", ["JSON_RESOURCE_NOT_ARRAY"])
    if not payload:
        return _finish(result, {"transport": contract["transport"], "record_fields": []}, "CONTENT_SHAPE_UNKNOWN", ["NO_RECORD_FOR_SCHEMA_CHECK"])
    if not all(isinstance(row, dict) for row in payload):
        return _finish(result, {"transport": contract["transport"]}, "BREAKING_DRIFT", ["RECORD_NOT_OBJECT"])
    fields = sorted({key for row in payload for key in row})
    missing = sorted(set(contract["required_fields"]) - set(fields))
    wrong_types = [
        field for field, expected in contract["field_types"].items()
        if any(field in row and type_name(row[field]) != expected for row in payload)
    ]
    if missing:
        return _finish(result, {"transport": contract["transport"], "record_fields": _bounded(fields)}, "BREAKING_DRIFT", ["REQUIRED_FIELD_MISSING", *[f"MISSING_{field}" for field in missing]])
    contract_failures = _record_contract_failures(contract["required_fields"], payload, wrong_types)
    if contract_failures:
        return _finish(
            result,
            {"transport": contract["transport"], "record_fields": _bounded(fields), "field_types": _observed_types(payload, fields)},
            "BREAKING_DRIFT",
            contract_failures,
        )
    extra = sorted(set(fields) - set(contract["required_fields"]) - set(contract.get("optional_fields", ())))
    status = "ADDITIVE_COMPATIBLE" if extra else "NO_DRIFT"
    return _finish(
        result,
        {"transport": contract["transport"], "record_fields": _bounded(fields), "field_types": _observed_types(payload, fields)},
        status,
        ["ADDITIVE_FIELDS"] if extra else [],
    )


def _observe_data_gov_csv(contract: dict[str, Any], body: bytes, result: dict[str, Any], previous: dict[str, Any] | None) -> dict[str, Any]:
    try:
        text = body.decode("utf-8-sig")
    except UnicodeDecodeError:
        return _finish(result, {"transport": contract["transport"], "parse": "unsupported_encoding"}, "CONTENT_SHAPE_UNKNOWN", ["UNSUPPORTED_ENCODING"])
    try:
        rows = list(csv.reader(io.StringIO(text)))
    except csv.Error:
        return _finish(result, {"transport": contract["transport"], "parse": "unreadable_csv"}, "CONTENT_SHAPE_UNKNOWN", ["UNPARSEABLE_CSV"])
    if not rows or not rows[0]:
        return _finish(result, {"transport": contract["transport"]}, "CONTENT_SHAPE_UNKNOWN", ["CSV_HEADER_MISSING"])
    header = rows[0]
    required = set(contract["required_fields"])
    missing = sorted(required - set(header))
    if missing:
        return _finish(result, {"transport": contract["transport"], "header": _bounded(header)}, "BREAKING_DRIFT", ["REQUIRED_HEADER_MISSING", *[f"MISSING_{field}" for field in missing]])
    if len(header) < contract["expected_column_count"]:
        return _finish(result, {"transport": contract["transport"], "header": _bounded(header)}, "BREAKING_DRIFT", ["COLUMN_COUNT_DECREASED"])
    # Blank lines are separators, not records, so they neither shift column
    # indices nor count as a data row.
    data_rows = [
        (index, row) for index, row in enumerate(rows[1:], start=1)
        if not _is_blank_separator(row)
    ]
    mismatched = [(index, len(row)) for index, row in data_rows if len(row) != len(header)]
    if mismatched:
        return _finish(
            result,
            {
                "transport": contract["transport"],
                "header": _bounded(header),
                "column_count": len(header),
                "row_column_counts": sorted({width for _, width in mismatched})[:MAX_ROW_REASONS],
            },
            "BREAKING_DRIFT",
            [
                "ROW_COLUMN_COUNT_MISMATCH",
                f"MISMATCHED_ROW_COUNT_{len(mismatched)}",
                *[f"ROW_{index}_COLUMNS_{width}" for index, width in mismatched[:MAX_ROW_REASONS]],
            ],
        )
    extra = sorted(set(header) - required)
    if not data_rows:
        return _finish(result, {"transport": contract["transport"], "header": _bounded(header), "column_count": len(header)}, "CONTENT_SHAPE_UNKNOWN", ["NO_DATA_ROWS"])
    status = "ADDITIVE_COMPATIBLE" if extra or len(header) > contract["expected_column_count"] else "NO_DRIFT"
    return _finish(
        result,
        {"transport": contract["transport"], "header": _bounded(header), "column_count": len(header)},
        status,
        ["ADDITIVE_FIELDS"] if status == "ADDITIVE_COMPATIBLE" else [],
    )


def _unknown(contract: dict[str, Any], reason: str, previous: dict[str, Any] | None = None) -> dict[str, Any]:
    result = _base_result(contract, b"", None)
    result["reasons"] = [reason]
    result["review_required"] = False
    if previous:
        result["last_known_good"] = previous.get("last_known_good")
    return result


def empty_state() -> dict[str, Any]:
    return {"schema_version": 1, "contract_version": CONTRACT_VERSION, "updated_at": None, "sources": {}}


def _state_record(result: dict[str, Any]) -> dict[str, Any]:
    record = {key: result.get(key) for key in ("contract_version", "observed_schema_fingerprint", "sample_sha256", "status", "observed_at", "resource_id")}
    # A relayed observation stays recognisable wherever it is kept.
    record.update({key: result[key] for key in PROVENANCE_KEYS if result.get(key) is not None})
    return record


def update_state(state: dict[str, Any], result: dict[str, Any]) -> dict[str, Any]:
    state = json.loads(json.dumps(state, ensure_ascii=False))
    state.setdefault("schema_version", 1)
    state.setdefault("sources", {})
    # Keep the state's top-level marker in step with the version this code
    # writes. Each source record keeps its own version, and those per-record
    # versions are what a fingerprint comparison should read.
    state["contract_version"] = CONTRACT_VERSION
    source_id = result["source_id"]
    old = state["sources"].get(source_id, {})
    current = old.get("current")
    history = list(old.get("history", []))
    if current:
        history.append(_state_record(current))
    if len(history) > 50:
        history = history[-50:]
    last_known_good = old.get("last_known_good")
    if result["status"] in GOOD_STATUSES:
        last_known_good = _state_record(result)
    state["sources"][source_id] = {
        "current": result,
        "last_known_good": last_known_good,
        "history": history,
    }
    state["updated_at"] = result["observed_at"]
    return state


def _write_state(path: Path, state: dict[str, Any]) -> None:
    """Replace the durable state atomically.

    The cron wraps the live probe in `timeout`, so a plain write can leave a
    truncated file behind. Publication state is restored by blob hash without
    parsing JSON, which would reinstall that truncation on every later run and
    fail the build permanently.
    """
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + ".tmp")
    payload = json.dumps(state, ensure_ascii=False, indent=2, sort_keys=True) + "\n"
    with temporary.open("w", encoding="utf-8") as handle:
        handle.write(payload)
        handle.flush()
        os.fsync(handle.fileno())
    os.replace(temporary, path)
    directory = os.open(path.parent, os.O_RDONLY)
    try:
        os.fsync(directory)
    except OSError:
        pass
    finally:
        os.close(directory)


def _validate_observation(item: dict[str, Any]) -> None:
    """Reject malformed replay evidence before it can reach the state file or receipt."""
    for key in ("body_base64", "body_text"):
        if key in item:
            raise ValueError(
                f"schema-drift observation has unsupported key: {key} (decode it into `body`, or use --input)"
            )
    for key, expected in OBSERVATION_KEYS.items():
        if key not in item:
            continue
        value = item[key]
        if expected == (int,) and isinstance(value, bool):
            raise ValueError(f"schema-drift observation has invalid {key}: {value!r}")
        if not isinstance(value, expected):
            raise ValueError(f"schema-drift observation has invalid {key}: {value!r}")
        # `body` is a fetched payload (the real CTX-165 CSV is megabytes); the
        # metadata strings are not, and they reach the published receipt.
        if key != "body" and isinstance(value, str) and len(value) > MAX_OBSERVATION_TEXT:
            raise ValueError(f"schema-drift observation has oversized {key}")
    observed_at = item.get("observed_at")
    if isinstance(observed_at, str):
        try:
            parsed = datetime.fromisoformat(observed_at.replace("Z", "+00:00"))
        except ValueError as error:
            raise ValueError(f"schema-drift observation has invalid observed_at: {observed_at!r}") from error
        # intel_v2.review refuses a naive timestamp, which would silently drop the
        # whole Review Inbox projection instead of rejecting the evidence.
        if parsed.tzinfo is None:
            raise ValueError(f"schema-drift observation observed_at needs a timezone: {observed_at!r}")
    unknown = sorted(set(item) - {"source_id", "body", *OBSERVATION_KEYS})
    if unknown:
        raise ValueError(f"schema-drift observation has unknown keys: {', '.join(unknown)}")


def build_receipt(
    observations: list[dict[str, Any]] | None = None,
    *,
    state: dict[str, Any] | None = None,
    contracts: dict[str, dict[str, Any]] = CONTRACTS,
) -> tuple[dict[str, Any], dict[str, Any]]:
    state = state or empty_state()
    observations_by_id: dict[str, dict[str, Any]] = {}
    for item in observations or []:
        if not isinstance(item, dict) or not isinstance(item.get("source_id"), str) or not item["source_id"].strip():
            raise ValueError("schema-drift observation requires a source_id")
        source_id = item["source_id"]
        if source_id not in contracts:
            raise ValueError(f"schema-drift observation has unknown source_id: {source_id}")
        if source_id in observations_by_id:
            raise ValueError(f"schema-drift observation has duplicate source_id: {source_id}")
        _validate_observation(item)
        observations_by_id[source_id] = item
    receipt_sources = []
    review_inbox = []
    for source_id, contract in contracts.items():
        old = state.get("sources", {}).get(source_id, {})
        # A run that could not read the resource still becomes `current`, so the
        # last-known-good record is the baseline that survives an outage. Using
        # `current` alone would silently drop RESOURCE_ID_CHANGED forever after
        # one failed probe.
        previous = old.get("last_known_good") or old.get("current")
        previous_last_known_good = copy.deepcopy(old.get("last_known_good"))
        observation = observations_by_id.get(source_id)
        if observation:
            result = observe(contract, observation.get("body", b""), previous=previous, **{key: value for key, value in observation.items() if key not in {"source_id", "body"}})
        else:
            result = _unknown(contract, "NO_CURRENT_OBSERVATION", previous)
        state = update_state(state, result)
        public_result = {key: value for key, value in result.items() if key != "body"}
        source_state = state["sources"][source_id]
        public_result["last_known_good"] = source_state.get("last_known_good")
        public_result["history_count"] = len(source_state.get("history", []))
        receipt_sources.append(public_result)
        if result.get("review_required"):
            review_inbox.append({
                "source_id": source_id,
                "status": result["status"],
                "reasons": result["reasons"],
                "observed_at": result["observed_at"],
                "state": "OPEN",
                "last_known_good": previous_last_known_good,
                **{key: result[key] for key in PROVENANCE_KEYS if result.get(key) is not None},
            })
    statuses = {item["status"] for item in receipt_sources}
    overall = "BLOCKED" if "BREAKING_DRIFT" in statuses or "SOURCE_UNAVAILABLE" in statuses else "DEGRADED" if "ADDITIVE_COMPATIBLE" in statuses else "UNKNOWN" if statuses - {"NO_DRIFT"} else "HEALTHY"
    receipt = {
        "schema_version": 1,
        "contract_version": CONTRACT_VERSION,
        "generated_at": now_iso(),
        "overall": overall,
        "sources": receipt_sources,
        "review_inbox": review_inbox,
    }
    return receipt, state


def _load_observations(path: Path) -> list[dict[str, Any]]:
    payload = json.loads(path.read_text(encoding="utf-8"))
    rows = payload.get("observations", payload) if isinstance(payload, dict) else payload
    if not isinstance(rows, list):
        raise ValueError("input must contain an observations list")
    decoded = []
    for row in rows:
        item = dict(row)
        if "body_base64" in item:
            item["body"] = base64.b64decode(item.pop("body_base64"))
        elif "body_text" in item:
            item["body"] = item.pop("body_text")
        else:
            raise ValueError(f"observation missing body: {item.get('source_id')}")
        decoded.append(item)
    return decoded


def _live_session():
    import requests
    from requests.adapters import HTTPAdapter

    class ProbeSession(requests.Session):
        # Discovery helpers pass collection-sized timeouts and sometimes retry.
        # This read-only contract probe has its own wall-clock source budget.
        _govintel_retry_budget_owned = True

        # Every HTTP answer a probe got, so a relay never hides one.
        _govintel_response_count = 0

        def request(self, method, url, **kwargs):
            kwargs["timeout"] = LIVE_REQUEST_TIMEOUT
            return super().request(method, url, **kwargs)

    session = ProbeSession()

    def count_answer(response, *_args, **_kwargs):
        # Response hooks run once the status line and headers arrive, before
        # Requests reads the body: a body that then times out still counts.
        session._govintel_response_count += 1
        return response

    session.hooks["response"].append(count_answer)
    session.headers.update({
        "User-Agent": "TaichungPoliceIntelSchemaDrift/1.0 (+public-source-monitor)",
        "Accept-Language": "zh-TW,zh;q=0.9",
    })
    session.mount("https://", HTTPAdapter(max_retries=0))
    return session


class _SourceDeadlineExceeded(BaseException):
    """Escape nested Requests retry loops without hiding a probe deadline."""


@contextmanager
def _source_deadline(seconds: float):
    # The publication CLI runs on Linux's main thread. Fail closed on an
    # unsupported caller instead of silently leaving the source unbounded.
    if not hasattr(signal, "setitimer") or threading.current_thread() is not threading.main_thread():
        raise RuntimeError("live source deadline requires a Unix main thread")
    if signal.getitimer(signal.ITIMER_REAL) != (0.0, 0.0):
        raise RuntimeError("live source deadline cannot replace an existing alarm")
    previous_handler = signal.getsignal(signal.SIGALRM)

    def expired(_signum, _frame):
        raise _SourceDeadlineExceeded()

    signal.signal(signal.SIGALRM, expired)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous_handler)


def _load_s028_module():
    path = ROOT / "canary-s028-165.py"
    spec = importlib.util.spec_from_file_location("schema_drift_s028_165", path)
    if spec is None or spec.loader is None:
        raise RuntimeError("S-028/CTX-165 canary is unavailable")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _download_listed(session, canary, dataset: dict[str, Any], resource: dict[str, Any]):
    """Download one listed file; a failure carries what a relay is judged against.

    data.gov.tw has already answered with the listing, so only answers from the
    download itself may keep a relay out. Only a transport failure or the source
    deadline carries it: a URL this repository refuses to fetch is never relayed.
    """
    import requests

    answered = getattr(session, "_govintel_response_count", None)
    try:
        return canary.get(session, resource["url"], {"newdatacenter.taichung.gov.tw"}, 120), resource["resource_id"]
    except (requests.RequestException, _SourceDeadlineExceeded) as error:
        error._govintel_relay_listing = (answered, frozenset(item["url"] for item in dataset["resources"]))
        raise


def _fetch_live_source(session, source_id: str):
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    from online_collect import API_S007, API_S009, NEWS_LIST_SOURCES, get as bounded_get, get_news_listing

    if source_id in NEWS_LIST_SOURCES:
        return get_news_listing(session, source_id), None
    if source_id == "S-007":
        return bounded_get(
            session,
            API_S007,
            source_id=source_id,
            params={"keywordList": "警察局", "pageNumber": 1, "pageSize": 200},
        ), None
    if source_id == "S-009":
        return bounded_get(
            session,
            API_S009,
            source_id=source_id,
            params={"keywordList": "警察局", "pageNumber": 1, "pageSize": 200},
        ), None

    canary = _load_s028_module()
    if source_id == "S-028":
        dataset = canary.fetch_dataset_page(
            session,
            canary.CRIME_DATASET_ID,
            "10952-01-01-2 臺中市受(處)理刑事案件-分局別",
            "newdatacenter.taichung.gov.tw",
        )
        resource = canary.latest_dated_resource(dataset["resources"], r"\b(20\d{2})-(\d{2})_")
        return _download_listed(session, canary, dataset, resource)
    if source_id == "CTX-POP":
        dataset = canary.fetch_dataset_page(
            session,
            canary.POPULATION_DATASET_ID,
            "10122-00-01-2 臺中市各區戶數、人口數按戶別及性別分",
            "newdatacenter.taichung.gov.tw",
        )
        resource = canary.latest_dated_resource(dataset["resources"], r"\b(20\d{2})_")
        return _download_listed(session, canary, dataset, resource)
    if source_id == "CTX-165":
        dataset = canary.fetch_dataset_page(
            session,
            canary.FRAUD_DATASET_ID,
            "165反詐騙諮詢專線_遭停止解析涉詐網站",
            "opdadm.moi.gov.tw",
        )
        if len(dataset["resources"]) != 1:
            raise RuntimeError(f"165 dataset resource count is {len(dataset['resources'])}")
        resource = dataset["resources"][0]
        return canary.get(session, resource["url"], {"opdadm.moi.gov.tw"}, 120), resource["resource_id"]
    raise KeyError(f"no live schema source: {source_id}")


def _response_observation(source_id: str, response, resource_id: str | None = None) -> dict[str, Any]:
    request = getattr(response, "request", None)
    return {
        "source_id": source_id,
        "body": response.content,
        "http_status": response.status_code,
        "content_type": response.headers.get("content-type", ""),
        "resource_id": resource_id,
        "observed_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "requested_url": getattr(response, "_govintel_requested_url", None) or getattr(request, "url", None) or response.url,
        "final_url": response.url,
    }


def _failed_observation(source_id: str, error: Exception) -> dict[str, Any]:
    response = getattr(error, "response", None)
    reason = f"LIVE_FETCH_{type(error).__name__.upper()}"
    if response is not None:
        observation = _response_observation(source_id, response)
        observation["error_reason"] = f"HTTP_{response.status_code}"
        return observation
    return {
        "source_id": source_id,
        "body": b"",
        # No response was ever received, so there is no status to report. 0 would
        # read as a server answer; the reason carries the transport failure.
        "http_status": 0,
        "content_type": "",
        "resource_id": None,
        "observed_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "requested_url": None,
        "final_url": None,
        "error_reason": reason,
    }


def _relay_urls(source_id: str) -> set[str]:
    if str(ROOT) not in sys.path:
        sys.path.insert(0, str(ROOT))
    from online_collect import NEWS_LIST_SOURCES

    config = NEWS_LIST_SOURCES[source_id]
    return {url for url in (config.get("list_url"), config.get("fallback_list_url")) if url}


def load_relays(paths: list[Path], *, now: datetime | None = None) -> dict[str, dict[str, Any] | str]:
    """Merge one relay file per source; a file that names no source never hides another's."""
    merged: dict[str, dict[str, Any] | str] = {}
    for path in paths:
        found = load_relay(path, now=now)
        if len(found) == 1:
            merged.update(found)
        else:
            merged = {**found, **merged}
    return merged


def load_relay(path: Path | None, *, now: datetime | None = None) -> dict[str, dict[str, Any] | str]:
    """Each relayed source's observation, or why its relay cannot stand in.

    The relay is evidence from another host, so every field it carries is
    checked against what this repository would have fetched itself.
    """
    if path is None or not path.exists():
        return {}
    try:
        return _read_relay(path, now or datetime.now(timezone.utc))
    except Exception as error:  # external evidence: never let it stop the live probe
        return {source_id: f"RELAY_UNREADABLE_{type(error).__name__.upper()}" for source_id in RELAY_SOURCES}


def _read_relay(path: Path, now: datetime) -> dict[str, dict[str, Any] | str]:
    if path.stat().st_size > RELAY_MAX_FILE_BYTES:
        return {source_id: "RELAY_FILE_OVERSIZED" for source_id in RELAY_SOURCES}
    payload = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(payload, dict):
        return {source_id: "RELAY_NOT_AN_OBJECT" for source_id in RELAY_SOURCES}
    source_id = payload.get("source_id")
    if not isinstance(source_id, str) or source_id not in RELAY_SOURCES:
        return {}

    def rejected(reason: str) -> dict[str, dict[str, Any] | str]:
        return {source_id: reason}

    if payload.get("schema") != RELAY_SCHEMA:
        return rejected("RELAY_SCHEMA_MISMATCH")
    expected_types = {
        "requested_url": str, "final_url": str, "content_type": str, "observed_at": str,
        "body_base64": str, "body_sha256": str, "captured_by": str,
    }
    for key, kind in expected_types.items():
        if not isinstance(payload.get(key), kind):
            return rejected(f"RELAY_FIELD_INVALID_{key.upper()}")
    if type(payload.get("http_status")) is not int or payload["http_status"] != 200:
        return rejected("RELAY_HTTP_STATUS_NOT_200")
    download = None
    if source_id in RELAY_DOWNLOAD_SOURCES:
        download = RELAY_DOWNLOAD_URL.fullmatch(payload["requested_url"])
        if download is None or payload["final_url"] != payload["requested_url"]:
            return rejected("RELAY_URL_NOT_IN_CATALOG")
    else:
        urls = _relay_urls(source_id)
        if payload["requested_url"] not in urls or payload["final_url"] not in urls:
            return rejected("RELAY_URL_NOT_IN_CATALOG")
    if len(payload["captured_by"]) > 64 or len(payload["content_type"]) > 256:
        return rejected("RELAY_METADATA_OVERSIZED")
    try:
        observed = datetime.fromisoformat(payload["observed_at"].replace("Z", "+00:00"))
    except ValueError:
        return rejected("RELAY_OBSERVED_AT_INVALID")
    if observed.tzinfo is None:
        return rejected("RELAY_OBSERVED_AT_NAIVE")
    age = (now - observed).total_seconds()
    if age > RELAY_MAX_AGE_SECONDS:
        return rejected("RELAY_STALE")
    if age < -RELAY_MAX_FUTURE_SECONDS:
        return rejected("RELAY_FROM_FUTURE")
    if len(payload["body_base64"]) > RELAY_MAX_BODY_BYTES * 4 // 3 + 4:
        return rejected("RELAY_BODY_OVERSIZED")
    try:
        body = base64.b64decode(payload["body_base64"], validate=True)
    except ValueError:
        return rejected("RELAY_BODY_NOT_BASE64")
    if not body or len(body) > RELAY_MAX_BODY_BYTES:
        return rejected("RELAY_BODY_SIZE")
    if sha256(body) != payload["body_sha256"].lower():
        return rejected("RELAY_BODY_HASH_MISMATCH")
    return {source_id: {
        "source_id": source_id,
        "body": body,
        "http_status": 200,
        "content_type": payload["content_type"],
        "resource_id": download.group(1) if download else None,
        "observed_at": observed.astimezone(timezone.utc).isoformat(timespec="seconds"),
        "requested_url": payload["requested_url"],
        "final_url": payload["final_url"],
        "observation_origin": RELAY_ORIGIN,
        "relay_captured_by": payload["captured_by"],
    }}


def _with_relay(
    observation: dict[str, Any],
    relay: dict[str, dict[str, Any] | str],
    *,
    responded: bool,
    listed: frozenset[str] = frozenset(),
    now: datetime | None = None,
) -> dict[str, Any]:
    """A live probe that got no HTTP response at all may be stood in for by a valid relay.

    `responded` is whether any request of the probe (a fallback or a redirect
    included) got an answer; one that did keeps its own evidence. `listed` is what
    data.gov.tw lists for a download source right now; a relay of anything else is
    refused.
    """
    source_id = observation["source_id"]
    candidate = relay.get(source_id)
    if candidate is None or responded or observation.get("http_status") != 0:
        return observation
    # the relay was read before the probes ran; it must still be recent now
    if not isinstance(candidate, str):
        age = ((now or datetime.now(timezone.utc)) - datetime.fromisoformat(candidate["observed_at"])).total_seconds()
        if age > RELAY_MAX_AGE_SECONDS:
            candidate = "RELAY_STALE"
        elif source_id in RELAY_DOWNLOAD_SOURCES and candidate["requested_url"] not in listed:
            candidate = "RELAY_RESOURCE_NOT_LISTED"
    if isinstance(candidate, str):
        print(f"SCHEMA_DRIFT_RELAY_REJECTED source={source_id} reason={candidate}", flush=True)
        return {**observation, "relay_rejected": candidate}
    print(f"SCHEMA_DRIFT_RELAY_USED source={source_id} observed_at={candidate['observed_at']}", flush=True)
    return {**candidate, "live_error_reason": observation.get("error_reason") or "LIVE_FETCH_NO_RESPONSE"}


def live_observations(*, session=None, fetch_source=None, relay=None) -> list[dict[str, Any]]:
    session = session or _live_session()
    fetch_source = fetch_source or _fetch_live_source
    # A retrying Requests adapter owns the transient retry budget. The outer
    # retry remains useful for injected/retry-free transports, without doubling
    # a production adapter's attempts or turning an HTTP failure into no status.
    import requests

    attempts = 2
    if getattr(session, "_govintel_retry_budget_owned", False) or (
        isinstance(session, requests.Session) and any(
            adapter.max_retries.total not in (0, False) for adapter in session.adapters.values()
        )
    ):
        attempts = 1
    observations = []
    for source_id in CONTRACTS:
        started_at = time.monotonic()
        # a session that cannot count its responses never lets a relay stand in
        responses_before = getattr(session, "_govintel_response_count", None)
        print(f"SCHEMA_DRIFT_SOURCE_START source={source_id}", flush=True)
        error = None
        observation = None
        deadline_exceeded = False
        try:
            with _source_deadline(LIVE_SOURCE_BUDGET_SECONDS):
                for attempt in range(attempts):
                    try:
                        response, resource_id = fetch_source(session, source_id)
                        observation = _response_observation(source_id, response, resource_id)
                        error = None
                        break
                    except Exception as caught:
                        error = caught
                        error_name = type(caught).__name__.upper()
                        if attempt < attempts - 1 and any(marker in error_name for marker in ("CONNECTION", "TIMEOUT", "PROXY")):
                            time.sleep(1)
                            continue
                        break
        except _SourceDeadlineExceeded as expired:
            error = TimeoutError("source contract probe wall-clock deadline exceeded")
            if hasattr(expired, "_govintel_relay_listing"):
                error._govintel_relay_listing = expired._govintel_relay_listing
            deadline_exceeded = True
        if error is not None:
            observation = _failed_observation(source_id, error)
            if deadline_exceeded:
                observation["error_reason"] = "LIVE_SOURCE_DEADLINE_EXCEEDED"
            responses_before, listed = getattr(error, "_govintel_relay_listing", (responses_before, frozenset()))
            responses_after = getattr(session, "_govintel_response_count", None)
            responded = responses_before is None or responses_after is None or responses_after != responses_before
            observation = _with_relay(observation, relay or {}, responded=responded, listed=listed)
        observations.append(observation)
        print(
            f"SCHEMA_DRIFT_SOURCE_END source={source_id} "
            f"http_status={observations[-1]['http_status']} "
            f"elapsed_seconds={time.monotonic() - started_at:.1f}",
            flush=True,
        )
    return observations


def interrupted_live_observations() -> list[dict[str, Any]]:
    """Fail closed when the live probe is stopped before it can write a receipt."""
    observations = []
    for source_id in CONTRACTS:
        observation = _failed_observation(source_id, TimeoutError("live collection interrupted"))
        observation["error_reason"] = "LIVE_COLLECTION_INTERRUPTED"
        observations.append(observation)
    return observations


def self_check() -> None:
    html_by_source = {
        "S-001": '<li><a href="home.jsp?mcustomize=news_view.jsp&dataserno=1">標題 115-09-10</a></li>',
        "S-032": '<li><a href="index-1.asp?Parser=9,4,20,,,,21750">標題 115-09-10</a></li>',
    }
    for source_id, html in html_by_source.items():
        result = observe(CONTRACTS[source_id], html, content_type="text/html; charset=utf-8", final_url="https://official.test/list")
        assert result["status"] == "NO_DRIFT", source_id
        assert result["window_completeness"] == "PARTIAL" and "LIST_WINDOW_NOT_PROVEN" in result["reasons"], source_id
    rss = '''<?xml version="1.0"?><rss version="2.0"><channel>
    <item iCuItem="3375296"><title>Official item</title><link>https://official.test/3375296/post</link><pubDate>Mon, 21 Sep 2026 02:57:54 GMT</pubDate></item>
    </channel></rss>'''.encode("utf-8")
    rss_result = observe(_rss_news("TEST-RSS", "Synthetic RSS parser check"), rss, content_type="application/xml", final_url="https://official.test/rss")
    assert rss_result["status"] == "NO_DRIFT"
    assert rss_result["window_completeness"] == "PARTIAL" and "LIST_WINDOW_NOT_PROVEN" in rss_result["reasons"]
    fire_live = """<div class='update'>最後異動時間：2026-09-21 19:24:23</div>
    <ul class='list rwd-table'><li class='list_head'>標題</li><li>
    <span data-th='受理時間：'>2026/09/21 19:21:44</span>
    <span data-th='案類：'>緊急救護</span><span data-th='案別'>車禍</span>
    <span data-th='發生地點：'>北屯區軍榮二街</span><span data-th='派遣分隊：'>東山分隊</span>
    <span data-th='執行狀況：'></span></li></ul>"""
    fire_result = observe(CONTRACTS["S-031"], fire_live, content_type="text/html", final_url="https://official.test/caselist")
    assert fire_result["status"] == "NO_DRIFT" and fire_result["window_completeness"] == "PARTIAL"
    broken_html = observe(CONTRACTS["S-001"], b"<html><body>200 but changed</body></html>", content_type="text/html")
    assert broken_html["status"] == "BREAKING_DRIFT" and broken_html["window_completeness"] == "PARTIAL"

    api = {"success": True, "data": {"data": [{"proceedingsId": "p1", "date": "2026-09-10T00:00:00", "speaker": "甲", "content": "內容"}], "totalPages": 1, "totalCount": 1}}
    good_api = observe(CONTRACTS["S-007"], json.dumps(api), content_type="application/json")
    assert good_api["status"] == "NO_DRIFT"
    added = dict(api)
    added["data"] = {**api["data"], "data": [{**api["data"]["data"][0], "newField": "safe"}]}
    assert observe(CONTRACTS["S-007"], json.dumps(added), content_type="application/json")["status"] == "ADDITIVE_COMPATIBLE"
    no_page = json.loads(json.dumps(api))
    no_page["data"].pop("totalPages")
    missing_page = observe(CONTRACTS["S-007"], json.dumps(no_page), content_type="application/json")
    assert missing_page["status"] == "BREAKING_DRIFT" and missing_page["window_completeness"] == "PARTIAL"
    assert observe(CONTRACTS["S-007"], json.dumps({"error": "temporarily unavailable"}), content_type="application/json")["status"] == "BREAKING_DRIFT"

    rows = [{"項目": "x", "欄位名稱": "y", "數值": "1", "資料時間日期": "2026-09-01", "資料週期": "月"}]
    json_result = observe(CONTRACTS["S-028"], json.dumps(rows), content_type="application/json", resource_id="r1")
    assert json_result["status"] == "NO_DRIFT"
    assert observe(CONTRACTS["S-028"], json.dumps([{**rows[0], "數值": 1}]), content_type="application/json", resource_id="r1")["status"] == "BREAKING_DRIFT"
    changed_resource = observe(CONTRACTS["S-028"], json.dumps(rows), content_type="application/json", resource_id="r2", previous=json_result)
    assert changed_resource["resource_id_changed"] and changed_resource["status"] == "ADDITIVE_COMPATIBLE"
    csv_body = "民國年月,網域,網站性質,法律依據,聲請單位\n11509,a.test,其他,法規,機關\n"
    assert observe(CONTRACTS["CTX-165"], csv_body, content_type="text/csv", resource_id="r1")["status"] == "NO_DRIFT"
    bad_csv = observe(CONTRACTS["CTX-165"], "民國年月,網域\n11509,a.test\n", content_type="text/csv", resource_id="r1")
    assert bad_csv["status"] == "BREAKING_DRIFT"

    receipt, state = build_receipt([], state=empty_state(), contracts={"S-007": CONTRACTS["S-007"]})
    assert receipt["overall"] == "UNKNOWN"
    good = observe(CONTRACTS["S-007"], json.dumps(api), content_type="application/json")
    state = update_state(empty_state(), good)
    failed = observe(CONTRACTS["S-007"], json.dumps({"error": "x"}), content_type="application/json", previous=good)
    state = update_state(state, failed)
    assert state["sources"]["S-007"]["last_known_good"]["observed_schema_fingerprint"] == good["observed_schema_fingerprint"]
    assert state["sources"]["S-007"]["history"]
    print(f"SCHEMA_DRIFT_SELF_CHECK_OK sources={len(CONTRACTS)} lkg_preserved=true fail_closed=true")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--input", type=Path)
    source.add_argument("--live", action="store_true")
    source.add_argument("--live-interrupted-receipt", action="store_true")
    parser.add_argument("--state", type=Path, default=DEFAULT_STATE)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--preserve-state", action="store_true",
                        help="Write a fresh observation receipt without advancing durable schema state")
    parser.add_argument("--relay", type=Path, action="append", default=[],
                        help="A Taiwan-host relay observation (repeatable); used with --live only when a source got no response")
    parser.add_argument("--self-check", action="store_true")
    args = parser.parse_args(argv)
    if args.relay and not args.live:
        parser.error("--relay requires --live")
    if args.self_check:
        self_check()
        return 0
    state = json.loads(args.state.read_text(encoding="utf-8")) if args.state.exists() else empty_state()
    observations = (
        live_observations(relay=load_relays(args.relay)) if args.live
        else interrupted_live_observations() if args.live_interrupted_receipt
        else _load_observations(args.input) if args.input
        else []
    )
    receipt, next_state = build_receipt(observations, state=state)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(receipt, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    # Persist whenever observations were actually collected, otherwise the
    # last-known-good, the fingerprint history and resource-id drift can never
    # survive a run. The interrupted fallback deliberately leaves the state
    # untouched: it records no observation worth keeping. Pending publication
    # replay also preserves the exact durable bundle while emitting a fresh
    # receipt from the current observations and the stored baseline.
    if (args.input or args.live) and not args.preserve_state:
        _write_state(args.state, next_state)
    print(f"SCHEMA_DRIFT_RECEIPT_OK overall={receipt['overall']} sources={len(receipt['sources'])} output={args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
