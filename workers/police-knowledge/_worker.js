// Cloudflare Pages advanced-mode worker for the police-knowledge proxy; read-only routing, no secrets; deployment needs owner approval.
export const SITE_ORIGIN = "https://reese-max.github.io";
export const SITE_BASE = "/taichung-police-intel";
export const NEWS_ORIGIN = "https://taiwan-intel-dashboard.pages.dev";

export function routeRequest(url) {
  const { pathname, search } = url;
  if (pathname === "/" || pathname === SITE_BASE) {
    return { redirect: SITE_BASE + "/" + search };
  }
  if (pathname.startsWith(SITE_BASE + "/")) {
    return { upstream: SITE_ORIGIN + pathname + search };
  }
  if (pathname === "/news" || pathname === "/news/") {
    return { upstream: NEWS_ORIGIN + "/" + search };
  }
  return { upstream: NEWS_ORIGIN + pathname + search };
}

export default {
  async fetch(request) {
    const route = routeRequest(new URL(request.url));
    if (route.redirect) {
      return new Response(null, { status: 302, headers: { Location: route.redirect } });
    }
    return fetch(new Request(route.upstream, request), { redirect: "manual" });
  },
};
