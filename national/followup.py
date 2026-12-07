"""Detect follow-up commitment phrases in police answers to councilors."""

FOLLOWUP_PHRASES = (
    "會後提供",
    "會後補充",
    "書面資料",
    "書面答復",
    "書面回復",
    "專案報告",
    "送市府研究",
    "研究辦理",
    "再向議員報告",
    "儘速改善",
)


def followup_terms(text):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    compact = "".join(text.split())
    return [phrase for phrase in FOLLOWUP_PHRASES if phrase in compact]


def has_followup(text):
    return bool(followup_terms(text))


SNIPPET_LIMIT = 120


def followup_snippet(text, limit=SNIPPET_LIMIT):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    if isinstance(limit, bool) or not isinstance(limit, int) or limit < 20:
        raise ValueError("limit must be an int >= 20")
    compact = "".join(text.split())
    pos = None
    phrase = None
    for candidate in FOLLOWUP_PHRASES:
        found = compact.find(candidate)
        if found == -1:
            continue
        if pos is None or found < pos or (
            found == pos and len(candidate) > len(phrase)
        ):
            pos = found
            phrase = candidate
    if phrase is None:
        return None
    if len(compact) <= limit:
        return compact
    width = limit - 2
    start = max(0, pos - (width - len(phrase)) // 2)
    start = min(start, len(compact) - width)
    end = start + width
    return ("…" if start > 0 else "") + compact[start:end] + (
        "…" if end < len(compact) else ""
    )
