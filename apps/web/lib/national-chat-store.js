export const CHAT_STORAGE_KEY = "national-chat-conversations-v1";
export const MAX_CONVERSATIONS = 30;

export function conversationListItems(conversations, activeId) {
  if (!Array.isArray(conversations)) return [];
  return conversations
    .filter(entry => entry && typeof entry === "object" && typeof entry.id === "string")
    .map(entry => ({
      id: entry.id,
      title: typeof entry.title === "string" && entry.title.trim() ? entry.title.trim() : "未命名對話",
      updatedAt: entry.updatedAt,
      active: entry.id === activeId,
    }));
}

function normalizeFilterText(value) {
  return String(value).trim().replace(/\s+/g, " ").toLowerCase().replace(/台/g, "臺");
}

export function filterConversations(conversations, query) {
  if (!Array.isArray(conversations)) return [];
  const entries = conversations.filter(entry => entry !== null && typeof entry === "object");
  const needle = typeof query === "string" ? normalizeFilterText(query) : "";
  if (needle === "") return entries;
  return entries.filter(entry => {
    if (typeof entry.title === "string" && normalizeFilterText(entry.title).includes(needle)) return true;
    if (!Array.isArray(entry.turns)) return false;
    return entry.turns.some(turn => turn !== null && typeof turn === "object" && typeof turn.question === "string" && normalizeFilterText(turn.question).includes(needle));
  });
}

export function conversationLimitNote(conversations, max = MAX_CONVERSATIONS) {
  if (!Number.isSafeInteger(max) || max <= 0) max = MAX_CONVERSATIONS;
  if (!Array.isArray(conversations)) return "";
  const count = conversations.filter(entry => entry !== null && typeof entry === "object" && typeof entry.id === "string").length;
  if (count === 0) return "";
  if (count < max) return `這個瀏覽器已存 ${count} 段對話，最多保留 ${max} 段，超過時會自動刪除最舊的對話。`;
  return `已存滿 ${max} 段對話，再開始新的對話時會自動刪除最舊的一段。`;
}

export function conversationDateLabel(updatedAt) {
  if (typeof updatedAt !== "number" || !Number.isFinite(updatedAt)) return "";
  const d = new Date(updatedAt + 8 * 60 * 60 * 1000);
  if (!Number.isFinite(d.getTime())) return "";
  const month = d.getUTCMonth() + 1;
  const day = d.getUTCDate();
  const hours = String(d.getUTCHours()).padStart(2, "0");
  const minutes = String(d.getUTCMinutes()).padStart(2, "0");
  return `${month}/${day} ${hours}:${minutes}`;
}

export function getChatStorage(win) {
  if (!win) return null;
  try {
    const storage = win.localStorage;
    return storage || null;
  } catch {
    return null;
  }
}

export function isChatStorageEvent(event) {
  if (!event || typeof event !== "object") return false;
  return event.key === CHAT_STORAGE_KEY || event.key === null;
}

export function conversationTitle(turns) {
  if (!Array.isArray(turns)) return "";
  for (const turn of turns) {
    if (!turn || typeof turn.question !== "string") continue;
    const title = turn.question.trim();
    if (title !== "") return title.slice(0, 30);
  }
  return "";
}

export const CHAT_DOCUMENT_TITLE = "問一句｜警察工作知識查詢";

export function chatDocumentTitle(turns) {
  const title = conversationTitle(turns).replace(/\s+/g, " ").trim();
  if (title === "") return CHAT_DOCUMENT_TITLE;
  return `${title}｜${CHAT_DOCUMENT_TITLE}`;
}

export function loadConversations(storage) {
  if (!storage) return [];
  let raw;
  try { raw = storage.getItem(CHAT_STORAGE_KEY); } catch { return []; }
  if (raw === null) return [];
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const conversations = [];
  for (const entry of parsed) {
    if (!entry || typeof entry !== "object") continue;
    if (typeof entry.id !== "string" || typeof entry.title !== "string") continue;
    if (!Number.isFinite(entry.updatedAt) || !Array.isArray(entry.turns)) continue;
    const turns = entry.turns.filter(turn =>
      turn && typeof turn === "object" &&
      typeof turn.question === "string" && turn.question !== "" &&
      (turn.status === "done" || turn.status === "error"));
    if (turns.length === 0) continue;
    conversations.push({ ...entry, turns });
  }
  conversations.sort((a, b) => b.updatedAt - a.updatedAt);
  return conversations.slice(0, MAX_CONVERSATIONS);
}

export function clearConversations(storage) {
  if (!storage) return false;
  try { storage.removeItem(CHAT_STORAGE_KEY); return true; } catch { return false; }
}

export function removeConversation(conversations, id) {
  if (!Array.isArray(conversations)) return [];
  return conversations.filter(entry => entry !== null && typeof entry === "object" && entry.id !== id);
}

export function conversationFocusAfterDelete(conversations, deletedId) {
  if (!Array.isArray(conversations)) return null;
  const items = conversations.filter(entry => entry && typeof entry === "object" && typeof entry.id === "string");
  const index = items.findIndex(entry => entry.id === deletedId);
  if (index === -1) return null;
  const target = items[index + 1] ?? items[index - 1];
  return target ? target.id : null;
}

export function upsertConversation(conversations, conversation) {
  const list = Array.isArray(conversations) ? [...conversations] : [];
  const source = conversation && typeof conversation === "object" ? conversation : {};
  const turns = Array.isArray(source.turns)
    ? source.turns.filter(turn => turn && (turn.status === "done" || turn.status === "error"))
    : [];
  if (turns.length === 0) return list;
  const kept = list.filter(entry => !entry || entry.id !== source.id);
  const next = [{ ...source, turns }, ...kept];
  next.sort((a, b) => b.updatedAt - a.updatedAt);
  return next.slice(0, MAX_CONVERSATIONS);
}

export function saveConversations(storage, conversations) {
  if (!storage) return false;
  try {
    if (!Array.isArray(conversations)) {
      try {
        storage.setItem(CHAT_STORAGE_KEY, JSON.stringify(conversations));
        return true;
      } catch {
        return false;
      }
    }
    for (let length = Math.max(conversations.length, 1); length >= 1; length--) {
      try {
        storage.setItem(CHAT_STORAGE_KEY, JSON.stringify(conversations.slice(0, length)));
        return true;
      } catch {
        // drop the oldest conversation and retry
      }
    }
    return false;
  } catch {
    return false;
  }
}
