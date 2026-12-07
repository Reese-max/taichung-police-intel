#!/usr/bin/env python3
"""Turn a Taoyuan police work-report text file into dated councilor/police exchanges (offline)."""
import argparse
import json
from pathlib import Path
import re
import sys
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from national.answer_timeline import answer_timeline
from national.forecast import rank_question_topics
from national.tao_qa import followup_exchanges, parse_exchanges, report_date


def report_url(url):
    parts = None
    if isinstance(url, str):
        try:
            parts = urlsplit(url)
        except ValueError:
            parts = None
    if (parts is None
            or parts.scheme != "https"
            or parts.netloc != "www.tycc.gov.tw"
            or parts.query
            or parts.fragment
            or not unquote(parts.path).startswith("/upload/41/")
            or not parts.path.lower().endswith(".pdf")):
        raise ValueError("url must be a tycc.gov.tw /upload/41/ PDF link")
    return url


def build_records(text, url, *, followups=False, councilor=None, forecast=False,
                  timeline=None):
    url = report_url(url)
    if followups and forecast:
        raise ValueError("--forecast cannot be combined with --followups")
    if timeline is not None and (followups or forecast):
        raise ValueError("--timeline cannot be combined with --followups or --forecast")
    if councilor is not None and (not isinstance(councilor, str)
                                  or re.fullmatch(r"[一-鿿]{2,4}", councilor) is None):
        raise ValueError("invalid councilor name")
    day = report_date(text)
    exchanges = followup_exchanges(text) if followups else parse_exchanges(text)
    records = [
        {"date": day, **exchange, "official_url": url}
        for exchange in exchanges
        if councilor is None or exchange["councilor"] == councilor
    ]
    if forecast:
        return rank_question_topics(records)
    if timeline is not None:
        return answer_timeline(records, timeline)
    return records


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("text_file")
    parser.add_argument("--url", required=True)
    parser.add_argument("--councilor")
    parser.add_argument("--followups", action="store_true")
    parser.add_argument("--forecast", action="store_true")
    parser.add_argument("--timeline", metavar="KEYWORD")
    args = parser.parse_args(argv)
    try:
        text = Path(args.text_file).read_text(encoding="utf-8")
        result = build_records(text, args.url, followups=args.followups,
                               councilor=args.councilor, forecast=args.forecast,
                               timeline=args.timeline)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (ValueError, OSError) as error:
        print(json.dumps({"status": "ERROR", "error": str(error)}, ensure_ascii=False),
              file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
