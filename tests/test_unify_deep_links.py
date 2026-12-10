"""Pin the cross-site deep-link contract in the shared header spec."""
from pathlib import Path

DOC = Path(__file__).resolve().parents[1] / "docs" / "unify" / "shared-header.md"

HEADING = "## 跨站深連結"
NEXT_HEADING = "## 分工"

REQUIRED_STRINGS = [
    "https://reese-max.github.io/taichung-police-intel/national/?q=",
    "https://reese-max.github.io/taichung-police-intel/national/?ask=",
    "https://taiwan-intel-dashboard.pages.dev/#scope=domestic&q=",
    "encodeURIComponent",
    "1000",
    "200",
    "官方資料",
    "同時查官方資料",
]


def _lines():
    return DOC.read_text(encoding="utf-8").splitlines()


def _section_lines():
    lines = _lines()
    assert lines.count(HEADING) == 1
    start = lines.index(HEADING)
    end = len(lines)
    for i in range(start + 1, len(lines)):
        if lines[i].startswith("## "):
            end = i
            break
    return lines[start:end]


def test_deep_link_section_appears_exactly_once():
    assert _lines().count(HEADING) == 1


def test_deep_link_section_contains_required_strings():
    section = "\n".join(_section_lines())
    for needle in REQUIRED_STRINGS:
        assert needle in section, f"deep-link section missing: {needle}"


def test_deep_link_section_warns_ask_not_q_for_ai():
    lines = _section_lines()
    assert any("問 AI" in line and "?ask=" in line for line in lines)


def test_deep_link_section_precedes_division_of_labor():
    lines = _lines()
    assert lines.index(HEADING) < lines.index(NEXT_HEADING)
