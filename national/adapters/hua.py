"""Hualien latest-proposals metadata; one bounded GET and no detail or file downloads."""
import hashlib
import re
from urllib.parse import urljoin, urlsplit

from .html import Document
from .http import SnapshotAdapter

PANES = tuple("tabs-3-tab-" + str(n) for n in (1, 2, 3, 4))
REQUIRED = tuple("會別 決議日期 類別案號 議案分類 案由".split())


def collapsed(value):
    return " ".join(value.split())


class HuaAdapter(SnapshotAdapter):
    @staticmethod
    def _table(table, page_url):
        values = {}
        for row in table.find("tr"):
            cells = row.find("td")
            if len(cells) != 2:
                continue
            label = "".join(cells[0].text().split())
            values[label] = collapsed(cells[1].text())
        missing = [label for label in REQUIRED if label not in values]
        if missing:
            raise ValueError("missing HUA required label: " + ",".join(missing))
        identity = [collapsed(values[label]) for label in ("會別", "議案分類", "類別案號")]
        external_id = "hua:" + hashlib.sha256("|".join(identity).encode("utf-8")).hexdigest()
        category = values["議案分類"]
        kind = "bill_gov" if category == "縣府提案" else "bill" if category.startswith("議員提案") else "bill_other"
        title = values["案由"].split("小組審查意見")[0].strip()[:300]
        event_date = values["決議日期"] if re.fullmatch(r"\d{4}-\d{2}-\d{2}", values["決議日期"]) else None
        authority = values.get("提案單位") or values.get("提案人") or None
        official_url = page_url
        for link in table.find("a"):
            if collapsed(link.text()) != "下載文件":
                continue
            href = urljoin(page_url, link.attrs.get("href", ""))
            parsed = urlsplit(href)
            if parsed.scheme == "https" and parsed.hostname == "www.hlcc.gov.tw":
                official_url = href
                break
        record = dict(kind=kind, external_id=external_id, title=title,
                      case_number=values["會別"] + " " + values["類別案號"],
                      event_date=event_date, official_url=official_url)
        if authority is not None:
            record["authority"] = authority[:200]
        return record

    def _snapshot(self, source):
        page_url = source["endpoints"][0]
        doc = Document(self.read(page_url))
        pages = []
        for pane_id in PANES:
            panes = doc.find("div", id=pane_id)
            if len(panes) > 1:
                raise ValueError("duplicate HUA tab pane: " + pane_id)
            if not panes:
                continue
            records = [self._table(table, page_url) for table in panes[0].find("table")]
            if records:
                pages.append((pane_id, records))
        if not pages:
            raise ValueError("missing HUA proposals")
        return pages
