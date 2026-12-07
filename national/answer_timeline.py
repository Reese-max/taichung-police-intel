"""List every past police answer matching a keyword, oldest first."""
from national.txg_qa import excerpt


def answer_timeline(exchanges, keyword):
    if not isinstance(keyword, str):
        raise ValueError("keyword must be a str")
    needle = "".join(keyword.split())
    if not needle:
        raise ValueError("keyword must be non-empty")

    try:
        items = list(exchanges)
    except TypeError:
        raise ValueError("exchanges must be an iterable of dicts") from None
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("exchange must be a dict")
        for key in ("councilor", "question_excerpt", "answer_excerpt"):
            if not isinstance(item.get(key), str):
                raise ValueError(key + " must be str")
        for key in ("date", "official_url", "answerer"):
            if item.get(key) is not None and not isinstance(item[key], str):
                raise ValueError(key + " must be str or None")

    matches = sorted(
        (item for item in items
         if needle in "".join(item["question_excerpt"].split())
         or needle in "".join(item["answer_excerpt"].split())),
        key=lambda item: (item.get("date") is None, item.get("date") or ""),
    )
    return [
        {
            "date": item.get("date"),
            "councilor": item["councilor"],
            "answerer": item.get("answerer"),
            "question_excerpt": excerpt(item["question_excerpt"]),
            "answer_excerpt": excerpt(item["answer_excerpt"]),
            "official_url": item.get("official_url"),
        }
        for item in matches
    ]
