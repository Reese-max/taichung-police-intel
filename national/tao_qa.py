"""Parse Taoyuan council police work-report text into councilor Q / police A exchanges."""
import re
from datetime import date

EXCERPT_LIMIT = 120

DATE_RE = re.compile(r"[（(]\s*(\d{2,3})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日\s*[）)]")
MARKER_RE = re.compile(
    r"(?:^|(?<=[。！？；」]))[ 　\t]*"
    r"(?:(?P<sur>[一-鿿])議員(?P<given>[一-鿿]{1,3})問[:：]"
    r"|再問[:：]"
    r"|(?P<label>[一-鿿]{0,8}(?:局長|隊長|科長|主任|所長))答[:：])",
    re.MULTILINE,
)


def excerpt(text, limit=EXCERPT_LIMIT):
    collapsed = " ".join(text.split())
    if len(collapsed) <= limit:
        return collapsed
    return collapsed[: limit - 1] + "…"


def report_date(text):
    match = DATE_RE.search(text)
    if not match:
        return None
    year, month, day = (int(group) for group in match.groups())
    try:
        return date(year + 1911, month, day).isoformat()
    except ValueError:
        return None


def parse_exchanges(text):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    matches = list(MARKER_RE.finditer(text))
    segments = []
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        if match.group("sur") is not None:
            kind, name = "question", match.group("sur") + match.group("given")
        elif match.group("label") is not None:
            kind, name = "answer", match.group("label")
        else:
            kind, name = "followup", None
        segments.append((kind, name, text[match.end() : end]))

    exchanges = []
    councilor = None
    pending = None
    for kind, name, body in segments:
        if kind == "question":
            councilor = name
            pending = (name, body)
        elif kind == "followup":
            pending = (councilor, body) if councilor is not None else None
        else:
            if pending is not None:
                exchanges.append(
                    {
                        "councilor": pending[0],
                        "question_excerpt": excerpt(pending[1]),
                        "answerer": name,
                        "answer_excerpt": excerpt(body),
                    }
                )
            pending = None
    return exchanges
