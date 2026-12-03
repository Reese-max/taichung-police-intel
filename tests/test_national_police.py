import unittest
from unittest.mock import patch

from national.store import SqliteStore, police_terms, sql_value

TERMS = "警察 警政 警局 警員 員警 警力 警用 警車 義警 派出所 分駐所 治安 詐騙 詐欺 反詐 毒品 毒駕 酒駕 酒後駕車 竊盜 槍砲 槍枝 監視器 錄影監視 家暴 家庭暴力 性侵 交通事故 交通違規 闖紅燈 測速 飆車 拖吊 刑案 犯罪 鑑識 民防 婦幼安全 少年輔導".split()


class NationalPoliceTests(unittest.TestCase):
    def setUp(self):
        self.store = SqliteStore(":memory:")
        self.addCleanup(self.store.close)
        self.store.apply_schema()
        self.store.execute_batch("""
            INSERT INTO sources (source_id,provider,official_authority,runner,rights_class,license,robots_status,registry_sha256,updated_at)
              VALUES ('N-TEST','test','測試機關','github-actions','METADATA_ONLY','test','ok','hash','2026-12-03T00:00:00Z');
        """)

    def insert_record(self, external_id, title, digest):
        self.store.execute_batch(
            "INSERT INTO records (source_id,kind,external_id,title,official_url,fetched_at,content_sha256,rights_class) VALUES ("
            + ",".join(sql_value(value) for value in ["N-TEST", "bill", external_id, title,
                                                      "https://example.org", "2026-12-03T00:00:00Z", digest, "METADATA_ONLY"])
            + ");")

    def marked(self):
        return [row["record_id"] for row in self.store.query("SELECT record_id FROM police_records ORDER BY record_id")]

    def test_terms_file_is_the_exact_police_vocabulary(self):
        self.assertEqual(police_terms(), TERMS)
        self.assertEqual(len(TERMS), 39)
        self.assertEqual([row["term"] for row in self.store.query("SELECT term FROM police_terms ORDER BY rowid")], TERMS)

    def test_insert_update_upsert_and_delete_triggers_keep_exact_ids(self):
        self.insert_record("police", "加強治安與反詐騙作為", "h1")
        self.insert_record("other", "辦公用品採購", "h2")
        self.assertEqual(self.marked(), [1])

        self.store.execute_batch("UPDATE records SET title='酒駕防制' WHERE external_id='other';")
        self.assertEqual(self.marked(), [1, 2])
        self.store.execute_batch("UPDATE records SET title='一般行政' WHERE external_id='police';")
        self.assertEqual(self.marked(), [2])

        self.insert_record("upsert", "一般採購", "h3")
        self.assertEqual(self.marked(), [2])
        self.store.execute_batch("""
            INSERT INTO records (source_id,kind,external_id,title,official_url,fetched_at,content_sha256,rights_class)
              VALUES ('N-TEST','bill','upsert','監視器更新','https://example.org','2026-12-03T00:00:00Z','h4','METADATA_ONLY')
            ON CONFLICT(source_id,external_id) DO UPDATE SET
              title=excluded.title, content_sha256=excluded.content_sha256
              WHERE records.content_sha256 <> excluded.content_sha256;
        """)
        self.assertEqual(self.marked(), [2, 3])

        self.store.execute_batch("DELETE FROM records WHERE external_id IN ('other','upsert');")
        self.assertEqual(self.marked(), [])

    def test_apply_schema_rebuilds_only_when_terms_differ(self):
        self.insert_record("police", "家庭暴力防治", "h1")
        self.insert_record("other", "文具用品", "h2")
        self.assertEqual(self.marked(), [1])

        self.store.execute_batch("DELETE FROM police_terms; DELETE FROM police_records; INSERT INTO police_terms(term) VALUES ('舊詞');")
        calls = []
        real = self.store.execute_batch
        def observed(sql):
            calls.append(sql)
            return real(sql)
        with patch.object(self.store, "execute_batch", side_effect=observed):
            self.store.apply_schema()
        self.assertEqual(len(calls), 2)
        self.assertIn("INSERT OR IGNORE INTO police_records(record_id) SELECT id FROM records WHERE", calls[1])
        self.assertIn("CAST(X'", calls[1])
        self.assertNotIn("家庭暴力", calls[1])
        self.assertEqual(self.marked(), [1])
        self.assertEqual({row["term"] for row in self.store.query("SELECT term FROM police_terms")}, set(TERMS))

        calls.clear()
        with patch.object(self.store, "execute_batch", side_effect=observed):
            self.assertEqual(self.store.apply_schema(), 0)
        self.assertEqual(len(calls), 1)


if __name__ == "__main__":
    unittest.main()
