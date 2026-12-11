export function chatScrollTarget(previousTurns, turns) {
  if (!Array.isArray(previousTurns) || !Array.isArray(turns) || turns.length === 0) return null;
  const last = turns[turns.length - 1];
  if (last === null || typeof last !== "object") return null;
  if (last.status === "loading" && !previousTurns.some(turn => turn !== null && typeof turn === "object" && turn.id === last.id)) {
    return last.id;
  }
  if ((last.status === "done" || last.status === "error")
    && previousTurns.some(turn => turn !== null && typeof turn === "object" && turn.id === last.id && turn.status === "loading")) {
    return last.id;
  }
  return null;
}

export function chatScrollBehavior(prefersReducedMotion) {
  return prefersReducedMotion === true ? "auto" : "smooth";
}
