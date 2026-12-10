from __future__ import annotations

import importlib.util
import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest import mock

from intel_v2.discovery_adapter import DiscoveryFeedError, load_feed


ROOT = Path(__file__).resolve().parents[1]
SCRIPT_PATH = ROOT / "scripts/discovery-signals.py"
FEED_PATH = ROOT / "tests/fixtures/discovery/dashboard-feed.v1.json"
FEED_URL = "https://example.test/feed.json"


def load_script_module():
    spec = importlib.util.spec_from_file_location("discovery_signals_script", SCRIPT_PATH)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class DiscoverySignalsFeedUrlTests(unittest.TestCase):
    def setUp(self):
        self.module = load_script_module()
        self.feed = load_feed(str(FEED_PATH))

    def run_main(self, module, argv):
        with mock.patch.object(sys, "argv", argv):
            return module.main()

    def test_build_uses_feed_url(self):
        fake = mock.Mock(return_value=self.feed)
        with mock.patch.object(self.module, "fetch_feed", fake):
            payload = self.module.build(
                None,
                None,
                None,
                datetime(2026, 9, 21, tzinfo=timezone.utc),
                5,
                "LIVE",
                feed_url=FEED_URL,
            )
        fake.assert_called_once_with(FEED_URL)
        self.assertEqual(payload["status"], "LIVE")
        self.assertEqual(payload["counts"]["feed_item_count"], 4)

    def test_generate_with_feed_url_writes_live_payload(self):
        fake = mock.Mock(return_value=self.feed)
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "out.json"
            argv = [
                "discovery-signals.py", "generate",
                "--feed-url", FEED_URL,
                "--output", str(output),
                "--now", "2026-09-21T00:00:00Z",
            ]
            with mock.patch.object(self.module, "fetch_feed", fake):
                result = self.run_main(self.module, argv)
            self.assertEqual(result, 0)
            self.assertTrue(output.exists())
            payload = json.loads(output.read_text(encoding="utf-8"))
            self.assertEqual(payload["status"], "LIVE")

    def test_generate_rejects_feed_and_feed_url(self):
        fake = mock.Mock(return_value=self.feed)
        with tempfile.TemporaryDirectory() as tmp:
            argv = [
                "discovery-signals.py", "generate",
                "--feed", str(FEED_PATH),
                "--feed-url", FEED_URL,
                "--output", str(Path(tmp) / "out.json"),
            ]
            with mock.patch.object(self.module, "fetch_feed", fake):
                with self.assertRaises(SystemExit) as ctx:
                    self.run_main(self.module, argv)
        self.assertEqual(ctx.exception.code, 2)
        fake.assert_not_called()

    def test_generate_feed_error_returns_2_and_writes_nothing(self):
        fake = mock.Mock(side_effect=DiscoveryFeedError("down"))
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "out.json"
            argv = [
                "discovery-signals.py", "generate",
                "--feed-url", FEED_URL,
                "--output", str(output),
            ]
            with mock.patch.object(self.module, "fetch_feed", fake):
                result = self.run_main(self.module, argv)
            self.assertEqual(result, 2)
            self.assertFalse(output.exists())

    def test_generate_feed_error_preserves_existing_output(self):
        fake = mock.Mock(side_effect=DiscoveryFeedError("down"))
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "out.json"
            output.write_text('{"keep": true}', encoding="utf-8")
            argv = [
                "discovery-signals.py", "generate",
                "--feed-url", FEED_URL,
                "--output", str(output),
            ]
            with mock.patch.object(self.module, "fetch_feed", fake):
                result = self.run_main(self.module, argv)
            self.assertEqual(result, 2)
            self.assertEqual(json.loads(output.read_text(encoding="utf-8")), {"keep": True})

    def test_generate_with_feed_fixture_still_fixture_only(self):
        fake = mock.Mock(return_value=self.feed)
        with tempfile.TemporaryDirectory() as tmp:
            output = Path(tmp) / "fixture.json"
            argv = [
                "discovery-signals.py", "generate",
                "--feed", str(FEED_PATH),
                "--output", str(output),
            ]
            with mock.patch.object(self.module, "fetch_feed", fake):
                result = self.run_main(self.module, argv)
            self.assertEqual(result, 0)
            payload = json.loads(output.read_text(encoding="utf-8"))
            self.assertEqual(payload["status"], "FIXTURE_ONLY")
        fake.assert_not_called()


if __name__ == "__main__":
    unittest.main()
