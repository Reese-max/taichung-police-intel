"""Merge Taichung council transcript turns into councilor question / police answer exchanges."""
from datetime import date
import re
import uuid

from national.qa_shared import (
    EXCERPT_LIMIT,
    QA_TOPIC_GROUPS,
    SUBSTANTIVE_MIN_CHARS,
    SURNAME_PATTERN,
    excerpt,
    excerpt_around,
    is_substantive,
    merge_qa_turns,
    promise_qa_turns,
    topic_qa_turns,
)

TXG_MEETING_RECORD_BASE = "https://yishi.tccc.gov.tw/meeting-records/"

# The name part also accepts ?/？: 2nd-term transcripts carry a corrupted
# glyph in place of a name character (張議員?分 = 張加分), seen 2026-12-31.
_COUNCILOR_RE = re.compile(
    r"^(" + SURNAME_PATTERN + r")議員([一-鿿?？]{1,3})$")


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


_HANDOFF_WORDS = ("答復", "答覆", "回答", "回覆", "回復", "回應", "說明",
                  "報告", "警察局", "局長")
_HANDOFF_EXCLUDED = ("請坐", "休息", "散會", "下一位", "議員發言", "議員質詢")
_OTHER_BUREAUS = ("交通局", "消防局", "環保局", "環境保護局", "衛生局",
                  "教育局", "社會局", "建設局", "都發局", "民政局", "勞工局",
                  "經發局", "財政局", "法制局")


def _is_handoff(turn):
    """A short chair/mayor turn that hands the question to an official."""
    if turn["key"][0] != "other":
        return False
    speaker = turn["speaker"].strip()
    if not (speaker.startswith("主席")
            or "議長" in speaker or "市長" in speaker):
        return False
    text = "".join(turn["text"].split())
    if len(text) > 40:
        return False
    if "請" not in text or not any(word in text for word in _HANDOFF_WORDS):
        return False
    if any(word in text for word in _HANDOFF_EXCLUDED):
        return False
    return "警察" in text or not any(
        bureau in text for bureau in _OTHER_BUREAUS)


def _move_handoffs(turns):
    """Move a hand-off group behind the police reply it introduces.

    [councilor][handoff][police][police] becomes
    [councilor][police][police][handoff]: a maximal group of consecutive
    `other` turns is moved only when it sits directly between a councilor
    turn and a police turn and every turn in it passes _is_handoff. The
    group is moved, not deleted, so it still ends the run after the reply.
    """
    result = []
    index = 0
    while index < len(turns):
        if turns[index]["key"][0] != "other":
            result.append(turns[index])
            index += 1
            continue
        end = index
        while end < len(turns) and turns[end]["key"][0] == "other":
            end += 1
        group = turns[index:end]
        if (index > 0 and turns[index - 1]["key"][0] == "councilor"
                and end < len(turns) and turns[end]["key"][0] == "police"
                and all(_is_handoff(turn) for turn in group)):
            police_end = end
            while (police_end < len(turns)
                   and turns[police_end]["key"][0] == "police"):
                police_end += 1
            result.extend(turns[end:police_end])
            result.extend(group)
            index = police_end
        else:
            result.extend(group)
            index = end
    return result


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
    return _move_handoffs(turns)


def pair_police_exchanges(paragraphs, dropped=None, context=False):
    # A run: consecutive blocks belonging to one councilor or the police. A
    # different councilor or a non-questioning speaker (chair, other agencies)
    # ends the run, so one run covers one councilor's whole questioning.
    # _turns first moves a short chair/mayor hand-off (請…答復/說明) sitting
    # between the question and the police reply behind that reply, so the
    # reply pairs and the hand-off still ends the run afterwards.
    return [
        {
            "councilor": run["councilor"],
            "question_ordinal": run["first_index"],
            "question_excerpt": excerpt(run["question_text"]),
            "answerer": run["answerer"],
            "answer_ordinal": run["answer_index"],
            "answer_excerpt": excerpt(run["answer_text"]),
        }
        for run in merge_qa_turns(_turns(paragraphs), dropped=dropped,
                                  context=context)
    ]


def topic_exchanges(paragraphs):
    """Extra exchanges inside a questioning: one per additional police
    topic, then up to two quoting a promise to report back."""
    turns = _turns(paragraphs)
    topics = list(topic_qa_turns(turns))
    shown = [
        (run["answer_index"], excerpt(run["answer_text"]))
        for run in merge_qa_turns(turns)
    ] + [(item["answer_index"], item["answer_text"]) for item in topics]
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
        for run in topics + promise_qa_turns(turns, shown)
    ]


_QUESTION_INTENT_RE = re.compile(
    r"[？?嗎呢]|請|如何|為何|是否|多少|怎麼|什麼|建議|希望")
_POLICE_WORDS = ("警察", "警局", "警方", "員警", "分局", "派出所", "分駐所")


def unanswered_questions(paragraphs):
    """Questions addressed to the police whose run holds no paired reply.

    Same run rule as merge_qa_turns: a run starts at a councilor block and
    continues through that councilor's and police blocks. A run is skipped
    when merge_qa_turns already pairs a reply inside it, or when its
    councilor has a paired exchange anywhere in this meeting. In the
    remaining runs the first councilor turn that is substantive, asks for
    something and is addressed to the police — by naming a police unit, or
    by naming a QA_TOPIC_GROUPS term in a run that reaches a police block —
    becomes one record with an empty answer; the reply is never guessed.
    A run reaches the police when it holds a police block or the first
    non-councilor block after it is a police block. A short chair/mayor
    hand-off between the question and a police reply is moved behind the
    reply by _move_handoffs, so that reply pairs instead of the question
    being kept here as unanswered.
    """
    paired = pair_police_exchanges(paragraphs)
    if not paired:
        return []
    answered = {item["councilor"] for item in paired}

    blocks = []
    for turn in _turns(paragraphs):
        if blocks and blocks[-1][0] == turn["key"]:
            blocks[-1][1].append(turn)
        else:
            blocks.append((turn["key"], [turn]))

    results = []
    emitted = set()
    index = 0
    while index < len(blocks):
        key, members = blocks[index]
        index += 1
        if key[0] != "councilor":
            continue
        run = [(key, members)]
        while index < len(blocks):
            next_key, next_members = blocks[index]
            if next_key == key or next_key[0] == "police":
                run.append((next_key, next_members))
            else:
                break
            index += 1
        councilor = key[1]
        if councilor in answered or councilor in emitted:
            continue
        run_turns = [turn for _, block in run for turn in block]
        if merge_qa_turns(run_turns):
            continue
        reaches = any(block_key[0] == "police" for block_key, _ in run)
        for block_key, _ in blocks[index:]:
            if block_key[0] == "councilor":
                continue
            reaches = reaches or block_key[0] == "police"
            break
        for turn in run_turns:
            if turn["key"][0] != "councilor":
                continue
            text = turn["text"]
            if not is_substantive(text) or not _QUESTION_INTENT_RE.search(text):
                continue
            terms = [term for group in QA_TOPIC_GROUPS for term in group
                     if term in text]
            if not (any(word in text for word in _POLICE_WORDS)
                    or terms and reaches):
                continue
            results.append({
                "councilor": councilor,
                "question_ordinal": run[0][1][0]["index"],
                "question_excerpt": excerpt_around(text, terms or _POLICE_WORDS),
                "answerer": "警察局",
                "answer_ordinal": None,
                "answer_excerpt": "",
                "unanswered": True,
            })
            emitted.add(councilor)
            break
    return results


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
        if "unanswered" in item and not isinstance(item["unanswered"], bool):
            raise ValueError("exchange unanswered must be a bool")
        unanswered = item.get("unanswered", False)
        if not councilor.strip() or not question.strip() \
                or (unanswered is not True and not answer.strip()):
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
                "outcome": None if unanswered is True else excerpt(answer),
                "official_url": TXG_MEETING_RECORD_BASE + proceedings_id,
            }
        )
    return records
