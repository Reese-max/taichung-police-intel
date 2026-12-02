export function optionalFeedUrl(gateway, buildFeedUrl) {
  const base = (gateway || "").trim();
  if (!base || typeof buildFeedUrl !== "function") return "";
  try {
    const url = buildFeedUrl(base);
    return typeof url === "string" && url.includes("/national/feed.xml") ? url : "";
  } catch {
    return "";
  }
}
