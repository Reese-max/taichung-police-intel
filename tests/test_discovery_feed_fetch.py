from __future__ import annotations

import io
import json
import unittest
from pathlib import Path

import urllib.error

from intel_v2.discovery_adapter import (
    DEFAULT_FEED_URL,
    FETCH_TIMEOUT_SECONDS,
    FETCH_USER_AGENT,
    MAX_FEED_BYTES,
    DiscoveryFeedError,
    fetch_feed,
    load_feed,
)


ROOT = Path(__file__).resolve().parents[1]
FEED_PATH = ROOT / "tests/fixtures/discovery/dashboard-feed.v1.json"
FIXTURE_BYTES = FEED_PATH.read_bytes()


class FakeOpener:
    def __init__(self, body: bytes | None = None, exc: BaseException | None = None):
        self.body = body or FIXTURE_BYTES
        self.exc = exc
        self.called_with: tuple | None = None

    def __call__(self, request, timeout):
        self.called_with = (request, timeout)
        if self.exc:
            raise self.exc
        return io.BytesIO(self.body)


class DiscoveryFeedFetchTests(unittest.TestCase):
    def test_default_feed_url(self):
        self.assertEqual(
            DEFAULT_FEED_URL,
            "https://taiwan-intel-dashboard.pages.dev/data/govintel-discovery.json",
        )

    def test_happy_path(self):
        fake = FakeOpener()
        result = fetch_feed(opener=fake)
        expected = load_feed(str(FEED_PATH))
        self.assertEqual(result, expected)

        request, timeout = fake.called_with
        self.assertEqual(request.get_method(), "GET")
        self.assertEqual(request.full_url, DEFAULT_FEED_URL)
        self.assertEqual(request.get_header("User-agent"), FETCH_USER_AGENT)
        self.assertIsNone(request.data)
        self.assertEqual(timeout, FETCH_TIMEOUT_SECONDS)

    def test_oversized_body_raises(self):
        oversized = b" " * (MAX_FEED_BYTES + 1)
        fake = FakeOpener(body=oversized)
        with self.assertRaises(DiscoveryFeedError):
            fetch_feed(opener=fake)

    def test_urlerror_raises(self):
        fake = FakeOpener(exc=urllib.error.URLError("down"))
        with self.assertRaises(DiscoveryFeedError):
            fetch_feed(opener=fake)

    def test_timeout_raises(self):
        fake = FakeOpener(exc=TimeoutError())
        with self.assertRaises(DiscoveryFeedError):
            fetch_feed(opener=fake)

    def test_invalid_json_raises(self):
        fake = FakeOpener(body=b"not json")
        with self.assertRaises(DiscoveryFeedError):
            fetch_feed(opener=fake)

    def test_valid_json_invalid_envelope_raises(self):
        fake = FakeOpener(body=b"{}")
        with self.assertRaises(DiscoveryFeedError):
            fetch_feed(opener=fake)

    def test_invalid_utf8_raises(self):
        fake = FakeOpener(body=b"\xff\xfe")
        with self.assertRaises(DiscoveryFeedError):
            fetch_feed(opener=fake)

    def test_http_scheme_rejected_opener_not_called(self):
        fake = FakeOpener()
        with self.assertRaises(DiscoveryFeedError):
            fetch_feed("http://taiwan-intel-dashboard.pages.dev/x.json", opener=fake)
        self.assertIsNone(fake.called_with)

    def test_credentials_in_url_rejected_opener_not_called(self):
        fake = FakeOpener()
        with self.assertRaises(DiscoveryFeedError):
            fetch_feed("https://user:pw@example.com/x.json", opener=fake)
        self.assertIsNone(fake.called_with)

    def test_load_feed_still_works(self):
        result = load_feed(str(FEED_PATH))
        self.assertIsInstance(result, dict)
        self.assertEqual(result["item_count"], 4)

    def test_load_feed_missing_path_raises(self):
        with self.assertRaises(DiscoveryFeedError):
            load_feed(str(ROOT / "tests/fixtures/discovery/does-not-exist.json"))


if __name__ == "__main__":
    unittest.main()
