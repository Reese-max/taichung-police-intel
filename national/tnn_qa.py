"""Parse Tainan council proceedings page text into councilor Q / police A exchanges."""
import re

from national.tao_qa import excerpt

_POLICE = r"(?P<police>警察局[一-鿿]{0,8}?(?:副局長|局長|分局長|大隊長|隊長|科長|主任)[一-鿿]{1,3})"
_COUNCILOR = r"(?P<sur>[一-鿿])議員(?P<given>[一-鿿]{1,3})"
_OTHER = r"(?P<other>[一-鿿]{1,12})"

MARKER_RE = re.compile(
    r"^[ 　\t]*(?:" + _POLICE + r"|" + _COUNCILOR + r"|" + _OTHER + r")[:：]",
    re.MULTILINE,
)


def parse_exchanges(text):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    matches = list(MARKER_RE.finditer(text))
    exchanges = []
    pending = None
    for index, match in enumerate(matches):
        end = matches[index + 1].start() if index + 1 < len(matches) else len(text)
        body = text[match.end():end]
        if match.group("police") is not None:
            if not body.strip():
                continue
            if pending is not None and pending[1].strip():
                exchanges.append(
                    {
                        "councilor": pending[0],
                        "question_excerpt": excerpt(pending[1]),
                        "answerer": match.group("police"),
                        "answer_excerpt": excerpt(body),
                    }
                )
            pending = None
        elif match.group("sur") is not None:
            pending = (match.group("sur") + match.group("given"), body)
        # other speaker: do nothing, leave pending unchanged
    return exchanges
