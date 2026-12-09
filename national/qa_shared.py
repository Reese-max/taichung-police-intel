"""Shared helpers for the council Q/A parsers (Taichung/Taoyuan/Tainan):
excerpt clipping, substantive-turn detection and the same-councilor run merge."""
import re
import unicodedata

EXCERPT_LIMIT = 120
SUBSTANTIVE_MIN_CHARS = 15


def excerpt(text, limit=EXCERPT_LIMIT):
    collapsed = " ".join(text.split())
    if len(collapsed) <= limit:
        return collapsed
    return collapsed[: limit - 1] + "…"


# CJK ideographs (incl. ext-A, compat, kana middle dot) plus CJK punctuation.
# A single space between two such characters is a PDF line-wrap artifact and is
# dropped; spaces touching Latin letters or digits are kept.
_CJK_EDGE = r"぀-ヿ㐀-䶿一-鿿豈-﫿，。、；：？！「」『』（）【】《》〈〉—…・〜～"
_CJK_SPACE_RE = re.compile(r"(?<=[" + _CJK_EDGE + r"]) (?=[" + _CJK_EDGE + r"])")


def clean_cjk_spaces(text):
    """Join CJK text split by stray PDF-layout spaces: 小檜 溪 -> 小檜溪,
    來 ？ -> 來？;  but A 1 段 keeps its spaces."""
    return _CJK_SPACE_RE.sub("", text)


def excerpt_clean(text, limit=EXCERPT_LIMIT):
    """excerpt() with CJK space cleanup applied before the 120-char cut."""
    # collapse first: PDF line breaks (newline, double space) only become one space after the collapse
    return excerpt(clean_cjk_spaces(" ".join(text.split())), limit)


def is_substantive(text):
    """A turn counts only if >=15 chars survive once whitespace and punctuation go."""
    kept = [
        ch for ch in text
        if not ch.isspace() and not unicodedata.category(ch).startswith("P")
    ]
    return len(kept) >= SUBSTANTIVE_MIN_CHARS


# Require a title or a plausible Chinese name. Ordinary
# prose such as「警方表示：」and「請回答：」is not a speaker marker.
_SURNAME = "陳林黃張李王吳劉蔡楊許鄭謝洪郭邱曾廖賴徐周葉蘇莊呂江何蕭羅高潘簡朱鍾游詹胡施沈余盧梁趙顏柯翁魏孫戴范方宋鄧杜侯曹薛丁卓馬董溫藍蔣石古紀姚連馮歐湯"
_NEXT_SPEAKER_RE = re.compile(
    r"(?:[" + _SURNAME + r"]?(?:警察|消防)?(?:副市長|市長|副局長|局長|議員|主席|處長|科長|所長|隊長)(?:答|問|表示)?"
    r"|[" + _SURNAME + r"][\u4e00-\u9fff]{1,2}"
    r"(?:答|問|表示))[:：]"
)
_QUESTION_RE = re.compile(r"警察局|局長|分局|[？?](?=\s*(?:[。！!；;]|$))|[嗎呢](?:[。！!？?]|$)")
_COURTESY_RE = re.compile(
    r"^(?:謝謝主席|市長(?:先)?請坐|市長好|副市長好|局長好|辛苦了|"
    r"(?:市長|副市長)(?=[、，,。！!；;\s]|$)|"
    r"[^。！？]*?(?:大家午安|大家好)|(?:大家|各位).*?(?:午安|好)|午安|大家好|請坐|一整個早上的)"
)


def _skip_courtesy(text):
    # Only discard complete leading courtesy clauses; preserve the question.
    clauses = re.split(r"(?<=[、，,。！!；;])", text.strip())
    while len(clauses) > 1 and _COURTESY_RE.match(clauses[0].strip()):
        clauses.pop(0)
    return "".join(clauses).lstrip(" 、，,。！!；;\n\t")


def _answer_body(turn):
    return _NEXT_SPEAKER_RE.split(turn, maxsplit=1)[0]


def merge_qa_turns(turns, *, other_breaks=True):
    """Merge a flat turn list into one exchange per councilor run.

    turns: iterable of dicts {key:(role,name), speaker:str, text:str, index:int}
    where role is "councilor" | "police" | "other" and key must be equal iff two
    turns belong to the same speaker run (same councilor / same answerer).
    A run starts at a councilor block and continues through that councilor's
    turns and police replies; a different councilor always ends it, and "other"
    blocks end it unless other_breaks=False (e.g. Tainan chairs interject).
    Yields {councilor, first_index, question_text, answerer, answer_index,
    answer_text}; runs without a substantive police answer yield nothing.
    """
    blocks = []
    for turn in turns:
        if blocks and blocks[-1][0] == turn["key"]:
            blocks[-1][1].append(turn)
        else:
            blocks.append((turn["key"], [turn]))

    def joined(members):
        return "".join(member["text"] for member in members)

    exchanges = []
    index = 0
    while index < len(blocks):
        key, members = blocks[index]
        index += 1
        if key[0] != "councilor":
            continue
        question_turns = [members]
        answer_turns = []
        while index < len(blocks):
            next_key, next_members = blocks[index]
            if next_key == key or next_key[0] == "police":
                (question_turns if next_key == key else answer_turns).append(
                    next_members)
            elif next_key[0] == "other" and not other_breaks:
                pass
            else:
                break
            index += 1
        answers = [turn for turn in answer_turns
                   if is_substantive(_answer_body(joined(turn)))]
        if not answers:
            continue
        answer_turn = max(
            answers, key=lambda turn: len(" ".join(_answer_body(joined(turn)).split())))
        question_turn = next(
            (turn for turn in question_turns if is_substantive(joined(turn))),
            question_turns[0])
        candidates = [member for turn in question_turns for member in turn
                      if _QUESTION_RE.search(member["text"])]
        preceding = [member for member in candidates
                     if member["index"] < answer_turn[0]["index"]]
        if preceding or candidates:
            question_text = _skip_courtesy((preceding[-1] if preceding else candidates[0])["text"])
        else:
            question_text = joined(question_turn)
        exchanges.append({
            "councilor": key[1],
            "first_index": question_turns[0][0]["index"],
            "question_text": question_text,
            "answerer": answer_turn[0]["speaker"],
            "answer_index": answer_turn[0]["index"],
            "answer_text": _answer_body(joined(answer_turn)),
        })
    return exchanges
