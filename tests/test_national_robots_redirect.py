import unittest

from intel_v2 import http_fetch
from national.adapters.http import RegistryRobotsPolicy

TARGET = "https://www.tycc.gov.tw/TC/404.html"
ROBOTS = "https://www.tycc.gov.tw/robots.txt"


def policy():
    return RegistryRobotsPolicy([], absent_when_redirect_to=TARGET, user_agent="test", documented_open_api=False)


class RelativeRobotsRedirectTests(unittest.TestCase):
    def test_relative_location_matching_target_is_absent(self):
        self.assertTrue(policy().redirect_is_absent(ROBOTS, 302, "/TC/404.html"))

    def test_absolute_location_still_matches(self):
        self.assertTrue(policy().redirect_is_absent(ROBOTS, 302, TARGET))

    def test_relative_location_elsewhere_is_rejected(self):
        with self.assertRaises(http_fetch.RobotsDisallowed):
            policy().redirect_is_absent(ROBOTS, 302, "/TC/other.html")

    def test_missing_location_is_rejected(self):
        with self.assertRaises(http_fetch.RobotsDisallowed):
            policy().redirect_is_absent(ROBOTS, 302, None)


if __name__ == "__main__":
    unittest.main()
