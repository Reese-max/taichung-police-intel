"""Pin the shared header spec that the news-site loop copies."""
from pathlib import Path

DOC = Path(__file__).resolve().parents[1] / "docs" / "unify" / "shared-header.md"

REQUIRED_STRINGS = [
    "警察工作知識查詢",
    "給警察同仁的官方公開資料查詢",
    "查詢｜問一句｜議會備詢｜新聞｜地圖",
    "https://reese-max.github.io/taichung-police-intel/national/",
    "https://reese-max.github.io/taichung-police-intel/national/#national-question",
    "https://reese-max.github.io/taichung-police-intel/national/?kind=council_qa",
    "https://taiwan-intel-dashboard.pages.dev/",
    "警察工作知識查詢｜新聞",
    "#0f1923",
    "#e2e8f0",
    "#8899aa",
    "#3b82f6",
    "1.2rem",
    ".9rem",
    "44px",
    "aria-current",
]

FORBIDDEN_STRINGS = ["議政雷達", "台灣情報儀表板"]


def _read() -> str:
    return DOC.read_text(encoding="utf-8")


def test_shared_header_spec_exists():
    assert DOC.is_file()


def test_shared_header_spec_contains_required_strings():
    text = _read()
    for needle in REQUIRED_STRINGS:
        assert needle in text, f"shared-header.md missing: {needle}"


def test_shared_header_spec_uses_new_branding_only():
    text = _read()
    for needle in FORBIDDEN_STRINGS:
        assert needle not in text
