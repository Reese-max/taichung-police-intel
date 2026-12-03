"""Hsinchu council proposal list metadata; bounded GETs only, never details or PDFs."""
from datetime import date
import re

from .html import Document
from .http import SnapshotAdapter

BASE = "https://www.hsinchu-cc.gov.tw/tc/proposal.aspx"
HEADERS = {
    5: "屆次 會議 案號 日期 案由 提案人 連署人 下載".split(),
    6: "屆次 會議 案號 日期 案由 下載".split(),
    7: "屆次 會議 案號 日期 案由 動議人 附議人 下載".split(),
}
KINDS = {5: "bill", 6: "bill_gov", 7: "bill_other"}


def collapsed(value):
    return " ".join(value.split())


def class_nodes(doc, tag, token):
    return [node for node in doc.find(tag) if token in node.attrs.get("class", "").split()]


class HszAdapter(SnapshotAdapter):
    REQUEST_PATHS = {"/tc/proposal.aspx"}
    MAX_PAGES = 1000
    PAGE_SIZE = 10

    @staticmethod
    def list_url(kind, page):
        return (BASE + f"?pn={page}&mid=42&cc=&c=&m=&pp=&pc=&r={kind}&kk=&key=&cchk=")

    @staticmethod
    def official_url(kind, term):
        return BASE + f"?mid=42&cc={term}&r={kind}"

    @staticmethod
    def _roc_date(value):
        match = re.fullmatch(r"([0-9]{3})-([0-9]{2})-([0-9]{2})", value)
        if not match:
            return None
        try:
            return date(int(match[1]) + 1911, int(match[2]), int(match[3])).isoformat()
        except ValueError:
            return None

    @staticmethod
    def _has_next(doc):
        boxes = class_nodes(doc, "ul", "pagination__box")
        return any(link.attrs.get("title") == "下一頁" for box in boxes for link in box.find("a"))

    def _records(self, doc, kind):
        label_nodes = [node for node in doc.find("li")
                       if "proposal-information_list" in node.attrs.get("class", "").split()]
        labels = [collapsed(node.text()) for node in label_nodes]
        if labels != HEADERS[kind]:
            raise ValueError("HSZ_HEADER_CHANGED r=" + str(kind))
        rows = class_nodes(doc, "ul", "proposal-information-content__box01")
        has_next = self._has_next(doc)
        if has_next and len(rows) < self.PAGE_SIZE:
            raise ValueError(f"HSZ_SHORT_PAGE r={kind} rows={len(rows)}")
        records = []
        for row in rows:
            cells = [node for node in row.find("li") if "proposal-detail" in node.attrs.get("class", "").split()]
            if len(cells) != len(labels):
                raise ValueError(f"HSZ_ROW_CELL_COUNT r={kind} got={len(cells)} expected={len(labels)}")
            values = [collapsed(node.text()) for node in cells]
            term = re.fullmatch(r"第([0-9]+)屆", values[0])
            if not term:
                raise ValueError("HSZ_TERM_FORMAT " + values[0])
            case_number = values[2]
            if not re.search(r"[0-9]+號$", case_number):
                raise ValueError("HSZ_CASE_NUMBER_FORMAT " + case_number)
            if kind == 6:
                authority = "新竹市政府"
            else:
                authority = values[5]
            records.append(dict(
                kind=KINDS[kind],
                external_id="hsz:{}:{}:{}".format(kind, term[1], re.sub(r"\s+", "", case_number)),
                title=values[4][:300],
                case_number=f"{values[0]}{values[1]} {case_number}",
                event_date=self._roc_date(values[3]),
                authority=authority[:200],
                official_url=self.official_url(kind, term[1])))
        return records, has_next

    def _snapshot(self, source):
        pages, seen = [], set()
        for kind in (5, 6, 7):
            page = 1
            while True:
                if page > self.MAX_PAGES:
                    raise ValueError("HSZ_PAGE_CAP r=" + str(kind))
                doc = Document(self.read(self.list_url(kind, page)))
                rows, has_next = self._records(doc, kind)
                unique = []
                for record in rows:
                    if record["external_id"] in seen:
                        self.warnings.append("HSZ duplicate external_id " + record["external_id"])
                    else:
                        seen.add(record["external_id"])
                        unique.append(record)
                if unique:
                    pages.append((f"{kind}-{page}", unique))
                if not has_next:
                    break
                page += 1
        return pages
