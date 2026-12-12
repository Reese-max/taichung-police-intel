export const RESULT_TABS = ["official", "news"];

export function resultTabKeyTarget(key, current) {
  if (typeof key !== "string") return null;
  if (key === "Home") return RESULT_TABS[0];
  if (key === "End") return RESULT_TABS[RESULT_TABS.length - 1];
  if (key !== "ArrowRight" && key !== "ArrowLeft") return null;
  const index = RESULT_TABS.indexOf(current);
  if (index < 0) return null;
  const delta = key === "ArrowRight" ? 1 : -1;
  return RESULT_TABS[(index + delta + RESULT_TABS.length) % RESULT_TABS.length];
}
