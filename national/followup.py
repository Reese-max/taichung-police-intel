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
