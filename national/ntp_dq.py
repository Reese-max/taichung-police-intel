"""Parse New Taipei 個人書面質詢及答復 PDF text into police question/reply excerpts.

Pure parser: no network, no PDF library. Keeps only cases whose 承辦局
label names the police bureau.
"""
import re

from national.tao_qa import excerpt

QUESTION_RE = re.compile(r"質詢事項[ 　\t]*[:：]")
ANSWER_RE = re.compile(r"答復內容[ 　\t]*[:：]")
AGENCY_RE = re.compile(r"承辦局[（(]處、會[）)][ 　\t]*[:：][ 　\t]*(\S+)")


def police_replies(text):
    if not isinstance(text, str):
        raise ValueError("text must be a str")
    results = []
    markers = list(QUESTION_RE.finditer(text))
    for index, match in enumerate(markers):
        end = markers[index + 1].start() if index + 1 < len(markers) else len(text)
        block = text[match.end() : end]
        answer_match = ANSWER_RE.search(block)
        if not answer_match:
            continue
        agency_match = AGENCY_RE.search(block)
        if not agency_match or "警察局" not in agency_match.group(1):
            continue
        if agency_match.start() > answer_match.start():
            answer = block[answer_match.end() : agency_match.start()]
        else:
            answer = block[answer_match.end() :]
        question = block[: answer_match.start()].strip()
        answer = answer.strip()
        if not question or not answer:
            continue
        results.append(
            {
                "question_excerpt": excerpt(question),
                "answer_excerpt": excerpt(answer),
                "agency": agency_match.group(1),
            }
        )
    return results
