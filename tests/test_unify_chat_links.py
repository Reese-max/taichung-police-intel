"""Pin the chat-page deep links in the shared header spec."""
from pathlib import Path

DOC = Path(__file__).resolve().parents[1] / "docs" / "unify" / "shared-header.md"

HEADING = "## 跨站深連結"
CHAT_URL = "https://reese-max.github.io/taichung-police-intel/national/ask/"


def _read() -> str:
    return DOC.read_text(encoding="utf-8")


def _lines():
    return _read().splitlines()


def _section_lines():
    lines = _lines()
    start = lines.index(HEADING)
    end = len(lines)
    for i in range(start + 1, len(lines)):
        if lines[i].startswith("## "):
            end = i
            break
    return lines[start:end]


def test_ask_nav_row_points_at_chat_page():
    rows = [line for line in _lines() if line.startswith("| 問一句 |")]
    assert len(rows) == 1
    assert CHAT_URL in rows[0]


def test_old_question_anchor_removed():
    assert "#national-question" not in _read()


def test_deep_links_include_chat_page():
    section = _section_lines()
    assert any(CHAT_URL + "?q=" in line for line in section)
    assert any(
        "/taichung-police-intel/national/ask/?q=" in line
        and "police-knowledge.pages.dev" in line
        for line in section
    )
    assert any("問 AI" in line and "/national/ask/?q=" in line for line in section)
