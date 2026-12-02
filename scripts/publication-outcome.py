"""Report actual CI phases without equating action success with live verification."""
from __future__ import annotations
import argparse
import hashlib
from datetime import datetime, timezone
import importlib.util
import json
import os
from pathlib import Path
import re
import sys
from typing import Mapping

PHASES = ("RESTORE", "COLLECT", "V1", "V2", "V2_VERIFY", "SCHEMA_DRIFT", "VERIFY", "PRESERVE", "PAGES_UPLOAD", "EVIDENCE", "WORKER_DEPLOY", "PAGES_DEPLOY", "PUBLIC_VERIFY", "QUERY_VERIFY")
OUTCOMES = {"success", "failure", "cancelled", "skipped"}
PHASE_TO_HEALTH = {
    "success": "SUCCESS",
    "failure": "FAILED",
    "cancelled": "FAILED",
    "skipped": "SKIPPED",
    "unknown": "UNKNOWN",
}


def phase_value(env: Mapping[str, str], key: str) -> str:
    value = env.get(key, "skipped" if key == "QUERY_VERIFY" else "")
    return value if value in OUTCOMES else "unknown"


def retained_evidence_url(env: Mapping[str, str]) -> str | None:
    url = env.get("EVIDENCE_URL", "")
    match = re.fullmatch(r"https://github\.com/Reese-max/taichung-police-intel/actions/runs/([0-9]{1,20})/artifacts/[0-9]{1,20}", url)
    if (phase_value(env, "EVIDENCE") == "success" and match and
            (not env.get("GITHUB_RUN_ID") or match[1] == env["GITHUB_RUN_ID"])):
        return url
    return None


def pages_deploy_value(env: Mapping[str, str]) -> str:
    """Use the Pages action outcome; older callers only reported the job result."""
    return phase_value(env, "PAGES_DEPLOY" if "PAGES_DEPLOY" in env else "DEPLOY_RESULT")


def load_system_health():
    path = Path(__file__).with_name("system-health.py")
    spec = importlib.util.spec_from_file_location("publication_runtime_system_health", path)
    if spec is None or spec.loader is None:
        raise ValueError("system health module is unavailable")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def query_readiness(env: Mapping[str, str]) -> tuple[str | None, bool]:
    if "QUERY_READINESS" not in env:
        return None, False  # Older reports did not retain a formal admission result.
    readiness = env.get("QUERY_READINESS")
    production = env.get("QUERY_PRODUCTION_VERIFIED")
    if phase_value(env, "QUERY_VERIFY") == "success":
        if readiness == "RIGHTS_BLOCKED" and production == "false":
            return readiness, False
        if readiness == "EVIDENCE_LOCATOR_VERIFIED" and production == "true":
            return readiness, True
    return "VERIFICATION_FAILED", False


def publication_data(env: Mapping[str, str], evidence: Path) -> tuple[dict, dict]:
    """Read data only from this run's artifact; never restore or execute it.

    The checkpoint digest binds all eight state files, not a reused collection
    name. Re-derive the two data stages and compare the retained system receipt
    so an older or modified system-health file cannot green a partial snapshot.
    """
    spec = importlib.util.spec_from_file_location(
        "publication_data_checkpoint", Path(__file__).with_name("publication-state-branch.py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    bundle = module.read_working_bundle(evidence)
    expected = env.get("GENERATION_ID", "")
    if not re.fullmatch(r"[0-9a-f]{64}", expected) or module.generation(bundle) != expected:
        raise ValueError("DATA_RECEIPT_GENERATION_MISMATCH")
    system_path = module.safe_target(evidence, "apps/web/public/data/system-health.json")
    system_bytes = system_path.read_bytes()
    if len(system_bytes) > module.MAX_FILE_BYTES:
        raise ValueError("DATA_RECEIPT_TOO_LARGE")
    system_hash = hashlib.sha256(system_bytes).hexdigest()
    if system_hash != env.get("EXPECTED_SYSTEM_HEALTH_SHA256"):
        raise ValueError("DATA_RECEIPT_SYSTEM_HASH_MISMATCH")
    system = json.loads(system_bytes)
    status = json.loads(bundle["apps/web/public/data/source-status.json"])
    brief = json.loads(bundle["apps/web/public/data/v2-daily-brief.json"])
    health = load_system_health()
    policy = health.load_current_policy()
    stages = [health.normalize_stage(row) for row in health.current_publication_stages(
        status, brief, policy, {}, {}, {})
        if row["stage"] in {"collection", "canonical_validation"}]
    retained = system.get("stages")
    if (system.get("schema_version") != 1 or not isinstance(retained, list)
            or system.get("policy") != health.policy_binding(policy)):
        raise ValueError("DATA_RECEIPT_POLICY_MISMATCH")
    for row in stages:
        matches = [item for item in retained if isinstance(item, dict)
                   and item.get("lane") == row["lane"] and item.get("stage") == row["stage"]]
        if len(matches) != 1 or matches[0] != row:
            raise ValueError("DATA_RECEIPT_SYSTEM_MISMATCH")
    data_status = health.lane_health("publication", stages + [
        {"stage": name, "outcome": "SUCCESS"} for name in ("deployment", "public_http_verification")])
    collection = next(row for row in stages if row["stage"] == "collection")
    receipt = {"status": data_status, "verification": "VERIFIED", "stages": stages,
               "generation_id": expected, "collection_run_id": collection.get("generation_id"),
               "source_gaps": collection.get("source_warnings", []),
               "system_health_sha256": system_hash}
    sources, exact_coverage = health.source_coverage(status.get("sources"), set(policy["active_source_ids"]))
    context = {}
    if exact_coverage and collection["outcome"] != "FAILED":
        context = {"sources": sources, "source_policy": health.load_source_policy()}
    return receipt, context


def runtime_health(env: Mapping[str, str], *, observed_at: str | None = None,
                   data_evidence: Path | None = None) -> dict:
    """Build a receipt from workflow outcomes without inventing phase timestamps."""
    observed_at = observed_at or datetime.now(timezone.utc).isoformat()
    generation_id = env.get("GENERATION_ID") or None
    state_commit = env.get("STATE_COMMIT") or None

    def stage(lane: str, name: str, outcome: str, error_class: str | None = None) -> dict:
        row = {"lane": lane, "stage": name, "outcome": PHASE_TO_HEALTH[outcome]}
        if generation_id:
            row["generation_id"] = generation_id
        if state_commit:
            row["state_commit"] = state_commit
        if error_class:
            row["error_class"] = error_class
        return row

    collect = phase_value(env, "COLLECT")
    schema = phase_value(env, "SCHEMA_DRIFT")
    schema_overall = env.get("SCHEMA_DRIFT_OVERALL", "").strip().upper()
    schema_error = None
    if schema == "success" and schema_overall == "BLOCKED":
        schema = "failure"
        schema_error = "SOURCE_CONTRACT_DRIFT"
    elif schema == "success" and schema_overall not in {"", "HEALTHY", "DEGRADED"}:
        schema = "unknown"
        schema_error = "SOURCE_CONTRACT_UNVERIFIED"
    validation = [phase_value(env, key) for key in ("V1", "V2", "V2_VERIFY", "VERIFY")]
    if all(value == "success" for value in validation):
        validation_outcome, validation_error = "success", None
    elif any(value in {"failure", "cancelled"} for value in validation):
        validation_outcome, validation_error = "failure", "CANONICAL_VALIDATION_FAILED"
    elif all(value == "unknown" for value in validation):
        validation_outcome, validation_error = "unknown", "CANONICAL_VALIDATION_NOT_REPORTED"
    else:
        validation_outcome, validation_error = "unknown", "CANONICAL_VALIDATION_INCOMPLETE"

    deploy = pages_deploy_value(env)
    preserve = phase_value(env, "PRESERVE")
    deployment_outcome = deploy
    deployment_error = ("DEPLOY_ACTION_FAILED" if deploy in {"failure", "cancelled"}
                        else "DEPLOYMENT_NOT_RUN" if deploy == "skipped" else None)
    if preserve in {"failure", "cancelled"}:
        deployment_outcome, deployment_error = preserve, "PUBLICATION_STATE_PUSH_FAILED"
    public_verify = phase_value(env, "PUBLIC_VERIFY")
    query_verify = phase_value(env, "QUERY_VERIFY")
    stages = [
        stage("discovery", "source_contracts", schema, schema_error or ("SCHEMA_DRIFT_NOT_VERIFIED" if schema != "success" else None)),
        stage("publication", "collection", collect, "COLLECTION_NOT_RUN" if collect == "skipped" else None),
        stage("publication", "canonical_validation", validation_outcome, validation_error),
        stage("publication", "deployment", deployment_outcome, deployment_error),
        stage("publication", "public_http_verification", public_verify,
              "PUBLIC_HTTP_NOT_VERIFIED" if public_verify != "success" else None),
        stage("query", "mcp_web_query", query_verify,
              "QUERY_RUNTIME_NOT_VERIFIED" if query_verify != "success" else None),
    ]
    data = {"status": "UNKNOWN", "verification": "UNVERIFIED", "source_gaps": []}
    health_context = {}
    # Legacy library callers can still inspect CI stages. The workflow always
    # requires bound evidence; missing artifacts must produce an unknown lane.
    if data_evidence is not None or env.get("DATA_EVIDENCE_REQUIRED") == "true":
        try:
            if data_evidence is None:
                raise ValueError("DATA_RECEIPT_MISSING")
            data, data_context = publication_data(env, data_evidence)
            if collect in {"success", "skipped"}:
                health_context = data_context
            replacements = {row["stage"]: row for row in data["stages"]}
            stages = [replacements.get(row["stage"], row)
                      if row["outcome"] in {"SUCCESS", "SKIPPED"} else row for row in stages]
        except (OSError, ValueError, KeyError, TypeError, AttributeError, RuntimeError) as error:
            data["error_class"] = "DATA_RECEIPT_UNVERIFIED"
            allowed = {"DATA_RECEIPT_GENERATION_MISMATCH", "DATA_RECEIPT_POLICY_MISMATCH",
                       "DATA_RECEIPT_SYSTEM_MISMATCH", "DATA_RECEIPT_SYSTEM_HASH_MISMATCH",
                       "DATA_RECEIPT_TOO_LARGE", "DATA_RECEIPT_MISSING"}
            data["reason"] = str(error) if isinstance(error, ValueError) and str(error) in allowed else "DATA_RECEIPT_INVALID_OR_MISSING"
            for row in stages:
                if row["stage"] in {"collection", "canonical_validation"} and row["outcome"] != "FAILED":
                    row.update(outcome="UNKNOWN", error_class="DATA_RECEIPT_UNVERIFIED")
    if "PAGES_UPLOAD" in env:
        upload = phase_value(env, "PAGES_UPLOAD")
        stages.append(stage("publication", "publication_build", upload,
                            "PUBLICATION_BUILD_FAILED" if upload in {"failure", "cancelled"} else None))
    if "WORKER_DEPLOY" in env:
        worker = phase_value(env, "WORKER_DEPLOY")
        stages.append(stage("query", "worker_deployment", worker,
                            "WORKER_DEPLOYMENT_NOT_VERIFIED" if worker != "success" else None))
    readiness, production_verified = query_readiness(env)
    if readiness is not None:
        formal = {"lane": "query", "stage": "formal_query_admission", "outcome": "SUCCESS" if production_verified else "UNKNOWN"}
        if not production_verified:
            formal["error_class"] = "RIGHTS_BLOCKED" if readiness == "RIGHTS_BLOCKED" else "QUERY_READINESS_NOT_VERIFIED"
        stages.append(formal)
    health = load_system_health().build_health(stages, context=health_context)
    health.update({
        "kind": "GOVINTEL_RUNTIME_HEALTH_RECEIPT",
        "observed_at": observed_at,
        "run_id": env.get("GITHUB_RUN_ID") or None,
        "run_attempt": env.get("GITHUB_RUN_ATTEMPT") or None,
        "generation_id": generation_id,
        "state_commit": state_commit,
        "evidence_url": retained_evidence_url(env),
        "schema_drift_overall": schema_overall or None,
        "query_readiness": readiness,
        "production_verified": production_verified,
        "query_deployment_verified": query_verify == "success" and readiness in {"RIGHTS_BLOCKED", "EVIDENCE_LOCATOR_VERIFIED"},
        "public_data_verified": phase_value(env, "BUILD_RESULT") == "success" and deploy == "success" and public_verify == "success",
        "deployment_status": "VERIFIED" if deploy == public_verify == "success" else "UNVERIFIED",
        "data_status": data["status"],
        "data_receipt": {key: value for key, value in data.items() if key != "stages"},
        "job_results": {key: phase_value(env, key) for key in ("BUILD_RESULT", "DEPLOY_RESULT")},
        "phase_results": {key: deploy if key == "PAGES_DEPLOY" else phase_value(env, key) for key in PHASES},
    })
    return health


def write_runtime_health(env: Mapping[str, str], target: Path, *, data_evidence: Path | None = None) -> dict:
    receipt = runtime_health(env, data_evidence=data_evidence)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(receipt, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    return receipt


def report(env: Mapping[str, str]) -> tuple[str, int]:
    def outcome(key: str) -> str:
        if key == "PAGES_DEPLOY":
            return pages_deploy_value(env)
        value = env.get(key, "")
        return value if value in OUTCOMES else "unknown"

    build, deploy = outcome("BUILD_RESULT"), outcome("DEPLOY_RESULT")
    publication_passed = build == outcome("PAGES_DEPLOY") == "success"
    if "PUBLIC_VERIFY" in env and outcome("PUBLIC_VERIFY") != "success":
        publication_passed = False
    verified = publication_passed and outcome("PUBLIC_VERIFY") == "success"
    passed = publication_passed and deploy == "success"
    if "WORKER_DEPLOY" in env and outcome("WORKER_DEPLOY") != "success":
        passed = False
    if "QUERY_VERIFY" in env and outcome("QUERY_VERIFY") != "success":
        passed = False
    readiness, production_verified = query_readiness(env)
    if readiness == "VERIFICATION_FAILED":
        passed = False
    state = "PUBLIC_DATA_VERIFIED" if verified else "DEPLOY_ACTION_SUCCEEDED_UNVERIFIED_HTTP" if publication_passed else "PUBLICATION_NOT_CONFIRMED"
    lines = ["## Publication outcome", f"State: `{state}`", "", "| Phase | Result |", "|---|---|",
             f"| build | {build} |", f"| deploy | {deploy} |"]
    lines.extend(f"| {key.lower()} | {outcome(key)} |" for key in PHASES)
    if readiness is not None:
        lines.append(f"\nQuery readiness: `{readiness}`; `production_verified={str(production_verified).lower()}`.")
        if readiness == "RIGHTS_BLOCKED":
            lines.append("The deployment and release binding passed, but formal queries remain rights-blocked. Zero returned evidence does not mean no events; source rights and freshness still require attention.")
        elif readiness == "VERIFICATION_FAILED":
            lines.append("No consistent formal query readiness receipt is available; step success cannot establish data admission.")
    url = retained_evidence_url(env)
    if url:
        lines.append(f"\nRetained evidence: <{url}>")
    else:
        lines.append("\nNo successful evidence-upload receipt is available. Inspect the job logs; do not assume an artifact exists.")
    if verified:
        lines.append("\nThe exact public data files passed anonymous HTTP/hash verification and checkpoint acknowledgement. This does not attest every frontend asset or upstream freshness.")
    else:
        lines.append("\nAction success alone is not anonymous HTTP/version/hash validation. No new published-state receipt is asserted here.")
    if not publication_passed:
        lines.append("The current served version is unverified; do not report zero new events or assume deployment succeeded. Keep the last verified snapshot and its age visible.")
    elif not passed:
        lines.append("Public data verification is retained separately from downstream failures. The deploy job or Query Gateway did not complete successfully; the workflow remains failed.")
    return "\n".join(lines) + "\n", 0 if passed else 1


def main(argv=None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--health-output", type=Path)
    parser.add_argument("--data-evidence", type=Path)
    args = parser.parse_args(argv)
    if (args.data_evidence is not None or os.environ.get("DATA_EVIDENCE_REQUIRED") == "true") and not args.health_output:
        parser.error("bound data evidence requires --health-output")
    text, code = report(os.environ)
    data_unverified = False
    if args.health_output:
        try:
            receipt = write_runtime_health(os.environ, args.health_output, data_evidence=args.data_evidence)
            text += f"\nDeployment: `{receipt['deployment_status']}`; data quality: `{receipt['data_status']}`.\n"
            text += "Source gaps: " + json.dumps(receipt["data_receipt"]["source_gaps"], ensure_ascii=False) + "\n"
            if (args.data_evidence is not None or os.environ.get("DATA_EVIDENCE_REQUIRED") == "true") and receipt["data_receipt"]["verification"] != "VERIFIED":
                data_unverified = True
                code = 1
        except (OSError, ValueError, json.JSONDecodeError) as error:
            print(f"HEALTH_RECEIPT_FAIL {error}", file=sys.stderr)
            code = 1
    target = os.environ.get("GITHUB_STEP_SUMMARY")
    if target:
        with Path(target).open("a", encoding="utf-8") as handle:
            handle.write(text)
    print(text)
    if code:
        if data_unverified:
            print("::warning title=Publication data receipt unverified::Data quality is UNKNOWN; inspect this attempt's retained checkpoint and system receipts. Deployment verification is reported separately.")
        elif "State: `PUBLIC_DATA_VERIFIED`" in text:
            print("::warning title=Publication workflow incomplete::Public data verification succeeded; inspect the deploy job and Query Gateway outcomes for downstream failure.")
        else:
            print("::warning title=Publication not confirmed::Check build, preserve, artifact and deploy outcomes; this is not a zero-event result.")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
