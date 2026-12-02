import copy
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest


ROOT = Path(__file__).resolve().parents[1]
FIXTURE = ROOT / "tests" / "fixtures" / "npa" / "batch1.json"
INVENTORY = ROOT / "docs" / "govintel" / "npa-source-inventory.v1.json"
CATALOG = ROOT / "docs" / "govintel" / "source-catalog.v2.json"


def load_script(name: str, relative: str):
    path = ROOT / relative
    spec = importlib.util.spec_from_file_location(name, path)
    module = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(module)
    return module


inventory_script = load_script("npa_source_inventory", "scripts/npa-source-inventory.py")
fusion = load_script("public_event_fusion_for_npa", "scripts/public-event-fusion.py")
from intel_v2 import npa_source_adapters as adapters


class NpaSourceInventoryTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fixture = json.loads(FIXTURE.read_text(encoding="utf-8"))
        cls.inventory = json.loads(INVENTORY.read_text(encoding="utf-8"))
        cls.catalog = json.loads(CATALOG.read_text(encoding="utf-8"))

    def test_nested_resource_route_uses_download_uuid_not_api_segment(self):
        resource_id = "C1D7B55C-FE56-4D8C-A79F-093F7A82BB0D"
        url = f"https://opdadm.moi.gov.tw/api/v1/no-auth/resource/api/dataset/fictional/resource/{resource_id}/download"
        self.assertEqual(inventory_script._resource_id(url), resource_id)

    def test_resource_download_query_preserves_rid(self):
        resource_id = "09800419-4015-4223-a9f2-18d0b4e53e68"
        url = f"https://newdatacenter.taichung.gov.tw/api/v1/no-auth/resource.download?rid={resource_id}"
        self.assertEqual(inventory_script._resource_id(url), resource_id)

    def test_resource_id_ambiguous_queries_fail_closed(self):
        with self.assertRaisesRegex(ValueError, "ambiguous"):
            inventory_script._resource_id("https://example.test/download?rid=one&rid=two")
        with self.assertRaisesRegex(ValueError, "ambiguous"):
            inventory_script._resource_id("https://example.test/resource/one/download?rid=two")

    def test_resource_id_distinct_path_candidates_fail_closed(self):
        urls = [
            "https://example.test/resource/fictional-one/resource/fictional-two/download",
            "https://example.test/resource/api/dataset/fictional/resource/fictional-one/resource/fictional-two/download?rid=fictional-two",
        ]
        for url in urls:
            with self.subTest(url=url):
                with self.assertRaisesRegex(ValueError, "ambiguous"):
                    inventory_script._resource_id(url)

    def test_resource_id_repeated_same_path_candidate_is_unambiguous(self):
        resource_id = "fictional-one"
        urls = [
            f"https://example.test/resource/{resource_id}/resource/{resource_id}/download",
            f"https://example.test/resource/api/dataset/fictional/resource/{resource_id}/resource/{resource_id}/download?rid={resource_id}",
        ]
        for url in urls:
            with self.subTest(url=url):
                self.assertEqual(inventory_script._resource_id(url), resource_id)

    def test_resource_id_normalizes_unreserved_percent_encoding_once(self):
        urls = [
            'https://example.test/resource/abc/resource/%61bc/download',
            'https://example.test/resource/%61bc/download?rid=abc',
            'https://example.test/resource/abc/download?rid=%61bc',
            'https://example.test/resource/%61bc/download?%72id=%61bc',
            'https://example.test/resource/api/dataset/fictional/resource/%61bc/resource/abc/download?rid=a%62c',
            'https://example.test/download?rid=%61bc',
        ]
        for url in urls:
            with self.subTest(url=url):
                self.assertEqual(inventory_script._resource_id(url), 'abc')
        self.assertEqual(inventory_script._resource_id(
            'https://example.test/resource/abc-._~/resource/%61%62%63%2D%2e%5F%7e/download'),
            'abc-._~')
        url = 'https://example.test/resource/abc/resource/%61bc/download'
        receipt = inventory_script._resource_receipt({'resourceDownloadUrl': url})
        self.assertEqual(receipt['resource_id'], 'abc')
        self.assertEqual(receipt['resource_url'], url)

    def test_resource_id_preserves_reserved_path_escapes(self):
        for identity in ['abc%2Fdef', '%2561bc']:
            for suffix in [f'/resource/{identity}/download',
                           f'/resource/{identity}/download?rid={identity.replace("%", "%25")}']:
                with self.subTest(identity=identity, suffix=suffix):
                    self.assertEqual(inventory_script._resource_id('https://example.test' + suffix),
                                     identity)

    def test_resource_id_retains_query_form_decoding_and_blank_duplicate_checks(self):
        query_identities = {
            '%72id=%61bc': 'abc',
            'rid=fictional+id': 'fictional id',
            'rid=fictional%20id': 'fictional id',
            'rid=abc%2Fdef': 'abc/def',
            'rid=%2561bc': '%61bc',
        }
        for query, identity in query_identities.items():
            with self.subTest(query=query):
                self.assertEqual(inventory_script._resource_id('https://example.test/download?' + query),
                                 identity)
        for query in ['rid=', '%72id=%20', 'rid=+', 'rid=abc&%72id=abc']:
            with self.subTest(query=query):
                with self.assertRaisesRegex(ValueError, 'ambiguous'):
                    inventory_script._resource_id('https://example.test/download?' + query)

    def test_resource_id_reserved_or_double_encoded_ids_do_not_collapse(self):
        urls = [
            'https://example.test/resource/abc%2Fdef/resource/abc/def/download',
            'https://example.test/resource/%2561bc/resource/abc/download',
            'https://example.test/resource/abc%2Fdef/download?rid=abc/def',
            'https://example.test/resource/%2561bc/download?rid=abc',
        ]
        for url in urls:
            with self.subTest(url=url):
                with self.assertRaisesRegex(ValueError, 'ambiguous'):
                    inventory_script._resource_id(url)

    def test_inventory_covers_batches_and_catalog_bindings(self):
        summary = inventory_script.validate_inventory(self.inventory, self.catalog)
        self.assertGreaterEqual(summary["batch_counts"]["BATCH_1"], 5)
        self.assertGreaterEqual(summary["batch_counts"]["BATCH_2"], 11)
        self.assertGreaterEqual(summary["batch_counts"]["BATCH_3"], 9)
        self.assertGreaterEqual(summary["role_counts"]["EXCLUDE_OR_AGGREGATE_ONLY"], 3)
        canary = inventory_script.fixture_canary_report(self.inventory, FIXTURE)
        self.assertEqual(canary["mode"], "OFFLINE_FIXTURE")
        self.assertGreater(canary["records"], 0)
        self.assertEqual(canary["parse_failures"], 0)
        self.assertEqual(canary["schema_drift"], 0)
        stats = next(item for item in self.inventory["sources"] if item["inventory_id"] == "NPA-IMPORTANT-STATS")
        self.assertIn("附件版本", stats["fields"])
        self.assertIn("附件 SHA-256", stats["fields"])

    def test_fixture_canary_reports_parser_rejections_instead_of_success(self):
        invalid_sections = {
            "assembly": {**self.fixture["assembly"][0], "event_start_at": "invalid"},
            "statistics": {key: value for key, value in self.fixture["statistics"][0].items() if key != "統計期別"},
            "fraud_effectiveness": {**self.fixture["fraud_effectiveness"][0], "月": "13"},
            "rumors": None,
            "old_fraud_domains": None,
            "current_fraud_domains": None,
        }
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "batch1.json"
            for section, invalid_row in invalid_sections.items():
                with self.subTest(section=section):
                    fixture = copy.deepcopy(self.fixture)
                    fixture[section] = [invalid_row]
                    path.write_text(json.dumps(fixture, ensure_ascii=False), encoding="utf-8")
                    report = inventory_script.fixture_canary_report(self.inventory, path)
                    self.assertEqual(report["parse_failures"], 1)
                    self.assertEqual(report["schema_drift"], 1)
                    self.assertEqual(report["status"], "PARTIAL")
                    self.assertEqual(report["events_used"], 0 if section == "assembly" else 1)

    def test_fixture_canary_requires_every_batch1_section(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "batch1.json"
            for section in ("assembly", "statistics", "fraud_effectiveness", "rumors", "old_fraud_domains", "current_fraud_domains"):
                for invalid in (None, [], {}):
                    with self.subTest(section=section, invalid=invalid):
                        fixture = copy.deepcopy(self.fixture)
                        if invalid is None:
                            del fixture[section]
                        else:
                            fixture[section] = invalid
                        path.write_text(json.dumps(fixture), encoding="utf-8")
                        report = inventory_script.fixture_canary_report(self.inventory, path)
                        self.assertEqual(report["schema_drift"], 1)
                        self.assertEqual(report["status"], "PARTIAL")

    def test_fixture_canary_counts_validated_records_and_events(self):
        report = inventory_script.fixture_canary_report(self.inventory, FIXTURE)
        self.assertEqual(report["status"], "PASS")
        self.assertEqual(report["parsed_records"], 6)
        self.assertEqual(report["events_used"], 1)
        self.assertEqual(report["handoff_used"], 0)
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "batch1.json"
            fixture = copy.deepcopy(self.fixture)
            fixture["assembly"] *= 2
            path.write_text(json.dumps(fixture), encoding="utf-8")
            report = inventory_script.fixture_canary_report(self.inventory, path)
            self.assertEqual(report["parsed_records"], 7)
            self.assertEqual(report["events_used"], 1)

    def test_fixture_canary_rejects_empty_165_rows_and_fusion_failures(self):
        invalid_sections = {
            "rumors": {}, "old_fraud_domains": {}, "current_fraud_domains": {},
            "assembly": {**self.fixture["assembly"][0], "official_url": "http://example.gov/unsafe"},
        }
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "batch1.json"
            for section, row in invalid_sections.items():
                with self.subTest(section=section):
                    fixture = copy.deepcopy(self.fixture)
                    fixture[section] = [row]
                    path.write_text(json.dumps(fixture), encoding="utf-8")
                    report = inventory_script.fixture_canary_report(self.inventory, path)
                    self.assertEqual(report["status"], "PARTIAL")
                    self.assertEqual(report["parse_failures"], 1)
                    self.assertEqual(report["schema_drift"], 1)
                    self.assertEqual(report["parsed_records"], 5)
                    self.assertEqual(report["events_used"], 0 if section == "assembly" else 1)

    def test_165_parser_requires_each_dataset_reference_fields(self):
        for section, dataset_id, required in (
            ("rumors", "38262", ("標題", "發布內容", "發布時間")),
            ("old_fraud_domains", "160055", ("網域",)),
            ("current_fraud_domains", "176455", ("網域",)),
        ):
            for field in required:
                for invalid in (None, "", "   "):
                    with self.subTest(dataset_id=dataset_id, field=field, invalid=invalid):
                        row = {**self.fixture[section][0], field: invalid}
                        with self.assertRaisesRegex(ValueError, "missing required field"):
                            adapters.parse_165_records([row], dataset_id=dataset_id)

    def test_invalid_excluded_row_cannot_become_public(self):
        broken = copy.deepcopy(self.inventory)
        row = next(item for item in broken["sources"] if item["inventory_id"] == "NPA-14420")
        row["public_feed_allowed"] = True
        with self.assertRaisesRegex(ValueError, "excluded source"):
            inventory_script.validate_inventory(broken, self.catalog)
        with self.assertRaisesRegex(ValueError, "personal/case-level"):
            adapters.assert_public_canonical_allowed(self.fixture["personal_record"])

    def test_public_projections_reject_case_level_sources_at_every_entry(self):
        document = copy.deepcopy(self.fixture["traffic"])
        background_event = {"fusion_status": "CONFIRMED", "district_id": document["district_id"], "background": []}
        prohibited = [
            {"contains_personal_data": True},
            {"role": "EXCLUDE_OR_AGGREGATE_ONLY"},
            {"public_feed_allowed": False},
        ]
        for identity in ("14420", "STOLEN-VEHICLES", "LOST-PROPERTY"):
            prohibited.append({"dataset_id": identity})
            for field in ("inventory_id", "source_id", "independent_source_id"):
                prohibited.append({field: f"NPA-{identity}"})
        for identity in ("STOLEN-VEHICLES", "LOST-PROPERTY"):
            prohibited.append({"source_key": f"NPA-{identity}-CASE-LEVEL"})
        for fields in prohibited:
            with self.subTest(fields=fields):
                record = {**document, "dataset_id": "REFERENCE", "period": "2026-08", "value": 12,
                          "unit": "count", "source_url": document["official_url"], **fields}
                for entry in (
                    lambda: adapters.assert_public_canonical_allowed(record),
                    lambda: fusion.fuse_documents([record]),
                    lambda: fusion.build_public_event(None, [record]),
                    lambda: fusion.reconcile_public_events([], [record], snapshot_complete=True),
                    lambda: fusion.attach_background(background_event, record),
                ):
                    with self.assertRaisesRegex(ValueError, "excluded"):
                        entry()
        self.assertEqual(background_event["background"], [])

    def test_reference_sources_require_background_instead_of_event_promotion(self):
        document = copy.deepcopy(self.fixture["traffic"])
        background_event = {"fusion_status": "CONFIRMED", "district_id": document["district_id"], "background": []}
        for fields in ({"role": "PRIMARY_REFERENCE"}, {"role": "ENRICHMENT"},
                       {"realtime_allowed": False}, {"public_event_allowed": False}):
            with self.subTest(fields=fields):
                record = {**document, "dataset_id": "REFERENCE", "period": "2026-08", "value": 12,
                          "unit": "count", "source_url": document["official_url"], **fields}
                with self.assertRaisesRegex(ValueError, "reference/enrichment"):
                    fusion.fuse_documents([record])
                with self.assertRaisesRegex(ValueError, "reference/enrichment"):
                    fusion.build_public_event(None, [record])
                enriched = fusion.attach_background(background_event, record)
                self.assertEqual(enriched["background"][0]["period"], "2026-08")
                self.assertEqual(enriched["background"][0]["role"], "BACKGROUND_ONLY")

    def test_reconciliation_rejects_excluded_history_before_lkg_or_merge(self):
        document = copy.deepcopy(self.fixture["traffic"])
        event = fusion.fuse_documents([document])[0]
        prohibited = []
        for field, value in (("contains_personal_data", True), ("public_feed_allowed", False)):
            prohibited.append({**event, field: value})
        for source_id in ("NPA-14420", "NPA-STOLEN-VEHICLES", "NPA-LOST-PROPERTY"):
            previous = copy.deepcopy(event)
            previous["linked_document_versions"][0]["source_id"] = source_id
            prohibited.append(previous)
        prohibited.append({**event, "background": [{"dataset_id": "14420"}]})
        for case, previous in enumerate(prohibited):
            for documents, complete in (([], False), ([document], False), ([document], True)):
                with self.subTest(case=case, complete=complete, documents=bool(documents)):
                    original = copy.deepcopy(previous)
                    with self.assertRaisesRegex(ValueError, "excluded"):
                        fusion.reconcile_public_events([previous], documents, snapshot_complete=complete)
                    self.assertEqual(previous, original)

    def test_assembly_parser_fuses_with_taichung_traffic_fixture(self):
        documents = adapters.parse_assembly_records(
            self.fixture["assembly"], observed_at="2026-09-21T09:00:00+08:00"
        )
        traffic = copy.deepcopy(self.fixture["traffic"])
        traffic["named_event_id"] = documents[0]["named_event_id"]
        events = fusion.fuse_documents([documents[0], traffic])
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["fusion_status"], "CONFIRMED")
        self.assertIn("start", documents[0]["semantic_fields"] or {})

    def test_assembly_time_or_route_revision_is_semantic(self):
        first = adapters.parse_assembly_records(
            self.fixture["assembly"], observed_at="2026-09-21T09:00:00+08:00"
        )[0]
        revised_row = copy.deepcopy(self.fixture["assembly"])[0]
        revised_row["event_end_at"] = "2026-09-25T13:00:00+08:00"
        revised = adapters.parse_assembly_records(
            [revised_row], observed_at="2026-09-21T10:00:00+08:00"
        )[0]
        change = adapters.compare_assembly_versions(first, revised)
        self.assertEqual(change["change_type"], "MATERIAL_CHANGE")
        self.assertIn("event_end_at", change["changed_fields"])

    def test_statistics_preserve_period_table_and_official_note(self):
        records = adapters.parse_important_statistics_rows(
            self.fixture["statistics"], observed_at="2026-09-21T09:00:00+08:00"
        )
        self.assertEqual(records[0]["period"], "2026-08")
        self.assertEqual(records[0]["table_id"], "治安-01")
        self.assertIn("年度統計", records[0]["official_notes"])
        self.assertFalse(records[0]["realtime_allowed"])

    def test_statistics_preserve_attachment_version_and_hash(self):
        records = adapters.parse_important_statistics_rows(
            [{
                "統計期別": "2026-08",
                "表號": "治安-01",
                "機關別值": 12,
                "官方註記": "初步統計",
                "發布日": "2026-09-10",
                "附件版本": "important-stats-2026-08-v1",
                "附件 SHA-256": "a" * 64,
            }],
            observed_at="2026-09-21T09:00:00+08:00",
        )
        self.assertEqual(records[0]["attachment_version"], "important-stats-2026-08-v1")
        self.assertEqual(records[0]["attachment_sha256"], "a" * 64)
        with self.assertRaisesRegex(ValueError, "64-character hexadecimal"):
            adapters.parse_important_statistics_rows(
                [{"統計期別": "2026-08", "表號": "治安-01", "機關別值": 12, "附件 SHA-256": "not-a-hash"}],
                observed_at="2026-09-21T09:00:00+08:00",
            )

    def test_fraud_effectiveness_is_period_bound_reference_data(self):
        records = adapters.parse_fraud_effectiveness_rows(
            self.fixture["fraud_effectiveness"], observed_at="2026-09-21T09:00:00+08:00"
        )
        self.assertEqual(records[0]["period"], "2026-08")
        self.assertEqual(records[0]["metrics"]["groups"], 10)
        self.assertEqual(records[0]["metrics"]["people"], 3666)
        self.assertEqual(records[0]["source_calendar"], "ROC")
        self.assertFalse(records[0]["realtime_allowed"])

    def test_fraud_effectiveness_uses_official_csv_schema_and_provenance(self):
        records = adapters.parse_fraud_effectiveness_rows(
            [{
                "年度": "115",
                "月": "08",
                "查緝不法犯罪集團團數": "10",
                "查緝不法犯罪集團人數": "3,666",
                "查扣不法所得金額": "1,000,000",
                "攔阻金額": "2,000,000",
            }],
            observed_at="2026-09-21T09:00:00+08:00",
        )
        self.assertEqual(records[0]["period"], "2026-08")
        self.assertEqual(records[0]["source_period"], "115-08")
        self.assertEqual(records[0]["source_calendar"], "ROC")
        self.assertEqual(records[0]["dataset_id"], "172159")
        self.assertEqual(records[0]["source_url"], "https://data.gov.tw/dataset/172159")
        self.assertEqual(records[0]["source_schema_version"], "npa-172159.v1")
        self.assertEqual(records[0]["metrics"]["people"], 3666)
        self.assertEqual(records[0]["metrics"]["seized_amount"], 1_000_000)
        self.assertFalse(records[0]["realtime_allowed"])

    def test_fraud_effectiveness_rejects_legacy_period_or_malformed_metrics(self):
        valid = copy.deepcopy(self.fixture["fraud_effectiveness"][0])
        invalid_rows = [
            ({**valid, "年度": "2026"}, "three-digit ROC year"),
            ({**valid, "年度": "000"}, "three-digit ROC year"),
            ({**valid, "月": "13"}, "between 1 and 12"),
            ({key: value for key, value in valid.items() if key != "月"}, "missing required field: 月"),
            ({**valid, "查緝不法犯罪集團團數": "1,00"}, "non-negative integer"),
            ({**valid, "查扣不法所得金額": -1}, "non-negative integer"),
        ]
        for row, expected_error in invalid_rows:
            with self.subTest(row=row):
                with self.assertRaisesRegex(ValueError, expected_error):
                    adapters.parse_fraud_effectiveness_rows(
                        [row], observed_at="2026-09-21T09:00:00+08:00"
                    )
        with self.assertRaisesRegex(ValueError, "missing required field: 查緝不法犯罪集團團數"):
            adapters.parse_fraud_effectiveness_rows(
                [{"年度": "115", "月": "08"}], observed_at="2026-09-21T09:00:00+08:00"
            )
        with self.assertRaisesRegex(ValueError, "observed_at must include a timezone"):
            adapters.parse_fraud_effectiveness_rows(
                [valid], observed_at="2026-09-21T09:00:00"
            )

    def test_fraud_effectiveness_inventory_records_verified_contract_without_promotion(self):
        row = next(item for item in self.inventory["sources"] if item["inventory_id"] == "NPA-172159")
        self.assertEqual(row["source_schema_version"], "npa-172159.v1")
        self.assertEqual(row["metadata_api_version"], "v2")
        self.assertEqual(row["periodicity"], "MONTHLY")
        self.assertEqual(row["update_cadence"], "IRREGULAR_RESOURCE_UPDATE")
        self.assertEqual(row["integration_status"], "FIXTURE_ONLY")
        self.assertEqual(row["resource_format"], "CSV")
        self.assertEqual(row["resource_encoding"], "UTF-8")
        self.assertEqual(row["metric_value_format"], "NON_NEGATIVE_INTEGER_WITH_OPTIONAL_COMMA_GROUPING")
        self.assertEqual(row["license"], "OGDL v1")
        self.assertEqual(
            row["fields"],
            ["年度", "月", "查緝不法犯罪集團團數", "查緝不法犯罪集團人數", "查扣不法所得金額", "攔阻金額"],
        )


    def test_165_family_dedupes_same_domain_and_keeps_supersession(self):
        old = adapters.parse_165_records(self.fixture["old_fraud_domains"], dataset_id="160055")
        current = adapters.parse_165_records(self.fixture["current_fraud_domains"], dataset_id="176455")
        merged = adapters.dedupe_165_records([*old, *current])
        self.assertEqual(len(merged), 1)
        self.assertEqual(merged[0]["dataset_ids"], ["160055", "176455"])
        self.assertEqual(merged[0]["superseded_by_source_id"], "CTX-165")
        rumor = adapters.parse_165_records(self.fixture["rumors"], dataset_id="38262")
        self.assertEqual(rumor[0]["local_case_count_allowed"], False)

    def test_165_domains_dedupe_by_hostname_across_dataset_paths(self):
        old = adapters.parse_165_records(
            [{"網域": "HTTPS://FRAUD.EXAMPLE.INVALID.:443/promo?ref=1"}], dataset_id="160055"
        )
        current = adapters.parse_165_records(
            [{"網域": "fraud.example.invalid"}, {"網域": "//other.fraud.example.invalid/path"}],
            dataset_id="176455",
        )
        merged = adapters.dedupe_165_records([*old, *current])
        self.assertEqual([row["dedupe_key"] for row in merged], [
            "domain:fraud.example.invalid", "domain:other.fraud.example.invalid",
        ])
        self.assertEqual(merged[0]["dataset_ids"], ["160055", "176455"])
        self.assertEqual(merged[0]["superseded_by_source_id"], "CTX-165")
        self.assertEqual(merged[0]["domain"], "HTTPS://FRAUD.EXAMPLE.INVALID.:443/promo?ref=1")

    def test_165_domains_reject_urls_without_an_unambiguous_hostname(self):
        for value in (
            "https:///path", "https://a.invalid@b.invalid/", "ftp://a.invalid",
            "a.invalid:wrong", "https://[2001:db8::1]a.invalid/",
        ):
            with self.subTest(value=value):
                with self.assertRaises(ValueError):
                    adapters.parse_165_records([{"網域": value}], dataset_id="176455")

    def test_local_and_national_accident_paths_make_one_event(self):
        def accident(source_id):
            return {
                "document_id": f"{source_id}:a1-1",
                "document_version_id": f"{source_id}:a1-1:v1",
                "source_id": source_id,
                "independent_source_id": source_id,
                "authority": "official",
                "title": "A1 事故 reference",
                "event_type": "traffic_accident",
                "named_event_id": "accident:A1-1",
                "event_start_at": "2026-09-20T08:00:00+08:00",
                "event_end_at": "2026-09-20T08:30:00+08:00",
                "district_id": "TAICHUNG-WEST",
                "agency_ids": ["NPA"],
                "location_ids": ["road:1"],
                "official_url": "https://example.gov/accident",
            }

        events = fusion.fuse_documents([accident("NPA-12818"), accident("S-034")])
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["event_type"], "traffic_accident")

    def test_live_metadata_receipt_binds_dataset_and_resource_identity(self):
        class Response:
            status = 200
            headers = {"Content-Type": "application/json"}

            def __init__(self, url, payload):
                self.url = url
                self.body = json.dumps(payload).encode("utf-8")

            def __enter__(self):
                return self

            def __exit__(self, *args):
                return False

            def read(self, limit):
                return self.body

            def geturl(self):
                return self.url

            def getcode(self):
                return self.status

        class Opener:
            def __init__(self, payloads):
                self.payloads = payloads

            def open(self, request, timeout):
                return Response(request.full_url, self.payloads[request.full_url])

        row = next(item for item in self.inventory["sources"] if item["inventory_id"] == "NPA-11307")
        payload = {
            "success": True,
            "result": {
                "datasetId": "11307",
                "title": "集會遊行資訊",
                "distribution": [{
                    "resourceFormat": "CSV",
                    "resourceDownloadUrl": "https://opdadm.moi.gov.tw/api/v1/resource/RESOURCE-1/download",
                    "resourceField": [{"name": "actStTime"}],
                }],
            },
        }
        url = "https://data.gov.tw/api/v2/rest/dataset/11307"
        report = inventory_script.live_metadata_report(
            {"sources": [row]},
            source_ids=["NPA-11307"],
            opener=Opener({url: payload}),
            observed_at="2026-09-21T12:00:00+00:00",
        )
        self.assertEqual(report["status"], "PASS")
        self.assertEqual(report["failed_count"], 0)
        self.assertEqual(report["resource_count"], 1)
        self.assertEqual(report["records"][0]["resources"][0]["resource_id"], "RESOURCE-1")
        self.assertRegex(report["records"][0]["raw_sha256"], r"^[0-9a-f]{64}$")

    def test_live_metadata_failure_is_not_reported_as_zero_success(self):
        class Opener:
            def open(self, request, timeout):
                raise OSError("upstream unavailable")

        row = next(item for item in self.inventory["sources"] if item["inventory_id"] == "NPA-11307")
        report = inventory_script.live_metadata_report({"sources": [row]}, opener=Opener())
        self.assertEqual(report["status"], "FAILED")
        self.assertEqual(report["failed_count"], 1)
        self.assertEqual(report["records"][0]["status"], "FAILED")
        self.assertNotEqual(report["observed_count"], 0)

    def test_live_metadata_without_dataset_id_is_not_success(self):
        row = next(item for item in self.inventory["sources"] if not item.get("dataset_id"))
        report = inventory_script.live_metadata_report({"sources": [row]})
        self.assertEqual(report["status"], "PARTIAL")
        self.assertEqual(report["eligible_count"], 0)
        self.assertEqual(report["skipped_count"], 1)


if __name__ == "__main__":
    unittest.main()
