"""Pair Taichung council transcript paragraphs into councilor question / police answer exchanges."""
import re

EXCERPT_LIMIT = 120

_COUNCILOR_RE = re.compile(r"^([一-鿿])議員([一-鿿]{1,3})$")


def excerpt(text, limit=EXCERPT_LIMIT):
    collapsed = " ".join(text.split())
    if len(collapsed) <= limit:
        return collapsed
    return collapsed[: limit - 1] + "…"


def councilor_name(speaker):
    match = _COUNCILOR_RE.fullmatch(speaker.strip())
    if match is None:
        return None
    return match.group(1) + match.group(2)


def is_police(speaker):
    return "警察局" in speaker


def _role(speaker):
    name = councilor_name(speaker)
    if name is not None:
        return ("councilor", name)
    if is_police(speaker):
        return ("police",)
    return ("other",)


def pair_police_exchanges(paragraphs):
    items = list(paragraphs)
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("paragraph must be a dict")
        ordinal, speaker, content = item.get("ordinal"), item.get("speaker"), item.get("content")
        if isinstance(ordinal, bool) or not isinstance(ordinal, int):
            raise ValueError("ordinal must be an int")
        if not isinstance(speaker, str) or not isinstance(content, str):
            raise ValueError("speaker and content must be str")
    items.sort(key=lambda item: item["ordinal"])

    blocks = []
    for item in items:
        if not item["content"].strip():
            continue
        role = _role(item["speaker"])
        if blocks and blocks[-1][0] == role:
            blocks[-1][1].append(item)
        else:
            blocks.append((role, [item]))

    exchanges = []
    for index, (role, members) in enumerate(blocks):
        if role[0] != "councilor" or index + 1 >= len(blocks):
            continue
        answer_role, answers = blocks[index + 1]
        if answer_role[0] != "police":
            continue
        exchanges.append({
            "councilor": role[1],
            "question_ordinal": members[0]["ordinal"],
            "question_excerpt": excerpt("".join(member["content"] for member in members)),
            "answerer": answers[0]["speaker"].strip(),
            "answer_ordinal": answers[0]["ordinal"],
            "answer_excerpt": excerpt("".join(member["content"] for member in answers)),
        })
    return exchanges
