#!/usr/bin/env python3
"""Keep one assigned GitHub issue open while the publication is failing.

The first failure opens the issue, later failures rewrite its body and comment
only when a new phase fails, a verified recovery comments and closes it, and the
next failure opens a new one.

The receipt proves API delivery and exact readback. It never claims that a human
read the alert, that a source recovered, or that formal data admission passed.
"""
from __future__ import annotations

import argparse
from datetime import datetime, timezone
import hashlib
import json
import os
from pathlib import Path
import re
from urllib.request import HTTPRedirectHandler, Request, build_opener

REPOSITORY = "Reese-max/taichung-police-intel"
ASSIGNEE = "Reese-max"
LABEL = "publication-alert"
TITLE_PREFIX = "發布告警："
API_BASE = f"https://api.github.com/repos/{REPOSITORY}/"
SCOPES = {"PRODUCTION_PUBLICATION", "ISOLATED_ARTIFACT_UPLOAD_DRILL"}
PHASES = {"RESTORE", "COLLECT", "V1", "V2", "V2_VERIFY", "SCHEMA_DRIFT", "VERIFY",
          "PRESERVE", "PAGES_UPLOAD", "EVIDENCE", "WORKER_DEPLOY", "PAGES_DEPLOY",
          "PUBLIC_VERIFY", "QUERY_VERIFY"}
STATES = {"success", "failure", "cancelled", "skipped", "unknown"}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, msg, headers, newurl):
        return None


def api(path, payload=None, method=None):
    token = os.environ.get("GITHUB_TOKEN")
    if not token:
        raise ValueError("GITHUB_TOKEN is required for delivery")
    request = Request(API_BASE + path, method=method or ("GET" if payload is None else "POST"),
        data=json.dumps(payload).encode() if payload is not None else None,
        headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json",
                 "Content-Type": "application/json", "User-Agent": "GovIntelPublicationAlert/1.0"})
    with build_opener(NoRedirect()).open(request, timeout=30) as response:
        raw = response.read(2 * 1024 * 1024 + 1)
        if len(raw) > 2 * 1024 * 1024:
            raise ValueError("GitHub response exceeds byte budget")
        return json.loads(raw)


def validate_health(health):
    if health.get("kind") != "GOVINTEL_RUNTIME_HEALTH_RECEIPT":
        raise ValueError("a runtime health receipt is required")
    if os.environ.get("GITHUB_REPOSITORY") != REPOSITORY:
        raise ValueError("alert destination does not match the executing repository")
    for name, env_name in (("run_id", "GITHUB_RUN_ID"), ("run_attempt", "GITHUB_RUN_ATTEMPT")):
        value = health.get(name)
        if not isinstance(value, str) or not re.fullmatch(r"[0-9]{1,20}", value) or value != os.environ.get(env_name):
            raise ValueError(f"receipt {name} must match the actual workflow")
    phases, jobs = health.get("phase_results"), health.get("job_results")
    if not isinstance(phases, dict) or set(phases) != PHASES or any(value not in STATES for value in phases.values()):
        raise ValueError("receipt must contain the known publication phases")
    if not isinstance(jobs, dict) or set(jobs) != {"BUILD_RESULT", "DEPLOY_RESULT"} or any(value not in STATES for value in jobs.values()):
        raise ValueError("receipt must contain actual job outcomes")
    instant = datetime.fromisoformat(health["observed_at"].replace("Z", "+00:00"))
    if instant.tzinfo is None:
        raise ValueError("receipt observation must include timezone")


def failure_phases(health):
    result = [key for key, value in {**health["phase_results"], **health["job_results"]}.items()
              if value in {"failure", "cancelled"}]
    if health.get("schema_drift_overall") == "BLOCKED" and "SCHEMA_DRIFT" not in result:
        result.append("SCHEMA_DRIFT")
    return sorted(result)


def recovered(health, scope):
    if failure_phases(health):
        return False
    if scope == "ISOLATED_ARTIFACT_UPLOAD_DRILL":
        return health["phase_results"]["PAGES_UPLOAD"] == "success"
    # A rights-blocked query can still have a verified deployment. Source and
    # governance gates remain separate from infrastructure recovery.
    return health.get("public_data_verified") is True and health.get("query_deployment_verified") is True


def drift_summary(receipt):
    """Separate unreachable sources from sources whose format really changed.

    Only identifiers matching these patterns reach the public issue.
    """
    unreachable, changed = [], []
    for source in receipt["sources"]:
        source_id = source.get("source_id")
        if not isinstance(source_id, str) or not re.fullmatch(r"[A-Z0-9-]{1,20}", source_id):
            continue
        if source.get("status") == "SOURCE_UNAVAILABLE":
            details = [reason for reason in source.get("reasons", [])
                       if isinstance(reason, str) and re.fullmatch(r"[A-Z0-9_]{1,60}", reason)]
            last_good = (source.get("last_known_good") or {}).get("observed_at")
            if isinstance(last_good, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}T[0-9:.+Z-]{1,30}", last_good):
                details.append(f"最後正常 {last_good[:10]}")
            unreachable.append((source_id, "、".join(details)))
        elif source.get("status") == "BREAKING_DRIFT":
            changed.append((source_id, ""))
    return {"unreachable": unreachable, "changed": changed}


def open_alert_issues(request, marker):
    """Open alert issues of one scope, oldest first; the marker identifies them, not a number or a label."""
    rows = request("issues?state=open&creator=github-actions%5Bbot%5D&sort=created&direction=asc&per_page=100")
    if not isinstance(rows, list):
        raise ValueError("issue list is invalid")
    if len(rows) >= 100:
        raise ValueError("issue pagination exceeds bounded delivery budget")
    return [row for row in rows if marker in (row.get("body") or "") and "pull_request" not in row
            and row.get("user", {}).get("login") == "github-actions[bot]"]


def failure_labels(failures, drift):
    labels = []
    for phase in failures:
        if phase == "SCHEMA_DRIFT" and (drift["unreachable"] or drift["changed"]):
            if drift["unreachable"]:
                labels.append("來源連不上")
            if drift["changed"]:
                labels.append("來源格式改變")
        else:
            labels.append(phase)
    return labels


def deliver(health, *, scope, drift=None, request=api):
    validate_health(health)
    if scope not in SCOPES:
        raise ValueError("unknown alert scope")
    if os.environ.get("GITHUB_ACTIONS") != "true":
        raise ValueError("delivery must run in the actual GitHub workflow")
    failures = failure_phases(health)
    if not failures and not recovered(health, scope):
        return {"status": "NO_INFRASTRUCTURE_RECOVERY_PROOF", "delivered": False, "human_acknowledged": None}
    marker = f"<!-- govintel-publication-alert:v2:{scope} -->"
    issues = open_alert_issues(request, marker)
    if not failures and not issues:
        return {"status": "NO_OPEN_ALERT", "delivered": False, "human_acknowledged": None}
    run_url = f"https://github.com/{REPOSITORY}/actions/runs/{health['run_id']}/attempts/{health['run_attempt']}"
    lines = [marker, f"範圍：`{scope}`；[{'最近一次失敗' if failures else '恢復'}的 workflow]({run_url})。"]
    if scope == "ISOLATED_ARTIFACT_UPLOAD_DRILL":
        lines.append("這是隔離的 artifact 上傳故障／恢復演練；未修改正式 Pages、Worker、來源或資料分支。")
    title = None
    if failures:
        drift = drift or {"unreachable": [], "changed": []}
        labels = failure_labels(failures, drift)
        title = TITLE_PREFIX + "、".join(labels)
        lines.append("失敗／取消階段：" + "、".join(f"`{phase}`" for phase in failures) + "。")
        if "SCHEMA_DRIFT" in failures:
            for heading, rows in (("來源連不上（沒有取得內容，不代表格式改變）", drift["unreachable"]),
                                  ("來源格式改變", drift["changed"])):
                if rows:
                    lines.append(heading + "：\n" + "\n".join(
                        f"- `{source_id}`" + (f"（{detail}）" if detail else "") for source_id, detail in rows))
    else:
        lines.insert(1, "### 發布已恢復正常")
    for key, length in (("state_commit", 40), ("generation_id", 64)):
        value = health.get(key)
        if isinstance(value, str) and re.fullmatch(r"[0-9a-f]{" + str(length) + "}", value):
            lines.append(f"{key}：`{value}`。")
    url = health.get("evidence_url")
    prefix = f"https://github.com/{REPOSITORY}/actions/runs/{health['run_id']}/artifacts/"
    if (health["phase_results"]["EVIDENCE"] == "success" and isinstance(url, str) and
            re.fullmatch(re.escape(prefix) + r"[0-9]{1,20}", url)):
        lines.append(f"已保存的 evidence artifact：<{url}>。")
    else:
        lines.append("未取得成功上傳的 evidence artifact 連結；請由上述 workflow 檢查日誌。")
    if failures:
        lines.append("故障期間只更新本文，出現新的失敗階段才留言；恢復時會留言並關閉，下次故障另開新 issue。")
    lines.append("來源、授權、資料時效及真人驗收不由本告警批准。")
    body = "\n\n".join(lines)

    comment_id = None
    if failures:
        action = "UPDATED" if issues else "CREATED"
        if issues:
            number = issues[0]["number"]
            assignees = [row.get("login") for row in issues[0].get("assignees") or []]
            # Rewriting an issue notifies nobody, so a long outage would hide a second failure.
            known = (issues[0].get("title") or "").removeprefix(TITLE_PREFIX).split("、")
            added = [label for label in labels if label not in known]
            if added:
                comment_id = request(f"issues/{number}/comments", {
                    "body": f"出現新的失敗階段：{'、'.join(added)}。[這次的 workflow]({run_url})。"}).get("id")
            request(f"issues/{number}", {"title": title, "body": body,
                                         "assignees": list(dict.fromkeys([*assignees, ASSIGNEE]))}, "PATCH")
        else:
            number = request("issues", {"title": title, "body": body, "labels": [LABEL],
                                        "assignees": [ASSIGNEE]}).get("number")
            if type(number) is not int or number <= 0:
                raise ValueError("issue creation lacks a number")
        readback = request(f"issues/{number}")
        if readback.get("number") != number or readback.get("body") != body or readback.get("state") != "open":
            raise ValueError("alert readback mismatch")
        # GitHub drops assignees it does not accept without an error, and nobody is notified then.
        if ASSIGNEE not in [row.get("login") for row in readback.get("assignees") or []]:
            raise ValueError("alert is not assigned")
    else:
        action = "CLOSED"
        for issue in issues:
            number = issue["number"]
            # A retry after a failed close must not repeat the comment.
            comments = request(f"issues/{number}/comments?per_page=100")
            comment = next((row for row in comments if row.get("body") == body), None) or request(
                f"issues/{number}/comments", {"body": body})
            comment_id = comment.get("id")
            if request(f"issues/comments/{comment_id}").get("body") != body:
                raise ValueError("alert readback mismatch")
            request(f"issues/{number}", {"state": "closed", "state_reason": "completed"}, "PATCH")
            readback = request(f"issues/{number}")
            if readback.get("state") != "closed":
                raise ValueError("alert readback mismatch")
    return {"schema_version": 2, "status": "DELIVERED_READBACK_VERIFIED", "delivered": True,
            "channel": "GITHUB_ISSUE", "repository": REPOSITORY, "issue": number, "action": action,
            "issue_url": f"https://github.com/{REPOSITORY}/issues/{number}", "comment_id": comment_id,
            "assigned": ASSIGNEE in [row.get("login") for row in readback.get("assignees") or []],
            "scope": scope, "mode": "FAILURE" if failures else "RECOVERY",
            "run_id": health["run_id"], "run_attempt": health["run_attempt"], "failed_phases": failures,
            "body_sha256": hashlib.sha256(body.encode()).hexdigest(),
            "verified_at": datetime.now(timezone.utc).isoformat(), "human_acknowledged": None}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--health", required=True, type=Path)
    parser.add_argument("--scope", choices=sorted(SCOPES), default="PRODUCTION_PUBLICATION")
    parser.add_argument("--drift-receipt", type=Path,
                        help="schema-drift.json of the same run; optional detail for SCHEMA_DRIFT")
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    drift = None
    if args.drift_receipt is not None:
        try:
            drift = drift_summary(json.loads(args.drift_receipt.read_text(encoding="utf-8")))
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            print("DRIFT_RECEIPT_UNAVAILABLE")  # the alert still goes out, without per-source detail
    try:
        receipt = deliver(json.loads(args.health.read_text(encoding="utf-8")), scope=args.scope, drift=drift)
        code = 0
    except Exception as error:
        # Do not expose token-bearing requests, server bodies, or arbitrary logs.
        receipt = {"schema_version": 1, "status": "ALERT_DELIVERY_FAILED", "delivered": False,
                   "error_type": type(error).__name__, "human_acknowledged": None}
        code = 1
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(receipt["status"])
    return code


if __name__ == "__main__":
    raise SystemExit(main())
