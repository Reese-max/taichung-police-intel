"""Rank past councilor questions by police-topic hits for verifiable forecasting."""
from national.store import police_terms


def rank_question_topics(exchanges, terms=None, max_sources=3):
    if isinstance(max_sources, bool) or not isinstance(max_sources, int) or max_sources < 1:
        raise ValueError("max_sources must be an int >= 1")
    if terms is None:
        terms = police_terms()
    elif (not isinstance(terms, (list, tuple))
          or any(not isinstance(term, str) or not term for term in terms)):
        raise ValueError("terms must be a list/tuple of non-empty str")

    try:
        items = list(exchanges)
    except TypeError:
        raise ValueError("exchanges must be an iterable of dicts") from None
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("exchange must be a dict")
        if (not isinstance(item.get("councilor"), str)
                or not isinstance(item.get("question_excerpt"), str)):
            raise ValueError("councilor and question_excerpt must be str")
        for key in ("date", "official_url"):
            if item.get(key) is not None and not isinstance(item[key], str):
                raise ValueError(key + " must be str or None")

    def date_key(value):
        # (is not None, date) puts None strictly last under reverse=True while
        # keeping every real string - including "" - ahead of undated entries.
        return (value is not None, value if value is not None else "")

    compacts = ["".join(item["question_excerpt"].split()) for item in items]
    topics = []
    # Built in terms order; the stable sorts below keep it as the final tiebreaker.
    for term in terms:
        matches = sorted(
            (item for item, compact in zip(items, compacts) if term in compact),
            key=lambda item: date_key(item.get("date")),
            reverse=True,
        )
        if not matches:
            continue
        dates = [item["date"] for item in matches if item.get("date") is not None]
        topics.append({
            "topic": term,
            "exchanges": len(matches),
            "councilors": sorted({item["councilor"] for item in matches}),
            "latest_date": max(dates) if dates else None,
            "sources": [
                {
                    "date": item.get("date"),
                    "councilor": item["councilor"],
                    "official_url": item.get("official_url"),
                    "question_excerpt": item["question_excerpt"],
                }
                for item in matches[:max_sources]
            ],
        })
    topics.sort(key=lambda topic: date_key(topic["latest_date"]), reverse=True)
    topics.sort(key=lambda topic: topic["exchanges"], reverse=True)
    return topics
