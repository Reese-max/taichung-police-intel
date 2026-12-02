import { KIND_LABELS } from "./national-search.js";

export const NATIONAL_WATCH_STORAGE_KEY = "govintel.national.watches.v1";

const FILTER_KEYS = ["q", "jurisdiction", "kind", "from", "to", "topic"];
const WATCH_LIMIT = 20;
const STORAGE_ERROR = "全國追蹤資料格式不正確，無法讀取。";

export function emptyNationalWatches() {
  return { schema_version: 1, watches: [] };
}

function invalid(message = STORAGE_ERROR) {
  throw new Error(message);
}

function canonicalFilters(filters) {
  return JSON.stringify(Object.fromEntries(FILTER_KEYS.filter(key => filters[key]).map(key => [key, filters[key]])));
}

function normalizeFilters(filters) {
  if (!filters || typeof filters !== "object" || Array.isArray(filters)) invalid("全國追蹤條件格式不正確。");
  const values = {};
  for (const [key, raw] of Object.entries(filters)) {
    if (key === "sort") continue;
    if (!FILTER_KEYS.includes(key)) invalid(`全國追蹤條件格式不正確：不支援「${key}」。`);
    if (typeof raw !== "string") invalid(`全國追蹤條件格式不正確：「${key}」必須是字串。`);
    values[key] = raw.trim();
  }
  const normalized = {};
  for (const key of FILTER_KEYS) if (values[key]) normalized[key] = values[key];
  if (normalized.topic && normalized.topic !== "police") invalid("全國追蹤條件格式不正確：topic 只支援 police。");
  if (!normalized.q && !normalized.jurisdiction && !normalized.kind && !normalized.topic) invalid("請至少提供關鍵字、縣市／機關、類型或主題其中一項。");
  return normalized;
}

function validTime(value) {
  return typeof value === "string" && Number.isFinite(Date.parse(value));
}

function validateWatch(watch) {
  if (!watch || typeof watch !== "object" || Array.isArray(watch)) invalid();
  if (Object.keys(watch).sort().join(",") !== "created_at,filters,id,last_seen_id") invalid();
  if (typeof watch.id !== "string" || !watch.id.trim()) invalid();
  if (!watch.filters || typeof watch.filters !== "object" || Array.isArray(watch.filters)) invalid();
  for (const [key, value] of Object.entries(watch.filters)) {
    if (!FILTER_KEYS.includes(key) || typeof value !== "string" || !value.trim() || value !== value.trim()) invalid();
    if (key === "topic" && value !== "police") invalid();
  }
  if (!watch.filters.q && !watch.filters.jurisdiction && !watch.filters.kind && !watch.filters.topic) invalid();
  if (!validTime(watch.created_at)) invalid();
  if (!Number.isSafeInteger(watch.last_seen_id) || watch.last_seen_id < 0) invalid();
}

function validateState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state)) invalid();
  if (Object.keys(state).sort().join(",") !== "schema_version,watches") invalid();
  if (state.schema_version !== 1 || !Array.isArray(state.watches)) invalid();
  if (state.watches.length > WATCH_LIMIT) invalid("全國追蹤最多保存 20 筆，儲存的資料超過上限。");
  const ids = new Set();
  for (const watch of state.watches) {
    validateWatch(watch);
    if (ids.has(watch.id)) invalid();
    ids.add(watch.id);
  }
  return state;
}

function maxRecordId(records) {
  if (!Array.isArray(records)) invalid("資料編號格式不正確，無法更新追蹤。");
  let max = 0;
  for (const record of records) {
    if (!record || typeof record !== "object" || !Number.isSafeInteger(record.id) || record.id < 1) invalid("資料編號格式不正確，無法更新追蹤。");
    max = Math.max(max, record.id);
  }
  return max;
}

function isoString(value) {
  if (!(value instanceof Date) || Number.isNaN(value.getTime())) invalid("時間格式不正確，無法更新追蹤。");
  return value.toISOString();
}

function nextWatchId(state) {
  const used = new Set(state.watches.map(watch => watch.id));
  let index = 1;
  while (used.has(`watch-${index}`)) index += 1;
  return `watch-${index}`;
}

export function loadNationalWatches(storage) {
  if (!storage || typeof storage.getItem !== "function") invalid("瀏覽器儲存空間不可用，無法讀取全國追蹤。");
  const raw = storage.getItem(NATIONAL_WATCH_STORAGE_KEY);
  if (raw === null || raw === undefined) return emptyNationalWatches();
  let parsed;
  try { parsed = JSON.parse(raw); } catch { invalid(); }
  return validateState(parsed);
}

export function saveNationalWatches(state, storage) {
  validateState(state);
  if (!storage || typeof storage.setItem !== "function") invalid("瀏覽器儲存空間不可用，無法保存全國追蹤。");
  storage.setItem(NATIONAL_WATCH_STORAGE_KEY, JSON.stringify(state));
  return state;
}

export function addNationalWatch(state, filters, now = new Date(), shownRecords = []) {
  validateState(state);
  const normalized = normalizeFilters(filters);
  const canonical = canonicalFilters(normalized);
  if (state.watches.some(watch => canonicalFilters(watch.filters) === canonical)) return state;
  if (state.watches.length >= WATCH_LIMIT) invalid("全國追蹤最多保存 20 筆，請先移除其中一筆。");
  const watch = {
    id: nextWatchId(state),
    filters: normalized,
    created_at: isoString(now),
    last_seen_id: maxRecordId(shownRecords),
  };
  return { ...state, watches: [...state.watches, watch] };
}

export function removeNationalWatch(state, id) {
  validateState(state);
  if (!state.watches.some(watch => watch.id === id)) return state;
  return { ...state, watches: state.watches.filter(watch => watch.id !== id) };
}

export function unseenRecords(watch, records) {
  if (!watch || !Number.isSafeInteger(watch.last_seen_id) || watch.last_seen_id < 0) invalid("追蹤資料編號格式不正確，無法比對新資料。");
  if (!Array.isArray(records)) invalid("資料格式不正確，無法比對新資料。");
  return records.filter(record => record && Number.isSafeInteger(record.id) && record.id > watch.last_seen_id);
}

export function markNationalWatchSeen(state, id, records, now) {
  validateState(state);
  void now;
  const index = state.watches.findIndex(watch => watch.id === id);
  if (index === -1) return state;
  const lastSeenId = Math.max(state.watches[index].last_seen_id, maxRecordId(records));
  if (lastSeenId === state.watches[index].last_seen_id) return state;
  const watches = state.watches.map((watch, position) => position === index ? { ...watch, last_seen_id: lastSeenId } : watch);
  return { ...state, watches };
}

export function nationalWatchLabel(watch) {
  const filters = watch?.filters || {};
  const parts = [];
  if (filters.q) parts.push(`關鍵字「${filters.q}」`);
  if (filters.jurisdiction) parts.push(`縣市／機關：${filters.jurisdiction}`);
  if (filters.kind) parts.push(`類型：${KIND_LABELS[filters.kind] || filters.kind}`);
  if (filters.topic === "police") parts.push("主題：警政相關");
  if (filters.from || filters.to) parts.push(`日期：${filters.from || "不限"}～${filters.to || "不限"}`);
  return parts.join(" · ") || "全部全國資料";
}
