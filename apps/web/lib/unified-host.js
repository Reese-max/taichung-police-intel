export const UNIFIED_HOSTNAME = "police-knowledge.pages.dev";
export const UNIFIED_NEWS_PATH = "/news";
export const OLD_NEWS_DASHBOARD_URL = "https://taiwan-intel-dashboard.pages.dev/";

export function isUnifiedHost(hostname) {
  if (typeof hostname !== "string") return false;
  const host = hostname.toLowerCase();
  return host === UNIFIED_HOSTNAME || host.endsWith("." + UNIFIED_HOSTNAME);
}

export function resolveNewsHref(href, hostname) {
  if (href === OLD_NEWS_DASHBOARD_URL && isUnifiedHost(hostname)) {
    return UNIFIED_NEWS_PATH;
  }
  return href;
}
