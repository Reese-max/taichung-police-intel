"""Merge Taichung council transcript turns into councilor question / police answer exchanges."""
from datetime import date
import re
import uuid

from national.qa_shared import (
    EXCERPT_LIMIT,
    SUBSTANTIVE_MIN_CHARS,
    excerpt,
    is_substantive,
    merge_qa_turns,
    topic_qa_turns,
)

TXG_MEETING_RECORD_BASE = "https://yishi.tccc.gov.tw/meeting-records/"

_COUNCILOR_RE = re.compile(r"^([一-鿿])議員([一-鿿]{1,3})$")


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
        return ("police", speaker.strip())
    return ("other",)


def _substantive(text):
    return is_substantive(text)


def _turns(paragraphs):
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

    turns = []
    for item in items:
        if not item["content"].strip():
            continue
        role = _role(item["speaker"])
        speaker = role[1] if role[0] == "police" else item["speaker"]
        turns.append({
            "key": role,
            "speaker": speaker.strip() if role[0] == "police" else item["speaker"],
            "text": item["content"],
            "index": item["ordinal"],
        })
    return turns


def pair_police_exchanges(paragraphs):
    # A run: consecutive blocks belonging to one councilor or the police. A
    # different councilor or a non-questioning speaker (chair, other agencies)
    # ends the run, so one run covers one councilor's whole questioning.
    return [
        {
            "councilor": run["councilor"],
            "question_ordinal": run["first_index"],
            "question_excerpt": excerpt(run["question_text"]),
            "answerer": run["answerer"],
            "answer_ordinal": run["answer_index"],
            "answer_excerpt": excerpt(run["answer_text"]),
        }
        for run in merge_qa_turns(_turns(paragraphs))
    ]


def topic_exchanges(paragraphs):
    """One extra exchange per additional police topic inside a questioning."""
    return [
        {
            "councilor": run["councilor"],
            "question_ordinal": run["first_index"],
            "question_excerpt": run["question_text"],
            "answerer": run["answerer"],
            "answer_ordinal": run["answer_index"],
            "answer_excerpt": run["answer_text"],
            "topic": run["topic"],
        }
        for run in topic_qa_turns(_turns(paragraphs))
    ]


def exchange_records(meeting, exchanges):
    """Records carrying only a <=120-char question and answer excerpt plus the official link."""
    if not isinstance(meeting, dict):
        raise ValueError("meeting must be a dict")
    proceedings_id = meeting.get("proceedings_id")
    if not isinstance(proceedings_id, str):
        raise ValueError("proceedings_id must be a str")
    try:
        uuid.UUID(proceedings_id)
    except ValueError:
        raise ValueError("proceedings_id must parse as a UUID") from None
    meeting_date = meeting.get("date")
    if not isinstance(meeting_date, str):
        raise ValueError("date must be a str")
    try:
        if date.fromisoformat(meeting_date).isoformat() != meeting_date:
            raise ValueError
    except ValueError:
        raise ValueError("date must be YYYY-MM-DD") from None
    labels = []
    for key in ("session_display", "meeting_type"):
        value = meeting.get(key)
        if value is not None and not isinstance(value, str):
            raise ValueError(key + " must be a str or None")
        if value is not None and value.strip():
            labels.append(value.strip())
    case_number = " ".join(labels) or None

    if isinstance(exchanges, (str, bytes)):
        raise ValueError("exchanges must be an iterable of dicts")
    try:
        items = list(exchanges)
    except TypeError:
        raise ValueError("exchanges must be an iterable of dicts") from None

    records = []
    seen = set()
    for item in items:
        if not isinstance(item, dict):
            raise ValueError("each exchange must be a dict")
        ordinal = item.get("question_ordinal")
        if isinstance(ordinal, bool) or not isinstance(ordinal, int):
            raise ValueError("question_ordinal must be an int")
        councilor = item.get("councilor")
        question = item.get("question_excerpt")
        answerer = item.get("answerer")
        answer = item.get("answer_excerpt")
        if not all(
            isinstance(value, str) for value in (councilor, question, answerer, answer)
        ):
            raise ValueError("exchange councilor, excerpts, and answerer must be str")
        topic = item.get("topic")
        if "topic" in item and (not isinstance(topic, str) or not topic.strip()):
            raise ValueError("exchange topic must be a non-blank str")
        if not councilor.strip() or not question.strip() or not answer.strip():
            continue
        external_id = "txg-qa:" + proceedings_id + ":" + str(ordinal)
        if "topic" in item:
            external_id += ":" + topic
        if external_id in seen:
            continue
        seen.add(external_id)
        records.append(
            {
                "kind": "council_qa",
                "external_id": external_id,
                "title": councilor.strip() + "議員問警察局：" + excerpt(question),
                "case_number": case_number,
                "event_date": meeting["date"],
                "proposer": councilor.strip(),
                "authority": answerer.strip() or "警察局",
                "outcome": excerpt(answer),
                "official_url": TXG_MEETING_RECORD_BASE + proceedings_id,
            }
        )
    return records
