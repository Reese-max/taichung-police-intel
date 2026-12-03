import { buildSearchUrl } from "./national-search.js";
import { safeHttpsUrl } from "./public-query.js";

export function buildBriefUrl(gateway) {
  const url = new URL(buildSearchUrl(gateway));
  url.pathname = url.pathname.replace(/\/search$/, "/brief");
  url.search = "";
  return url.href;
}

const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const date = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
// The contract's week is the Taipei Monday that starts the week.
const monday = value => date(value) && new Date(`${value}T00:00:00Z`).getUTCDay() === 1;
const timestamp = value => typeof value === "string"
  && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
  && date(value.slice(0, 10)) && Number.isFinite(Date.parse(value));
const invalid = () => { throw new Error("INVALID_RESPONSE"); };

export function validateBriefResponse(json) {
  if (!object(json) || !("brief" in json)) invalid();
  if (json.brief === null) return { brief: null };
  const brief = json.brief;
  if (!object(brief) || !monday(brief.week) || !timestamp(brief.created_at)
    || typeof brief.ai !== "boolean" || ![null, "MiniMax-M2.7"].includes(brief.model)
    || typeof brief.notice !== "string" || !Array.isArray(brief.items)) invalid();
  const items = brief.items.map(item => {
    if (!object(item) || typeof item.heading !== "string" || typeof item.summary !== "string"
      || !Array.isArray(item.records)) invalid();
    const records = item.records.map(record => {
      if (!object(record) || !Number.isSafeInteger(record.id) || record.id < 1
        || typeof record.title !== "string" || typeof record.jurisdiction !== "string"
        || typeof record.kind !== "string" || !(record.event_date === null || typeof record.event_date === "string")
        || typeof record.official_url !== "string") invalid();
      return { ...record, official_url: safeHttpsUrl(record.official_url) };
    });
    return { ...item, records };
  });
  return { brief: { ...brief, items } };
}
