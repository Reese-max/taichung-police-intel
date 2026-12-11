import { buildNewsDashboardUrl } from "./national-search.js";
import { selectPoliceNews } from "./police-news-feed.js";

export function chatRelatedNews(data, feed, options = {}) {
  try {
    const keyword = typeof data?.filters?.q === "string" ? data.filters.q.trim() : "";
    if (!keyword) return { dashboardUrl: "", items: [] };
    options = options ?? {};
    return {
      dashboardUrl: buildNewsDashboardUrl(keyword, options.hostname),
      items: feed ? selectPoliceNews(feed, keyword, options.now instanceof Date ? options.now : new Date()) : [],
    };
  } catch {
    return { dashboardUrl: "", items: [] };
  }
}
