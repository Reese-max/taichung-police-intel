"""Shared helpers for the council Q/A parsers (Taichung/Taoyuan/Tainan):
excerpt clipping, substantive-turn detection and the same-councilor run merge."""
import re
import unicodedata

EXCERPT_LIMIT = 120
SUBSTANTIVE_MIN_CHARS = 15

# Mirrors COMPOUND_SURNAMES in workers/query-gateway/src/national-ask.js.
COMPOUND_SURNAMES = (
    "張簡", "張廖", "簡廖", "范姜", "歐陽", "司馬",
    "諸葛", "上官", "司徒", "皇甫", "東方", "公孫",
)
SURNAME_PATTERN = "(?:" + "|".join(COMPOUND_SURNAMES) + r"|[一-鿿])"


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


# NFKC maps U+F9A6 to 簾 (U+7C3E); the 第1屆 session volumes' PDF text
# layer writes the ROC-year glyph 年 with that code point instead.
_IDEOGRAPH_EXCEPTIONS = {"\uf9a6": "年"}


def unify_ideographs(text):
    """Compatibility ideographs and Kangxi radicals -> normal characters.

    Some PDF text layers (e.g. the Taoyuan 第1屆 session volumes) write
    characters such as 李, 劉 or the year marker 年 as U+F900-block
    compatibility ideographs — identical on screen, different code point,
    so a name or quote typed normally never matches. Each character in
    U+F900-U+FAFF, U+2F800-U+2FA1F and U+2F00-U+2FDF is replaced by its
    one-character NFKC form (plus the exceptions above); everything else —
    full-width punctuation and digits, 啓/啟, 台/臺, Latin letters — stays
    exactly as it is, so the string length and all positions are kept.
    The whole string is NOT NFKC-normalized.
    """
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    return "".join(
        _IDEOGRAPH_EXCEPTIONS.get(ch) or unicodedata.normalize("NFKC", ch)
        if ("\uf900" <= ch <= "\ufaff" or "\u2f00" <= ch <= "\u2fdf"
                or "\U0002f800" <= ch <= "\U0002fa1f")
        else ch
        for ch in text)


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

# Full speaker labels _NEXT_SPEAKER_RE cannot split because the title does
# not sit directly before the colon: <姓><職稱><名><問|再問|追問|答>：,
# <姓><職稱><名>：, <姓名>議員：, 主席（…）：and bare 再問：/追問：.
# Whitespace — line breaks included — may sit between all characters of a
# label and before the colon.
_LABEL_TITLES = (
    "議員", "議長", "副議長", "市長", "副市長", "秘書長", "局長",
    "副局長", "分局長", "大隊長", "處長", "主任", "科長", "所長", "隊長",
)


def _spaced(word):
    """A literal pattern with \\s* between every two characters."""
    return r"\s*".join(word)


_LABEL_TITLE_RE = "|".join(
    _spaced(title) for title in sorted(_LABEL_TITLES, key=len, reverse=True))
_SURNAME_SPACED = ("(?:" + "|".join(_spaced(name) for name in COMPOUND_SURNAMES)
                   + r"|[一-鿿])")

# 主席（<名>）：and bare 再問：/追問： — these cut wherever they appear.
_NEXT_LABEL_RE = re.compile(
    r"主\s*席\s*[（(][^）)]{1,40}[）)]\s*[:：]"
    r"|(?:再\s*問|追\s*問)\s*[:：]")
# Named speaker labels checked by _speaker_label_ok before they cut:
# (a) surname + title + 1-3 Han given + 問/再問/追問/答 + colon;
# (b) surname + title + 2-3 Han given + colon;
# (c) a 2-4 Han name starting with a real surname + 議員 + colon.
_NEXT_LABEL_ABC_RE = re.compile(
    r"(?P<sa>" + _SURNAME_SPACED + r")\s*(?:" + _LABEL_TITLE_RE + r")\s*"
    r"(?P<ga>[一-鿿](?:\s*[一-鿿]){0,2})\s*"
    r"(?:再\s*問|追\s*問|問|答)\s*[:：]"
    r"|(?P<sb>" + _SURNAME_SPACED + r")\s*(?:" + _LABEL_TITLE_RE + r")\s*"
    r"(?P<gb>[一-鿿]\s*[一-鿿](?:\s*[一-鿿])?)\s*[:：]"
    r"|(?:(?P<sc1>" + "|".join(_spaced(name) for name in COMPOUND_SURNAMES)
    + r")(?P<gc1>(?:\s*[一-鿿]){0,2})"
    r"|(?P<sc2>[" + _SURNAME + r"])(?P<gc2>(?:\s*[一-鿿]){1,3}))"
    r"\s*議\s*員\s*[:：]")

# A candidate is prose, not a speaker label, when the surname position
# holds one of these characters or the given-name part holds one of these
# characters or words (請議員說明：, 李議員指出：, 剛才議員提到：).
_LABEL_BAD_SURNAME = "請各該本貴這那位由向跟對和與及給是像謝感"
_LABEL_BAD_GIVEN_CHARS = "說講問提答詢指您的所這那"
_LABEL_BAD_GIVEN_WORDS = ("表示", "認為", "建議", "報告", "關心", "要求", "謝謝")
_LABEL_BEFORE = "。！？!?；;」）)"


def _speaker_label_ok(text, match):
    """A _NEXT_LABEL_ABC_RE match is a real speaker label: the surname
    position is none of _LABEL_BAD_SURNAME and the given name holds none of
    _LABEL_BAD_GIVEN_CHARS/_LABEL_BAD_GIVEN_WORDS. Forms ending in a bare
    colon also need the character before the label to be whitespace or one
    of _LABEL_BEFORE; the 問/答-ending form cuts wherever it appears."""
    surname = "".join((
        match.group("sa") or match.group("sb") or match.group("sc1")
        or match.group("sc2") or "").split())
    given = "".join((
        match.group("ga") or match.group("gb") or match.group("gc1")
        or match.group("gc2") or "").split())
    if len(surname) == 1 and surname in _LABEL_BAD_SURNAME:
        return False
    if (any(char in given for char in _LABEL_BAD_GIVEN_CHARS)
            or any(word in given for word in _LABEL_BAD_GIVEN_WORDS)):
        return False
    if match.group("sa") is not None:
        return True
    pos = match.start()
    return (pos == 0 or text[pos - 1].isspace()
            or text[pos - 1] in _LABEL_BEFORE)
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


def _is_question_turn(text):
    """_QUESTION_RE match minus thanks-only closings such as 好，謝謝局長。 —
    a turn that only thanks the speaker (no question mark or 嗎/呢, not
    substantive, carrying a courtesy word) is not a question."""
    if not _QUESTION_RE.search(text):
        return False
    if is_substantive(text) or any(
            mark in text for mark in ("？", "?", "嗎", "呢")):
        return True
    return not any(mark in text for mark in ("謝謝", "感謝", "辛苦", "請坐"))


def _answer_body(turn):
    """Reply text up to the next speaker label: the earliest of
    _NEXT_SPEAKER_RE, a 主席（…）：/再問：/追問：label, or a
    <姓><職稱><名>：-style label passing _speaker_label_ok. A rejected
    candidate only moves the search past it. Trailing whitespace is
    stripped only when one of the new forms made the cut."""
    pos = 0
    while True:
        best = None
        for kind, regex in enumerate(
                (_NEXT_SPEAKER_RE, _NEXT_LABEL_RE, _NEXT_LABEL_ABC_RE)):
            match = regex.search(turn, pos)
            if match is not None and (
                    best is None or (match.start(), kind) < best[:2]):
                best = (match.start(), kind, match)
        if best is None:
            return turn
        start, kind, match = best
        if kind == 0:
            return turn[:start]
        if kind == 1 or _speaker_label_ok(turn, match):
            return turn[:start].rstrip()
        pos = start + 1


# Topic families used only to keep a question paired with a reply on the same
# subject. Deliberately narrower than QA_TOPIC_GROUPS: words such as 監視器,
# 警力, 檢舉, 派出所, 裝備 and 巡邏 occur in replies on any subject.
_TOPIC_FAMILIES = (
    ("詐騙", "詐欺", "打詐", "防詐", "反詐"),
    ("毒品", "毒駕", "唾液"),
    ("毒駕", "酒駕", "酒測", "酒後駕車", "科技執法", "測速", "違停",
     "違規停車", "拖吊", "交通事故", "車禍", "交通違規", "交通執法",
     "闖紅燈", "行人", "噪音", "改裝車", "飆車", "唾液"),
    ("宿舍", "廳舍", "重建", "整建", "選址", "遷建",
     "增設派出所", "設置派出所", "設立派出所"),
    ("竊盜", "失竊"),
    ("槍枝", "槍砲", "槍擊", "幫派", "黑道", "鬥毆"),
    ("家暴", "家庭暴力", "性侵", "跟騷", "跟蹤騷擾"),
)

# (question terms, reply terms): these words are too common in replies to be
# topic families — 警力 and 交通 appear in answers on any subject — so they are
# checked only from the question side. A reply that names a family but says
# nothing about the asked topic is a mismatch.
_ASKED_ONLY_TOPICS = (
    (("警力", "員額", "缺額", "缺員", "編制", "人力"),
     ("警力", "員額", "缺額", "缺員", "編制", "人力",
      "補足", "分發", "招募", "特考")),
    (("壅塞", "塞車", "車流", "交通疏導"),
     ("壅塞", "塞車", "車流", "疏導", "交通", "路口", "號誌", "路段",
      "違停", "違規停車", "拖吊")),
)


def _families(text):
    # Whitespace is removed entirely: PDF text splits words across lines.
    squashed = "".join(text.split())
    return {number for number, terms in enumerate(_TOPIC_FAMILIES)
            if any(term in squashed for term in terms)}


def _shown_families(text):
    shown = _families(excerpt_clean(text))
    return shown if shown else _families(text)


def _conflict(question, answer):
    asked = _shown_families(question)
    replied = _shown_families(answer)
    if asked:
        return bool(replied) and asked.isdisjoint(replied)
    if replied:
        asked_only = [entry for entry in _ASKED_ONLY_TOPICS
                      if any(term in "".join(excerpt_clean(question).split())
                             for term in entry[0])]
        if asked_only:
            squashed = "".join(answer.split())
            return not any(term in squashed for _, reply_terms in asked_only
                           for term in reply_terms)
    return False


def topic_conflict(question, answer):
    """_conflict() for two non-blank strings; False for anything else."""
    if not isinstance(question, str) or not isinstance(answer, str):
        return False
    if not question.strip() or not answer.strip():
        return False
    return _conflict(question, answer)


def is_mismatched_pair(title, outcome):
    """True for a stored council_qa row whose question and answer excerpts are
    on different topics (a 警力 question stored with a 查緝毒品 reply)."""
    if not isinstance(title, str) or not isinstance(outcome, str):
        return False
    marker = "議員問警察局："
    if marker not in title:
        return False
    return topic_conflict(title.split(marker, 1)[1], outcome)


def mismatched_stored_ids(stored_outcomes, stored_titles, prefixes):
    """Stored ids whose question and reply are on different topics.

    stored_outcomes: list of (external_id, outcome) pairs in store order;
    stored_titles: dict external_id -> title; prefixes: tuple of str the id
    must start with. Returns each matching id once, in input order; rows
    with a None or blank outcome never match.
    """
    found = []
    seen = set()
    for external_id, outcome in stored_outcomes:
        if (not isinstance(external_id, str) or external_id in seen
                or not external_id.startswith(prefixes)
                or not isinstance(outcome, str) or not outcome.strip()):
            continue
        if is_mismatched_pair(stored_titles.get(external_id), outcome):
            seen.add(external_id)
            found.append(external_id)
    return found


def stale_document_ids(stored_outcomes, prefix, found_ids):
    """Stored ids of one re-read document that the parse no longer produces.

    stored_outcomes: list of (external_id, outcome) pairs; prefix: str the
    document's ids start with; found_ids: iterable of the ids this re-read
    produced. Returns the distinct str ids under prefix absent from
    found_ids, in input order. An empty found_ids returns [] — an empty
    parse must never delete anything — and a parse that lost more than
    half the document's stored rows returns None: it is not trusted.
    """
    stored = []
    seen = set()
    for external_id, _ in stored_outcomes:
        if (isinstance(external_id, str) and external_id.startswith(prefix)
                and external_id not in seen):
            seen.add(external_id)
            stored.append(external_id)
    found = set(found_ids)
    if not found:
        return []
    if len(found) * 2 < len(stored):
        return None
    return [external_id for external_id in stored if external_id not in found]


def _from_term(text, terms):
    """Text from the sentence holding the earliest term, or the cleaned text."""
    collapsed = clean_cjk_spaces(" ".join(text.split()))
    pos = -1
    for term in terms:
        at = collapsed.find(term)
        if at >= 0 and (pos < 0 or at < pos):
            pos = at
    if pos < 0:
        return collapsed
    start = max(
        collapsed.rfind(mark, 0, pos) for mark in _SENTENCE_ENDS) + 1
    if pos - start > 80:
        start = pos - 20
    return collapsed[start:]


def _repair_pairing(before, answer_body):
    """On-topic question excerpt for an off-topic reply, else a topic-free one."""
    reply_families = _families(answer_body)
    for member in reversed(before):
        shared = _families(member["text"]) & reply_families
        if not shared:
            continue
        cleaned = clean_cjk_spaces(" ".join(member["text"].split()))
        family = min(shared, key=lambda number: min(
            (cleaned.find(term) for term in _TOPIC_FAMILIES[number]
             if cleaned.find(term) >= 0), default=len(cleaned) + 1))
        terms = _TOPIC_FAMILIES[family]
        return (_from_term(_skip_courtesy(member["text"]), terms),
                _from_term(answer_body, terms))
    if before:
        nearest = before[-1]
        if (is_substantive(nearest["text"]) and not _families(nearest["text"])
                and not _conflict(nearest["text"], answer_body)):
            return _skip_courtesy(nearest["text"]), answer_body
    return None


# Speaker labels of non-police officials whose substantive reply sets a
# boundary for the other_breaks=False path: a councilor who questions several
# bureaus in a row must not have a police reply paired with a question an
# earlier bureau already answered. 主席/議長 turns and labels such as 時間 or
# 說明 carry none of these titles, so they never set a boundary.
_OTHER_REPLY_TITLES = (
    "執行長", "秘書長", "市長", "局長", "處長", "主委",
    "主任", "科長", "所長", "隊長", "區長",
)


def _is_other_reply(members):
    """An `other` block is a real reply by another official when a member
    turn's speaker label carries a bureau title (never 警察) and the block's
    joined text is substantive, so short hand-offs like 請警察局長說明 and
    chair remarks do not count."""
    if not any(
            "警察" not in member["speaker"]
            and any(title in member["speaker"]
                    for title in _OTHER_REPLY_TITLES)
            for member in members):
        return False
    return is_substantive("".join(member["text"] for member in members))


def is_police_handoff(members):
    """An `other` block only hands the question to the police — it does not
    answer it — when its joined text, whitespace removed, is not substantive
    (a chair remark or 這個部分請警察局長說明) or when it names 警察/警局/警方
    (監視器維護由警察局負責，請警察局長說明), however long."""
    squashed = "".join(
        "".join(member["text"] for member in members).split())
    return (not is_substantive(squashed)
            or any(word in squashed for word in ("警察", "警局", "警方")))


def is_other_answer(members):
    """A real answer by another bureau — `_is_other_reply` minus the blocks
    that merely hand the question to the police (is_police_handoff)."""
    return _is_other_reply(members) and not is_police_handoff(members)


POLICE_QUESTION_WORDS = ("警察", "警局", "警方", "員警", "分局", "派出所", "分駐所", "警力")


def names_police(text):
    return isinstance(text, str) and any(
        word in "".join(text.split()) for word in POLICE_QUESTION_WORDS)


def _police_topic_terms(text):
    """Police topic terms found in text (matched with whitespace removed):
    every QA_TOPIC_GROUPS term, every _TOPIC_FAMILIES term and the
    question-side terms of each _ASKED_ONLY_TOPICS entry."""
    squashed = "".join(text.split())
    return [
        term
        for source in (QA_TOPIC_GROUPS, _TOPIC_FAMILIES,
                       tuple(entry[0] for entry in _ASKED_ONLY_TOPICS))
        for group in source
        for term in group
        if term in squashed
    ]


# Policing subjects that belong to no topic group; a councilor turn naming
# one is still a question addressed to the police.
_POLICE_SUBJECT_WORDS = ("治安", "交通管制", "交通疏導", "取締", "執法")


def _police_addressed_terms(text):
    """The words marking `text` as addressed to the police (all matched with
    whitespace removed): POLICE_QUESTION_WORDS, every police topic term and
    _POLICE_SUBJECT_WORDS. An empty result means the question was not
    addressed to the police."""
    squashed = "".join(text.split())
    return ([word for word in POLICE_QUESTION_WORDS if word in squashed]
            + _police_topic_terms(text)
            + [word for word in _POLICE_SUBJECT_WORDS if word in squashed])


def _with_question_context(question_text, earlier, answer_text):
    """Prepend the councilor's nearest earlier usable turn to a short
    follow-up question so the stored title keeps its subject.

    The question is left unchanged unless it is at most 30 characters, not
    substantive and names no police topic term itself. `earlier` holds the
    same councilor's turn dicts before the question turn, in order; the
    nearest one that names a topic term or is substantive — thanks-only
    turns such as 好，謝謝局長。 aside — supplies the passage, excerpted
    from its topic term and cut so passage + "…" + question fits
    EXCERPT_LIMIT with both parts verbatim. When the joined text would put
    question and reply on different topics (which the adapters withdraw as
    mismatched), or no earlier turn is usable, the question is returned as
    it is."""
    question = clean_cjk_spaces(" ".join(question_text.split()))
    if (not question or len(question) > 30 or is_substantive(question)
            or _police_topic_terms(question)):
        return question_text
    text = None
    for turn in reversed(earlier):
        candidate = clean_cjk_spaces(
            " ".join(_skip_courtesy(turn["text"]).split()))
        terms = _police_topic_terms(candidate)
        if not terms and not is_substantive(candidate):
            continue
        if (not terms
                and any(word in candidate for word in ("謝謝", "感謝", "辛苦"))
                and not any(mark in candidate
                            for mark in ("？", "?", "嗎", "呢"))):
            continue
        text = candidate
        break
    if text is None:
        return question_text
    terms = _police_topic_terms(text)
    passage = _from_term(text, terms) if terms else text
    passage = passage[:EXCERPT_LIMIT - len(question) - 1].rstrip("…")
    joined = passage + "…" + question
    if (topic_conflict(joined, answer_text)
            or topic_conflict(joined, excerpt_clean(answer_text))):
        return question_text
    return joined


def merge_qa_turns(turns, *, other_breaks=True, dropped=None, unpaired=None,
                   context=False):
    """Merge a flat turn list into one exchange per councilor run.

    turns: iterable of dicts {key:(role,name), speaker:str, text:str, index:int}
    where role is "councilor" | "police" | "other" and key must be equal iff two
    turns belong to the same speaker run (same councilor / same answerer).
    A run starts at a councilor block and continues through that councilor's
    turns and police replies; a different councilor always ends it, and "other"
    blocks end it unless other_breaks=False (e.g. Tainan chairs interject).
    Yields {councilor, first_index, question_text, answerer, answer_index,
    answer_text}; runs without a substantive police answer yield nothing.
    A question always comes from a turn before the reply: replies with a
    question-like turn before them are tried first, longest first within
    each group. The paired question is the last question-like turn before
    the reply — thanks-only closings such as 好，謝謝局長。 do not count —
    else the nearest earlier substantive councilor block; when no earlier
    block is substantive and a later block is substantive or question-like,
    the reply is skipped and the next one is tried; otherwise the first
    councilor block is used, but only when it precedes the reply — if even
    that block comes after the reply the reply is skipped as well. When
    the paired question and a reply name disjoint topic families (a
    科技執法 question with a 詐欺 reply), the nearest earlier councilor
    turn sharing a family with the reply is excerpted from the shared
    term instead, else a substantive topic-free turn is used, else the
    next reply is tried. Runs where no reply pairs on-topic yield
    nothing; their first_index is appended to `dropped` when it is a list.

    With other_breaks=False, other officials' replies stay inside the run, so
    the latest real reply by another titled official (see _OTHER_REPLY_TITLES)
    that precedes a police reply and is itself followed by a turn of the same
    councilor sets a boundary: only that councilor's turns after the boundary
    and before the police reply may supply the question — the last turn
    passing _is_question_turn, else the last substantive turn, else the reply
    is skipped and the next reply is tried — and _repair_pairing likewise sees
    only turns after the boundary. With no such boundary (e.g. a mayor hands
    the same question on to the police) pairing is unchanged.

    A police reply is "after another answer" when an is_other_answer block
    comes before it in the run with no councilor turn between them — several
    police blocks in a row after that block all count — or when any of its
    member turn dicts carries "after_other": True (set by callers that drop
    the other bureau's answer before merging, e.g. Taoyuan; coalescing same
    police key turns can put the flag on a member after the first). For
    such a reply
    the question chosen by the rules above is kept only when it is addressed
    to the police (_police_addressed_terms non-empty); otherwise the same
    councilor's nearest earlier addressed turn in the run is used, and when
    there is none the reply is skipped and the next ranked reply is tried —
    the question is never an unaddressed one, and a skipped question is not
    added to `unpaired`. When the accepted turn's excerpt_clean text shows
    none of the matched words, the question starts at the sentence holding
    the earliest matched word via _from_term. _repair_pairing then sees only
    addressed turns for that reply.

    With context=True a paired question that is a short follow-up (at most 30
    characters, not substantive, naming no topic term) gains the councilor's
    nearest earlier usable turn as a "…"-joined prefix via
    _with_question_context, so the stored question still says what it is
    about. Only questions taken verbatim from one turn qualify; repaired
    pairings and joined-block questions are left as they are.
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
        other_replies = []
        other_answers = []
        while index < len(blocks):
            next_key, next_members = blocks[index]
            if next_key == key or next_key[0] == "police":
                (question_turns if next_key == key else answer_turns).append(
                    next_members)
            elif next_key[0] == "other" and not other_breaks:
                if _is_other_reply(next_members):
                    other_replies.append(next_members[-1]["index"])
                if is_other_answer(next_members):
                    other_answers.append(next_members[-1]["index"])
            else:
                break
            index += 1
        answers = [turn for turn in answer_turns
                   if is_substantive(_answer_body(joined(turn)))]
        if not answers:
            continue
        candidates = [member for turn in question_turns for member in turn
                      if _is_question_turn(member["text"])]
        ranked = sorted(
            answers,
            key=lambda turn: (
                any(member["index"] < turn[0]["index"]
                    for member in candidates),
                len(" ".join(_answer_body(joined(turn)).split()))),
            reverse=True)
        exchange = None
        rejected_question = None
        for answer_turn in ranked:
            answer_body = _answer_body(joined(answer_turn))
            police_index = answer_turn[0]["index"]
            boundary = None
            for reply_index in other_replies:
                if reply_index < police_index and any(
                        reply_index < member["index"] < police_index
                        for turn in question_turns for member in turn):
                    boundary = reply_index
            after_other = any(
                member.get("after_other") for member in answer_turn) or any(
                other_index < police_index and not any(
                    other_index < member["index"] < police_index
                    for turn in question_turns for member in turn)
                for other_index in other_answers)
            question_index = None
            if boundary is None:
                preceding = [member for member in candidates
                             if member["index"] < police_index]
                before = [member for turn in question_turns for member in turn
                          if member["index"] < police_index]
                if preceding:
                    question_text = _skip_courtesy(preceding[-1]["text"])
                    question_index = preceding[-1]["index"]
                else:
                    earlier = next(
                        (turn for turn in reversed(question_turns)
                         if turn[0]["index"] < police_index
                         and is_substantive(joined(turn))),
                        None)
                    if earlier is not None:
                        question_text = joined(earlier)
                    elif any(
                            turn[0]["index"] > police_index
                            and (is_substantive(joined(turn))
                                 or any(_is_question_turn(member["text"])
                                        for member in turn))
                            for turn in question_turns):
                        continue
                    elif question_turns[0][0]["index"] < police_index:
                        question_text = joined(question_turns[0])
                    else:
                        continue
            else:
                before = [member for turn in question_turns for member in turn
                          if boundary < member["index"] < police_index]
                question_member = next(
                    (member for member in reversed(before)
                     if _is_question_turn(member["text"])),
                    next((member for member in reversed(before)
                          if is_substantive(member["text"])), None))
                if question_member is None:
                    continue
                question_text = _skip_courtesy(question_member["text"])
                question_index = question_member["index"]
            if after_other:
                if not _police_addressed_terms(question_text):
                    fallback = next(
                        (member for member in reversed(before)
                         if _police_addressed_terms(member["text"])),
                        None)
                    if fallback is None:
                        continue
                    question_text = _skip_courtesy(fallback["text"])
                    question_index = fallback["index"]
                matched = _police_addressed_terms(question_text)
                if not any(
                        mark in excerpt_clean(question_text)
                        for mark in matched):
                    question_text = _from_term(question_text, matched)
            answer_text = answer_body
            repair_before = (
                [member for member in before
                 if _police_addressed_terms(member["text"])]
                if after_other else before)
            if _conflict(question_text, answer_body):
                repaired = _repair_pairing(repair_before, answer_body)
                if repaired is None:
                    if rejected_question is None:
                        rejected_question = question_text
                    continue
                question_text, answer_text = repaired
            elif context and question_index is not None:
                question_text = _with_question_context(
                    question_text,
                    [member for member in before
                     if member["index"] < question_index],
                    answer_text)
            exchange = {
                "councilor": key[1],
                "first_index": question_turns[0][0]["index"],
                "question_text": question_text,
                "answerer": answer_turn[0]["speaker"],
                "answer_index": answer_turn[0]["index"],
                "answer_text": answer_text,
            }
            break
        if exchange is not None:
            exchanges.append(exchange)
        else:
            if isinstance(dropped, list):
                dropped.append(question_turns[0][0]["index"])
            if isinstance(unpaired, list) and names_police(rejected_question):
                unpaired.append({"councilor": key[1],
                                 "first_index": question_turns[0][0]["index"],
                                 "question_text": rejected_question})
    return exchanges


# The first item of each tuple is the stable topic label used in record
# external ids; renaming a label would store the same exchange under a new
# id and duplicate records already in D1.
QA_TOPIC_GROUPS = (
    ("詐騙", "詐欺", "打詐"),
    ("毒品",),
    ("毒駕",),
    ("酒駕", "酒測", "酒後駕車"),
    ("監視器", "錄影監視"),
    ("警力", "員額", "缺額"),
    ("宿舍",),
    ("廳舍", "重建", "整建"),
    ("科技執法", "測速"),
    ("檢舉",),
    ("違停", "違規停車", "拖吊"),
    ("交通事故", "車禍"),
    ("行人",),
    ("竊盜", "失竊"),
    ("槍枝", "槍砲", "槍擊"),
    ("家暴", "家庭暴力"),
    ("性侵", "跟騷", "跟蹤騷擾"),
    ("幫派", "黑道", "鬥毆"),
    ("裝備", "警車", "密錄器", "無人機"),
    ("派出所", "分駐所"),
    ("少年", "校園"),
    ("巡邏", "義警", "民防"),
    ("噪音", "改裝車", "飆車"),
    ("超勤", "加班"),
)

# Id labels of the promise records promise_qa_turns emits, like the
# QA_TOPIC_GROUPS labels but deliberately not topic groups: they never
# cover a topic and no question wording is "about" them.
PROMISE_TOPICS = ("承諾", "承諾2")

_SENTENCE_ENDS = "。！？；!?;"


def excerpt_around(text, terms, limit=EXCERPT_LIMIT):
    """excerpt() anchored on the sentence containing the earliest term.

    The result never exceeds limit and always contains the matched term:
    when the term would fall past the limit it is shown with a leading "…".
    """
    collapsed = " ".join(text.split())
    pos = -1
    matched = ""
    for term in terms:
        at = collapsed.find(term)
        if 0 <= at < pos or pos < 0 and at >= 0:
            pos, matched = at, term
        elif at == pos and len(term) > len(matched):
            matched = term
    if pos < 0:
        return excerpt(text, limit)
    start = max(
        collapsed.rfind(mark, 0, pos) for mark in _SENTENCE_ENDS) + 1
    if pos + len(matched) - start > limit - 1:
        start = max(0, pos - 20)
        return "…" + excerpt(collapsed[start:], limit - 1)
    return excerpt(collapsed[start:], limit)


def topic_qa_turns(turns, *, limit=4):
    """Extra exchanges for the other police topics inside one councilor run.

    Same run rule as merge_qa_turns(other_breaks=True). Each run's own
    merge_qa_turns item is the main exchange; every topic group whose terms
    already appear in its stored excerpts is covered. Each remaining group
    named by a councilor block yields one extra exchange paired with the
    next police block — but only when that answer also names the topic or
    the question block names no other group, so unrelated answers are not
    attached to a topic. At most `limit` extras per run.
    """
    blocks = []
    for turn in turns:
        if blocks and blocks[-1][0] == turn["key"]:
            blocks[-1][1].append(turn)
        else:
            blocks.append((turn["key"], [turn]))

    def joined(members):
        return "".join(member["text"] for member in members)

    results = []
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
        run_turns = [turn for _, block in run for turn in block]
        merged = merge_qa_turns(run_turns)
        if not merged:
            continue
        main = merged[0]
        main_texts = (excerpt(main["question_text"]),
                      excerpt(main["answer_text"]))
        covered = {
            number for number, group in enumerate(QA_TOPIC_GROUPS)
            if any(term in text for term in group for text in main_texts)
        }
        extras = 0
        question_block = None
        for block_key, block_members in run:
            if extras >= limit:
                break
            if block_key[0] == "councilor":
                question_block = block_members
                continue
            answer_text = _answer_body(joined(block_members))
            if not is_substantive(answer_text) or question_block is None:
                continue
            question_text = joined(question_block)
            mentioned = sum(
                any(term in question_text for term in group)
                for group in QA_TOPIC_GROUPS)
            for number, group in enumerate(QA_TOPIC_GROUPS):
                if extras >= limit:
                    break
                if number in covered or not any(
                        term in question_text for term in group):
                    continue
                if not (any(term in answer_text for term in group)
                        or mentioned == 1):
                    continue
                results.append({
                    "councilor": key[1],
                    "first_index": run[0][1][0]["index"],
                    "topic": group[0],
                    "question_text": excerpt_around(question_text, group),
                    "answerer": block_members[0]["speaker"],
                    "answer_index": block_members[0]["index"],
                    "answer_text": excerpt_around(answer_text, group),
                })
                covered.add(number)
                extras += 1
    return results


# One compiled regex recognising the wordings a promise to report back can
# take: (a) 會後 (not after 議 or 大) plus optional 再/另/會/將/來/馬上/
# 儘快/盡快/儘速, then 提供/補充/說明/回報/回復/回覆/答復/答覆/向議員/
# 跟議員/給議員; (b) a marker, optional 再/去/來/進一步, an inquiry verb
# (了解/瞭解/確認/查證/查明/研究/研議/評估/討論/會勘/彙整), at most 15
# characters that are not sentence enders, then a report verb; (c) a
# marker, optional 再/來/持續/進一步/積極/審慎, then 研議; (d) a marker,
# optional 以, 書面, optional 資料, then 提供/回復/回覆/答復/答覆; (e) the
# fixed words 送市府研究, 研究辦理, 再向議員報告, 另行提供. The marker is
# 再 (not after 一 or 不), 會 (not after 不議員協大社機工公) or 將.
_PROMISE_MARKER = r"(?:(?<![一不])再|(?<![不議員協大社機工公])會|將)"
_PROMISE_RE = re.compile(
    r"(?<![議大])會後(?:再|另|會|將|來|馬上|儘快|盡快|儘速)*"
    r"(?:提供|補充|說明|回報|回復|回覆|答復|答覆|向議員|跟議員|給議員)"
    r"|" + _PROMISE_MARKER
    + r"(?:再|去|來|進一步)*(?:了解|瞭解|確認|查證|查明|研究|研議|評估|討論|會勘|彙整)"
    r"[^。！？；!?;]{0,15}?(?:回報|回復|回覆|答復|答覆)"
    r"|" + _PROMISE_MARKER + r"(?:再|來|持續|進一步|積極|審慎)*研議"
    r"|" + _PROMISE_MARKER + r"(?:以)?書面(?:資料)?(?:提供|回復|回覆|答復|答覆)"
    r"|送市府研究|研究辦理|再向議員報告|另行提供")
_PROMISE_ENDERS = "，,、。！？；!?;"
# Words that turn a would-be promise into a report of something already
# done (已於會後提供), refused (無法會後提供) or denied (沒有提供): 未
# counts only when not followed by 來, so 未來會後提供 stays a promise.
_PROMISE_GIVEN = ("已", "業經", "曾", "剛", "不會", "無法", "沒有")
_PROMISE_UNMET = re.compile(r"未(?!來)")
# Words marking a councilor's own request, never a police promise: 本席,
# 請你, 請您 and 給我 not followed by 們 (會後提供給我們的議員 still is).
_PROMISE_COUNCILOR_WORDS = ("本席", "請你", "請您")
_PROMISE_COUNCILOR_ME_RE = re.compile(r"給我(?!們)")


def promise_match(text):
    """(start, end) of the first still-open promise in `text`, else None.

    The text is expected already cleaned with
    clean_cjk_spaces(" ".join(text.split())). A candidate is rejected —
    and the next one tried — when the clause holding it, from the last
    ，,、。！？；!?; before it up to its end, says the thing is already
    done, refused or denied (已, 業經, 曾, 剛, 不會, 無法, 沒有, 未 not
    followed by 來), or when the clause from that boundary to the next
    sentence end is a councilor's own words (本席, 請你, 請您, 給我 not
    followed by 們). A non-str or blank value returns None.
    """
    if not isinstance(text, str) or not text.strip():
        return None
    pos = 0
    while True:
        match = _PROMISE_RE.search(text, pos)
        if match is None:
            return None
        boundary = max(
            text.rfind(mark, 0, match.start())
            for mark in _PROMISE_ENDERS) + 1
        window = text[boundary:match.end()]
        end = len(text)
        for mark in _SENTENCE_ENDS:
            at = text.find(mark, match.end())
            if 0 <= at < end:
                end = at
        clause = text[boundary:end]
        if (not any(word in window for word in _PROMISE_GIVEN)
                and _PROMISE_UNMET.search(window) is None
                and not any(word in clause
                            for word in _PROMISE_COUNCILOR_WORDS)
                and _PROMISE_COUNCILOR_ME_RE.search(clause) is None):
            return match.start(), match.end()
        pos = match.start() + 1


def promise_qa_turns(turns, shown=()):
    """Up to two extra exchanges per councilor run quoting a promise sentence.

    `turns` are the same turn dicts merge_qa_turns takes; `shown` is an
    iterable of (answer_index, stored_excerpt) pairs already being stored.
    Runs split exactly like topic_qa_turns: a different councilor or an
    `other` block ends the run. Every police block of the run is checked
    in order for a promise_match in its cleaned _answer_body text — a
    short reply such as 這個會後提供 counts even though it is not
    substantive, also when it is the run's only reply. A block is skipped
    when `shown` already holds an excerpt at the same answer_index that
    itself satisfies promise_match, because that promise is already
    visible. The question is the run's last councilor turn before the
    block passing _is_question_turn, else the last substantive councilor
    turn before it, else the block is skipped; it goes through
    _skip_courtesy and _with_question_context (with the promise excerpt
    and the councilor turns earlier in the run), then is cut by
    excerpt_around on its police topic terms or excerpt_clean when it has
    none. The answer is one contiguous verbatim passage: the cleaned text
    sliced from just after the previous _SENTENCE_ENDS character before
    the match, cut by excerpt_around anchored on the matched text —
    national/answer_audit.py looks the quote up as one string, so two
    passages are never joined. A block is also skipped when
    topic_conflict(question, answer) is true. Items carry topic 承諾 then
    承諾2 and the same keys as topic_qa_turns items; question and answer
    are each at most EXCERPT_LIMIT characters. The input turns are never
    mutated.
    """
    blocks = []
    for turn in turns:
        if blocks and blocks[-1][0] == turn["key"]:
            blocks[-1][1].append(turn)
        else:
            blocks.append((turn["key"], [turn]))

    def joined(members):
        return "".join(member["text"] for member in members)

    shown_map = {}
    for answer_index, stored in shown:
        shown_map.setdefault(answer_index, []).append(stored)

    def promised(stored):
        return isinstance(stored, str) and promise_match(
            clean_cjk_spaces(" ".join(stored.split()))) is not None

    results = []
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
        emitted = 0
        for block_key, block_members in run:
            if emitted >= len(PROMISE_TOPICS):
                break
            if block_key[0] != "police":
                continue
            answer_index = block_members[0]["index"]
            body = clean_cjk_spaces(
                " ".join(_answer_body(joined(block_members)).split()))
            found = promise_match(body)
            if (found is None
                    or any(promised(stored)
                           for stored in shown_map.get(answer_index, ()))):
                continue
            before = [member for member_key, member_block in run
                      if member_key[0] == "councilor"
                      for member in member_block
                      if member["index"] < answer_index]
            question_turn = next(
                (member for member in reversed(before)
                 if _is_question_turn(member["text"])),
                next((member for member in reversed(before)
                      if is_substantive(member["text"])), None))
            if question_turn is None:
                continue
            if (any(member.get("after_other") for member in block_members)
                    and not _police_addressed_terms(question_turn["text"])):
                question_turn = next(
                    (member for member in reversed(before)
                     if _police_addressed_terms(member["text"])),
                    None)
                if question_turn is None:
                    continue
            start = max(
                body.rfind(mark, 0, found[0])
                for mark in _SENTENCE_ENDS) + 1
            answer = excerpt_around(
                body[start:], (body[found[0]:found[1]],))
            question = _with_question_context(
                _skip_courtesy(question_turn["text"]),
                [member for member in before
                 if member["index"] < question_turn["index"]],
                answer)
            terms = _police_topic_terms(question)
            question = (excerpt_around(question, terms)
                        if terms else excerpt_clean(question))
            if topic_conflict(question, answer):
                continue
            results.append({
                "councilor": key[1],
                "first_index": run[0][1][0]["index"],
                "topic": PROMISE_TOPICS[emitted],
                "question_text": question,
                "answerer": block_members[0]["speaker"],
                "answer_index": answer_index,
                "answer_text": answer,
            })
            emitted += 1
    return results
