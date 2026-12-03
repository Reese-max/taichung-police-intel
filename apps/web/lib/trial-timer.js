export const TRIAL_STORAGE_KEY = "govintel-trial-v1";

export const TRIAL_TASKS = [
  { id: "councilor-police-interpellations", label: "查某議員近一年的警政質詢" },
  { id: "local-police-station-cases", label: "找某縣市派出所相關議案" },
  { id: "weekly-legislature-police-bills", label: "彙整本週立法院警政提案" },
];

const MAX_ENTRIES = 500;
const MAX_NOTE_CHARACTERS = 200;
const MODES = new Set(["manual", "system"]);
const TASK_IDS = new Set(TRIAL_TASKS.map(task => task.id));
const TASK_LABELS = new Map(TRIAL_TASKS.map(task => [task.id, task.label]));
const MODE_LABELS = { manual: "人工逐站查", system: "用議政雷達" };

function fail(message) {
  throw new Error(message);
}

function cutNote(note) {
  return Array.from(note).slice(0, MAX_NOTE_CHARACTERS).join("");
}

function normalizeNewEntry(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) fail("試用計時資料格式不正確。");
  if (!TASK_IDS.has(input.task)) fail("試用計時工作不存在。");
  if (!MODES.has(input.mode)) fail("試用計時方式必須是人工或系統。");
  if (typeof input.seconds !== "number" || !Number.isFinite(input.seconds)) fail("試用計時秒數必須是數字。");
  const seconds = Math.round(input.seconds);
  if (seconds < 1 || seconds > 86400) fail("試用計時秒數必須在 1 到 86400 秒之間。");
  if (typeof input.note !== "string") fail("試用計時備註必須是文字。");
  return {
    task: input.task,
    mode: input.mode,
    seconds,
    note: cutNote(input.note),
  };
}

function normalizeStoredEntry(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  if (!TASK_IDS.has(input.task) || !MODES.has(input.mode)) return null;
  if (typeof input.seconds !== "number" || !Number.isFinite(input.seconds)) return null;
  const seconds = Math.round(input.seconds);
  if (seconds < 1 || seconds > 86400) return null;
  if (typeof input.note !== "string") return null;
  if (typeof input.at !== "string") return null;
  const at = new Date(input.at);
  if (Number.isNaN(at.getTime())) return null;
  return {
    task: input.task,
    mode: input.mode,
    seconds,
    note: cutNote(input.note),
    at: at.toISOString(),
  };
}

export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  return `${minutes}:${String(rest).padStart(2, "0")}`;
}

export function addTrial(entries, input, now = new Date()) {
  if (!Array.isArray(entries)) fail("試用計時清單格式不正確。");
  const entry = normalizeNewEntry(input);
  const complete = {
    task: entry.task,
    mode: entry.mode,
    seconds: entry.seconds,
    note: entry.note,
    at: now.toISOString(),
  };
  return [...entries, complete].slice(-MAX_ENTRIES);
}

export function parseTrials(raw) {
  if (raw === null || raw === undefined) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  return parsed.map(normalizeStoredEntry).filter(Boolean).slice(-MAX_ENTRIES);
}

function median(values) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2) return sorted[middle];
  return (sorted[middle - 1] + sorted[middle]) / 2;
}

export function summarizeTrials(entries) {
  if (!Array.isArray(entries)) return [];
  const valid = entries.map(normalizeStoredEntry).filter(Boolean);
  const rows = [];
  for (const task of TRIAL_TASKS) {
    const scoped = valid.filter(entry => entry.task === task.id);
    if (scoped.length === 0) continue;
    const manualValues = scoped.filter(entry => entry.mode === "manual").map(entry => entry.seconds);
    const systemValues = scoped.filter(entry => entry.mode === "system").map(entry => entry.seconds);
    const manualMedian = median(manualValues);
    const systemMedian = median(systemValues);
    rows.push({
      task: task.id,
      label: task.label,
      manual: { count: manualValues.length, median: manualMedian },
      system: { count: systemValues.length, median: systemMedian },
      savedPercent: manualMedian !== null && systemMedian !== null
        ? Math.round(((manualMedian - systemMedian) / manualMedian) * 100)
        : null,
    });
  }
  return rows;
}

function csvCell(value) {
  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  if (/[",\r\n]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function trialsToCsv(entries) {
  const valid = Array.isArray(entries) ? entries.map(normalizeStoredEntry).filter(Boolean) : [];
  const rows = [["時間", "工作", "方式", "秒數", "備註"]];
  for (const entry of valid) {
    rows.push([
      entry.at,
      TASK_LABELS.get(entry.task),
      MODE_LABELS[entry.mode],
      entry.seconds,
      entry.note,
    ]);
  }
  return `\uFEFF${rows.map(row => row.map(csvCell).join(",")).join("\r\n")}`;
}
