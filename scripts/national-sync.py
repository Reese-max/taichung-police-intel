#!/usr/bin/env python3
"""Sync registered official national metadata sources or an explicit offline fixture."""
import argparse
from datetime import datetime, timedelta, timezone
import json
import os
from pathlib import Path
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from national.adapters.fixture import FixtureAdapter
from national.adapters.kee import KeeAdapter
from national.adapters.ly import Ly20Adapter, Ly6Adapter
from national.adapters.pcc import PccGpaAdapter, PccWebAdapter
from national.adapters.txg import TxgAdapter
from national.adapters.txg_qa import QA_SOURCE_ID, TxgQaAdapter, qa_source
from national.adapters.tao_catalog import (CATALOG_SOURCE_ID as TAO_CATALOG_SOURCE_ID,
                                         TaoCatalogAdapter, catalog_source as tao_catalog_source)
from national.adapters.tao_qa import (QA_SOURCE_ID as TAO_QA_SOURCE_ID,
                                      TaoQaAdapter, qa_source as tao_qa_source)
from national.adapters.ntp_catalog import (CATALOG_SOURCE_ID as NTP_CATALOG_SOURCE_ID,
                                         NtpCatalogAdapter, catalog_source as ntp_catalog_source)
from national.adapters.ntp_qa import (QA_SOURCE_ID as NTP_QA_SOURCE_ID,
                                      NtpQaAdapter, qa_source as ntp_qa_source)
from national.adapters.ntp_record import (RECORD_SOURCE_ID as NTP_RECORD_SOURCE_ID,
                                        NtpRecordAdapter, record_source as ntp_record_source)
from national.adapters.tpe_dq_catalog import (CATALOG_SOURCE_ID as TPE_DQ_CATALOG_SOURCE_ID,
                                            TpeDqCatalogAdapter, catalog_source as tpe_dq_catalog_source)
from national.adapters.tpe_dq_qa import (QA_SOURCE_ID as TPE_QA_SOURCE_ID,
                                         TpeDqQaAdapter, qa_source as tpe_qa_source)
from national.adapters.tpe_oral import (ORAL_SOURCE_ID as TPE_ORAL_SOURCE_ID,
                                        TpeOralAdapter, oral_source)
from national.adapters.khh_catalog import (CATALOG_SOURCE_ID as KHH_CATALOG_SOURCE_ID,
                                         KhhCatalogAdapter, catalog_source as khh_catalog_source)
from national.adapters.tnn_qa import (QA_SOURCE_ID as TNN_QA_SOURCE_ID,
                                      TnnQaAdapter, qa_source as tnn_qa_source)
from national.adapters.npa_stats import (STATS_SOURCE_ID as NPA_STATS_SOURCE_ID,
                                         NpaStatsAdapter, stats_source as npa_stats_source)
from national.adapters.npa_news import (NEWS_SOURCE_ID as NPA_NEWS_SOURCE_ID,
                                        NpaNewsAdapter, news_source as npa_news_source)
from national.adapters.npa_fraud import (FRAUD_SOURCE_ID as NPA_FRAUD_SOURCE_ID,
                                         NpaFraudAdapter, fraud_source as npa_fraud_source)
from national.adapters.npa_crime_weekly import (CRIME_SOURCE_ID as NPA_CRIME_SOURCE_ID,
                                                NpaCrimeWeeklyAdapter,
                                                crime_source as npa_crime_source)
from national.adapters.npa_missing_persons import (MISSING_SOURCE_ID as NPA_MISSING_SOURCE_ID,
                                                   NpaMissingPersonsAdapter,
                                                   missing_source as npa_missing_source)
from national.adapters.npa_law_orders import (LAW_ORDER_SOURCE_ID as NPA_LAW_ORDER_SOURCE_ID,
                                              NpaLawOrdersAdapter, law_order_source as npa_law_order_source)
from national.adapters.npa_law_drafts import (LAW_DRAFT_SOURCE_ID as NPA_LAW_DRAFT_SOURCE_ID,
                                              NpaLawDraftsAdapter, law_draft_source as npa_law_draft_source)
from national.adapters.cons_judgments import (CONS_JUDGMENT_SOURCE_ID,
                                              ConsJudgmentsAdapter, cons_judgment_source)
from national.adapters.cons_interpretations import (CONS_INTERPRETATION_SOURCE_ID,
                                                    ConsInterpretationsAdapter,
                                                    cons_interpretation_source)
from national.adapters.cib_news import (CIB_NEWS_SOURCE_ID,
                                        CibNewsAdapter, cib_news_source)
from national.adapters.moi_police_laws import (MOI_LAW_SOURCE_ID,
                                               MoiPoliceLawsAdapter, moi_law_source)
from national.adapters.tnn import TnnAdapter
from national.adapters.khh import KhhAdapter
from national.adapters.hua import HuaAdapter
from national.adapters.hsz import HszAdapter
from national.adapters.ila import IlaAdapter
from national.adapters.tpe import TpeAdapter
from national.adapters.tdx import TdxAdapter
from national.adapters.odp import OdpCatalogAdapter
from national.loader import DAILY_WRITE_LIMIT, RECORD_WRITE_ESTIMATE, check_guards, load
from national.store import SCHEMA, SqliteStore, WranglerD1Store

ADAPTERS = {"txg": TxgAdapter, "kee": KeeAdapter, "tnn": TnnAdapter, "khh": KhhAdapter, "hua": HuaAdapter,
            "hsz": HszAdapter, "ila": IlaAdapter, "tpe": TpeAdapter, "ly20": Ly20Adapter, "ly6": Ly6Adapter, "pcc_gpa": PccGpaAdapter,
            "pcc_web": PccWebAdapter, "tdx": TdxAdapter, "odp": OdpCatalogAdapter,
            "txg_qa": TxgQaAdapter, "tao_cat": TaoCatalogAdapter, "ntp_cat": NtpCatalogAdapter,
            "khh_cat": KhhCatalogAdapter, "tao_qa": TaoQaAdapter, "tpe_dq": TpeDqCatalogAdapter,
            "tnn_qa": TnnQaAdapter, "ntp_qa": NtpQaAdapter, "ntp_rec": NtpRecordAdapter,
            "tpe_qa": TpeDqQaAdapter, "tpe_oral": TpeOralAdapter,
            "npa_stats": NpaStatsAdapter, "npa_news": NpaNewsAdapter,
            "npa_fraud": NpaFraudAdapter, "npa_law_order": NpaLawOrdersAdapter,
            "npa_law_draft": NpaLawDraftsAdapter,
            "cons_judgment": ConsJudgmentsAdapter,
            "cons_interp": ConsInterpretationsAdapter,
            "cib_news": CibNewsAdapter,
            "moi_police_law": MoiPoliceLawsAdapter,
            "npa_crime_weekly": NpaCrimeWeeklyAdapter,
            "npa_missing_persons": NpaMissingPersonsAdapter}
SOURCE_ADAPTERS = {**{"N-COUNCIL-" + code.upper(): code for code in ("txg", "kee", "tnn", "khh", "hua", "hsz", "ila", "tpe")},
                   "N-LY-ID20-BILLS": "ly20", "N-LY-ID6-INTERP": "ly6",
                   "N-PCC-GPA": "pcc_gpa", "N-PCC-WEB": "pcc_web",
                   "N-TDX-EVENTS": "tdx", "N-ODP-CATALOG": "odp",
                   QA_SOURCE_ID: "txg_qa", TAO_CATALOG_SOURCE_ID: "tao_cat",
                   NTP_CATALOG_SOURCE_ID: "ntp_cat", KHH_CATALOG_SOURCE_ID: "khh_cat",
                   TAO_QA_SOURCE_ID: "tao_qa", TPE_DQ_CATALOG_SOURCE_ID: "tpe_dq",
                   TNN_QA_SOURCE_ID: "tnn_qa", NTP_QA_SOURCE_ID: "ntp_qa",
                   NTP_RECORD_SOURCE_ID: "ntp_rec",
                   TPE_QA_SOURCE_ID: "tpe_qa", TPE_ORAL_SOURCE_ID: "tpe_oral",
                   NPA_STATS_SOURCE_ID: "npa_stats",
                   NPA_NEWS_SOURCE_ID: "npa_news", NPA_FRAUD_SOURCE_ID: "npa_fraud",
                   NPA_LAW_ORDER_SOURCE_ID: "npa_law_order",
                   NPA_LAW_DRAFT_SOURCE_ID: "npa_law_draft",
                   CONS_JUDGMENT_SOURCE_ID: "cons_judgment",
                   CONS_INTERPRETATION_SOURCE_ID: "cons_interp",
                   CIB_NEWS_SOURCE_ID: "cib_news",
                   MOI_LAW_SOURCE_ID: "moi_police_law",
                   NPA_CRIME_SOURCE_ID: "npa_crime_weekly",
                   NPA_MISSING_SOURCE_ID: "npa_missing_persons"}
# Reported as SKIPPED/PAUSED by the default sync; an explicit --source still runs them.
PAUSED_SOURCES = {
    # 2026-12-24: of 88 sampled reply PDFs, 83 were page scans without a text layer; no run ever stored a row.
    NTP_QA_SOURCE_ID: "新北書面答復 PDF 幾乎全是掃描影像、沒有文字層，需要 OCR 才能擷取，暫停每日同步",
}
# With less than one full batch (~100 records) of budget left, a source would fetch everything and then stop.
MIN_SOURCE_BUDGET = 100 * RECORD_WRITE_ESTIMATE


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source")
    parser.add_argument("--adapter", choices=["fixture", *ADAPTERS])
    parser.add_argument("--fixture", type=Path)
    parser.add_argument("--store", default="d1-local")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--backfill", action="store_true",
                        help="Use the full PCC web month window, a full LY term scan, "
                             "a one-year Taichung council_qa window walk and up to 30 "
                             "older Taipei written-interpellation list pages "
                             "and up to 200 New Taipei written-reply PDFs"
                             " and up to 8 Tainan regular-session proceedings PDFs"
                             " and up to 16 Taoyuan police work-report PDFs"
                             " and up to 30 older Taipei written-reply list pages"
                             " with their police docReply pages")
    parser.add_argument("--apply-schema", action="store_true")
    parser.add_argument("--check-guards", action="store_true")
    parser.add_argument("--reserve-rows", type=int, default=0,
                        help="Keep this many rows outside the daily write budget")
    parser.add_argument("--ignore-fresh", action="store_true", help="Run sources even if recently synchronized")
    parser.add_argument("--report", type=Path)
    parser.add_argument("--stop-after-minutes", type=float,
                        help="Do not start another source after this many minutes")
    args = parser.parse_args()
    if args.adapter == "fixture" and (not args.fixture or not args.source):
        parser.error("--adapter fixture requires --fixture and --source")
    if args.fixture and args.adapter != "fixture":
        parser.error("--fixture requires --adapter fixture")
    if args.adapter in ADAPTERS and SOURCE_ADAPTERS.get(args.source) != args.adapter:
        parser.error("network adapter requires its matching --source")
    if args.dry_run and args.check_guards:
        parser.error("--dry-run and --check-guards are mutually exclusive")
    if args.reserve_rows < 0 or args.reserve_rows >= DAILY_WRITE_LIMIT:
        parser.error(f"--reserve-rows must be between 0 and {DAILY_WRITE_LIMIT - 1}")
    if args.store not in {"d1-local", "d1-remote"} and not args.store.startswith("sqlite:"):
        parser.error("--store must be sqlite:<path>, d1-local or d1-remote")
    registry = json.loads((ROOT / "docs/govintel/national-sources.v1.json").read_text(encoding="utf-8"))
    sources = registry["sources"]
    txg = next((s for s in sources if s["national_source_id"] == "N-COUNCIL-TXG"), None)
    if txg is not None:
        sources = [*sources, qa_source(txg)]
    tao = next((s for s in sources if s["national_source_id"] == "N-COUNCIL-TAO"), None)
    if tao is not None:
        sources = [*sources, tao_catalog_source(tao), tao_qa_source(tao)]
    khh = next((s for s in sources if s["national_source_id"] == "N-COUNCIL-KHH"), None)
    if khh is not None:
        sources = [*sources, khh_catalog_source(khh)]
    nwt = next((s for s in sources if s["national_source_id"] == "N-COUNCIL-NWT"), None)
    if nwt is not None:
        sources = [*sources, ntp_catalog_source(nwt), ntp_qa_source(nwt),
                   ntp_record_source(nwt)]
    tpe = next((s for s in sources if s["national_source_id"] == "N-COUNCIL-TPE"), None)
    if tpe is not None:
        sources = [*sources, tpe_dq_catalog_source(tpe), tpe_qa_source(tpe),
                   oral_source(tpe)]
    tnn = next((s for s in sources if s["national_source_id"] == "N-COUNCIL-TNN"), None)
    if tnn is not None:
        sources = [*sources, tnn_qa_source(tnn)]
    sources = [*sources, npa_stats_source(), npa_news_source(), npa_fraud_source(),
               npa_law_order_source(), npa_law_draft_source(), cons_judgment_source(),
               cons_interpretation_source(), cib_news_source(), moi_law_source(),
               npa_crime_source(), npa_missing_source()]
    if args.source:
        sources = [source for source in sources if source["national_source_id"] == args.source]
        if not sources:
            parser.error("unknown source")
    else:
        # Suffixed council sources (police Q&A, catalogs) run before the weekly bill lists so the time limit cannot skip them.
        sources = sorted(sources, key=lambda source: (source["national_source_id"].startswith("N-COUNCIL-"),
                                                      source["national_source_id"].count("-") == 2))
    runner = os.environ.get("NATIONAL_RUNNER", "github-actions")
    report = {"runner": runner, "runs": [], "exit_code": 0}
    store = None
    started = time.monotonic()
    daily_limit = DAILY_WRITE_LIMIT - args.reserve_rows

    def open_store():
        nonlocal store
        if store is None and not args.dry_run:
            store = (SqliteStore(args.store[7:]) if args.store.startswith("sqlite:") else
                     WranglerD1Store(remote=args.store == "d1-remote"))

    try:
        if args.apply_schema:
            open_store()
            if args.dry_run:
                print(SCHEMA.read_text(encoding="utf-8"))
            else:
                report["schema_rows_written"] = store.apply_schema()
        if args.check_guards:
            open_store()
            report.update(check_guards(store, capacity_limit_mb=registry["capacity_limit_mb"],
                                       daily_limit=daily_limit))
            report["exit_code"] = int(report["status"] == "CAPACITY_BLOCKED")
        elif args.adapter == "fixture":
            open_store()
            result = load(store, sources[0], FixtureAdapter(args.fixture), runner=runner,
                          capacity_limit_mb=registry["capacity_limit_mb"], daily_limit=daily_limit,
                          dry_run=args.dry_run)
            report["runs"].append(result)
            report["exit_code"] = result["exit_code"]
        elif args.adapter or not args.apply_schema:
            consecutive_failures = 0
            for source in sources:
                adapter_name = SOURCE_ADAPTERS.get(source["national_source_id"])
                if source["runner"] != runner or adapter_name is None:
                    if args.source:
                        report["runs"].append({"source_id": source["national_source_id"],
                                               "status": "NOT_CONFIGURED", "warnings": [],
                                               "reason": "RUNNER_MISMATCH" if source["runner"] != runner else "NO_ADAPTER"})
                    continue
                if not args.source and source["national_source_id"] in PAUSED_SOURCES:
                    report["runs"].append({"source_id": source["national_source_id"], "status": "SKIPPED",
                                           "reason": "PAUSED",
                                           "warnings": [PAUSED_SOURCES[source["national_source_id"]]],
                                           "exit_code": 0})
                    continue
                if adapter_name == "tdx" and not TdxAdapter.configured():
                    report["runs"].append({"source_id": source["national_source_id"],
                                           "status": "NOT_CONFIGURED", "reason": "MISSING_SECRET",
                                           "warnings": [], "exit_code": 0})
                    continue
                open_store()
                try:
                    skip = None
                    refresh_days = source.get("scope", {}).get("refresh_days", 1)
                    last_run = (store.latest_run(source["national_source_id"])
                                if refresh_days >= 1 and not args.ignore_fresh and not args.dry_run
                                and not args.backfill else None)
                    if (last_run and last_run["status"] == "OK" and last_run["cursor_after"] is None
                            and last_run["finished_at"]):
                        finished = datetime.fromisoformat(last_run["finished_at"].replace("Z", "+00:00"))
                        if finished.astimezone(timezone.utc).date() > datetime.now(timezone.utc).date() - timedelta(days=refresh_days):
                            skip = "FRESH"
                    if (skip is None and args.stop_after_minutes is not None
                            and time.monotonic() - started >= args.stop_after_minutes * 60):
                        skip = "TIME_BUDGET"
                    elif (skip is None and not args.dry_run
                          and check_guards(store, daily_limit=daily_limit)["remaining_rows"] < MIN_SOURCE_BUDGET):
                        skip = "DAILY_BUDGET"
                    if skip:
                        report["runs"].append({"source_id": source["national_source_id"], "status": "SKIPPED",
                                               "reason": skip, "warnings": [], "exit_code": 0})
                        if not args.dry_run:
                            print("SKIP", source["national_source_id"], skip, file=sys.stderr, flush=True)
                        continue
                    options = ({"backfill": args.backfill}
                               if adapter_name in ("pcc_web", "txg_qa", "tpe_dq", "ntp_qa", "tnn_qa", "tao_qa", "tpe_qa") else {})
                    if adapter_name in ("ntp_qa", "tnn_qa", "khh_cat", "tpe_qa", "tpe_dq") and not args.backfill:
                        options["today"] = datetime.now(timezone.utc).date()
                    if (adapter_name == "tpe_qa" and not args.backfill
                            and not args.dry_run and store is not None):
                        options["stored_ids"] = store.external_ids(source["national_source_id"])
                        options["stored_rows"] = store.stored_rows(source["national_source_id"])
                    if (adapter_name in ("tnn_qa", "txg_qa", "tao_qa")
                            and not args.backfill
                            and not args.dry_run and store is not None):
                        options["stored_outcomes"] = store.stored_outcomes(source["national_source_id"])
                        options["stored_titles"] = store.stored_titles(source["national_source_id"])
                    if (adapter_name in ("ntp_rec", "tpe_oral")
                            and not args.backfill
                            and not args.dry_run and store is not None):
                        options["stored_outcomes"] = store.stored_outcomes(source["national_source_id"])
                    if adapter_name in ("npa_stats", "npa_news", "ntp_rec", "tpe_oral", "cib_news",
                                        "npa_crime_weekly"):
                        options["today"] = datetime.now(timezone.utc).date()
                    if adapter_name == "tpe_oral" and not args.backfill:
                        options["general"] = True
                        options["older_terms"] = True
                        options["twelfth_term"] = True
                        options["committee"] = True
                    if adapter_name == "ntp_rec" and not args.backfill:
                        options["older_terms"] = True
                        options["second_term"] = True
                    if adapter_name == "tao_qa" and not args.backfill:
                        options["older_pages"] = True
                        options["volumes"] = True
                        options["older_volumes"] = True
                    if adapter_name == "txg_qa" and not args.backfill:
                        options["older_terms"] = True
                        options["second_term"] = True
                        options["first_term"] = True
                        options["plenary"] = True
                        options["rotation_windows_per_run"] = 8
                    if adapter_name in ("ly20", "ly6"):
                        # shortcut: a missed Monday run delays the full LY scan a week; track last full scan if that matters.
                        options = {"full": args.backfill or datetime.now(timezone.utc).weekday() == 0}
                    adapter = ADAPTERS[adapter_name](source, **options)
                    # Progress on stderr: the JSON report only prints at the end, so a timeout would show nothing.
                    # Skipped for --dry-run, whose stderr carries the report itself.
                    progress = sys.stderr if not args.dry_run else None
                    if progress:
                        print("START " + source["national_source_id"], file=progress, flush=True)
                    try:
                        result = load(store, source, adapter, runner=runner,
                                      capacity_limit_mb=registry["capacity_limit_mb"], daily_limit=daily_limit,
                                      dry_run=args.dry_run)
                        report["runs"].append(result)
                        if progress:
                            print("DONE", source["national_source_id"], *(f"{key}={result.get(key)}" for key in
                                  ("status", "fetched", "changed", "rows_written", "cursor_after")), file=progress, flush=True)
                        report["exit_code"] = max(report["exit_code"], result["exit_code"])
                    finally:
                        adapter.close()
                    consecutive_failures = 0
                except Exception as error:
                    consecutive_failures += 1
                    report["runs"].append({"source_id": source["national_source_id"], "status": "ERROR",
                                           "error": type(error).__name__ + ": " + str(error),
                                           "warnings": [], "exit_code": 1})
                    report["exit_code"] = 1
                    if not args.dry_run:
                        print("ERROR", source["national_source_id"], type(error).__name__,
                              file=sys.stderr, flush=True)
                    if consecutive_failures >= 3:
                        report["status"] = "ERROR"
                        report["error"] = ("stopped after 3 consecutive source failures: "
                                           + type(error).__name__ + ": " + str(error))
                        break
            if not report["runs"]:
                report["message"] = "無符合 runner 的已註冊 adapter"
    except Exception as error:
        report.update(status="ERROR", error=type(error).__name__ + ": " + str(error), exit_code=1)
    finally:
        if store is not None:
            store.close()
    output = json.dumps(report, ensure_ascii=False, indent=2)
    if args.report:
        args.report.parent.mkdir(parents=True, exist_ok=True)
        args.report.write_text(output + "\n", encoding="utf-8")
    print(output, file=sys.stderr if args.dry_run else sys.stdout)
    return report["exit_code"]


if __name__ == "__main__":
    raise SystemExit(main())
