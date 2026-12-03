"""Yilan council proposal list metadata; Big5 WebForms postbacks, never detail pages."""
import re

from .html import Document
from .http import SnapshotAdapter

HEADERS = "會期 議案來源 議案程序 案號 案由".split()
PAGE_RE = re.compile(
    r"Page:\s*<font[^>]*>\s*([0-9]+)\s*</font>\s*目前一共有\s*<font[^>]*>\s*([0-9]+)\s*</font>\s*頁",
    re.IGNORECASE | re.DOTALL)
COUNT_RE = re.compile(
    r'''<span[^>]*id=(["'])lbRecordCount\1[^>]*>\s*([0-9]+)\s*</span>''',
    re.IGNORECASE | re.DOTALL)
ID_RE = re.compile(r"(?:\?|&)Fmotion_instanceOS=([^&]+)")
SEARCH_BUTTON = " -搜尋-".encode("cp950")
SEARCH_FIELDS = {
    "ddlExp_id": "",
    "ddlmeettypeb": "",
    "ddlFmotion_category": "",
    "ddlFmotion_property": "",
    "txtorderb": "",
    "txtotimes": "",
    "txtFmotion_No": "",
    "Fmotion_people": "",
    "page": "1",
    "btSearch": SEARCH_BUTTON,
}


def collapsed(value):
    return " ".join(value.split())


class IlaAdapter(SnapshotAdapter):
    REQUEST_PATHS = {"/CSource/C06/C0601Q02.aspx"}
    PAGE_SIZE = 10
    MAX_PAGES = 1500

    def read(self, url, form=None):
        response = self.response(url, max_bytes=self.MAX_BYTES,
                                 method="POST" if form is not None else "GET", form_body=form)
        try:
            try:
                return response.content.decode("cp950", errors="strict")
            except UnicodeDecodeError:
                self.warnings.append(
                    "ILA page had undecodable bytes; cp950 decode used U+FFFD replacements")
                return response.content.decode("cp950", errors="replace")
        finally:
            response.close()

    @staticmethod
    def _state(doc):
        try:
            form_node = doc.one("form", id="Form1")
            form = doc.form("Form1")
        except ValueError as error:
            raise ValueError("ILA_POSTBACK_CHAIN_BROKEN") from error
        if not form.get("__VIEWSTATE") or not form.get("__EVENTVALIDATION"):
            raise ValueError("ILA_POSTBACK_CHAIN_BROKEN")
        state = {}
        for node in form_node.find("input"):
            attrs = node.attrs
            if attrs.get("type", "text").lower() == "hidden" and attrs.get("name"):
                state[attrs["name"]] = attrs.get("value", "")
        return state

    def _post(self, url, state, target, updates=None):
        form = dict(state)
        form.setdefault("__EVENTTARGET", "")
        form.setdefault("__EVENTARGUMENT", "")
        form.setdefault("__LASTFOCUS", "")
        form["__EVENTTARGET"] = target
        form["__EVENTARGUMENT"] = ""
        form.update(updates or {})
        text = self.read(url, form)
        doc = Document(text)
        self._state(doc)
        return doc, text

    @staticmethod
    def _row_cells(row):
        return row.find("td")

    def _page(self, doc, text, expected_page):
        labels = PAGE_RE.search(text)
        count_match = COUNT_RE.search(text)
        if not labels or not count_match:
            raise ValueError("ILA_PAGE_LABEL_MISSING")
        page, total_pages = int(labels[1]), int(labels[2])
        record_count = int(count_match[2])
        if page != expected_page:
            raise ValueError(f"ILA_PAGE_MISMATCH expected={expected_page} got={page}")
        expected_pages = (record_count + self.PAGE_SIZE - 1) // self.PAGE_SIZE
        if total_pages != expected_pages or total_pages > self.MAX_PAGES or total_pages < 1:
            raise ValueError(
                f"ILA_COUNT_MISMATCH pages={total_pages} expected={expected_pages} records={record_count}")
        tables = doc.find("table", id="dg")
        if len(tables) != 1:
            raise ValueError("ILA_RESULTS_TABLE_MISSING")
        rows = tables[0].find("tr")
        header_cells = rows[0].find("td") + rows[0].find("th") if rows else []
        if len(header_cells) != 5 or [collapsed(cell.text()) for cell in header_cells] != HEADERS:
            raise ValueError("ILA_HEADER_CHANGED")
        records = []
        for row in rows[1:]:
            cells = self._row_cells(row)
            if len(cells) != 5:
                raise ValueError(f"ILA_ROW_CELL_COUNT got={len(cells)}")
            ids = []
            for link in cells[3].find("a"):
                match = ID_RE.search(link.attrs.get("href", ""))
                if match and match[1].strip():
                    ids.append(match[1].strip())
            if len(ids) != 1:
                raise ValueError("ILA_ROW_ID_MISSING")
            values = [collapsed(cell.text()) for cell in cells]
            source_kind = values[1]
            kind = "bill_gov" if source_kind == "政府提案" else "bill" if source_kind == "議員提案" else "bill_other"
            records.append(dict(
                kind=kind,
                external_id="ila:" + ids[0],
                title=values[4][:300],
                case_number=f"{values[0]} {values[2]} {values[3]}",
                event_date=None,
                official_url=None))
        return records, total_pages, record_count

    def _snapshot(self, source):
        entry = source["endpoints"][0]
        text = self.read(entry)
        doc = Document(text)
        state = self._state(doc)
        doc, text = self._post(entry, state, "", SEARCH_FIELDS)
        pages, seen = [], set()
        rows_seen = 0
        expected = None
        page = 1
        while True:
            records, total_pages, record_count = self._page(doc, text, page)
            current = (total_pages, record_count)
            if expected is None:
                expected = current
            elif current != expected:
                raise ValueError(
                    f"ILA_COUNT_MISMATCH changed pages={total_pages} records={record_count}")
            if page < total_pages and len(records) != self.PAGE_SIZE:
                raise ValueError(f"ILA_PAGE_ROW_COUNT page={page} rows={len(records)}")
            rows_seen += len(records)
            unique = []
            for record in records:
                record["official_url"] = entry
                if record["external_id"] in seen:
                    self.warnings.append("ILA duplicate external_id " + record["external_id"])
                else:
                    seen.add(record["external_id"])
                    unique.append(record)
            pages.append((f"p{page}", unique))
            if page == total_pages:
                break
            doc, text = self._post(entry, self._state(doc), "btnNext")
            page += 1
        if rows_seen != expected[1]:
            raise ValueError(f"ILA_ROW_TOTAL_MISMATCH rows={rows_seen} expected={expected[1]}")
        return pages
