type ScoringRule =
  | { kind: "winner"; winner: 0 | 1; prize: number }
  | { kind: "qualify"; qualified: [boolean, boolean]; prize: number };

export function gameScores(rule: ScoringRule) {
  const earns =
    rule.kind === "winner"
      ? [rule.winner === 0, rule.winner === 1]
      : rule.qualified;
  const points = earns.map((eligible) => (eligible ? rule.prize : 0));
  return { points, total: points[0] + points[1] };
}

export function respond(
  current: { first: number | null; latest: number | null },
  choice: number,
  length: number,
) {
  if (!Number.isInteger(choice) || choice < 0 || choice >= length)
    return current;
  return { first: current.first ?? choice, latest: choice };
}

export function budgetResult(
  total: number,
  items: ReadonlyArray<{ cost: number; preference: number }>,
  selected: number | null,
) {
  const item =
    selected !== null && Number.isInteger(selected)
      ? items[selected]
      : undefined;
  if (!item || item.cost > total || item.cost < 0)
    return { spent: 0, saved: total, alternative: null };
  const options = items
    .map((entry, index) => ({ ...entry, index }))
    .filter((entry) => entry.index !== selected && entry.cost <= total)
    .sort((a, b) => b.preference - a.preference);
  return {
    spent: item.cost,
    saved: total - item.cost,
    alternative: options[0]?.index ?? null,
  };
}

export function worldPath(pathname: string) {
  return (
    pathname === "/subjects/world" ||
    !!worldLessonHistoryRoute(pathname) ||
    /^\/world(?:\/?|\/(?:discoveries|(?:domains|concepts|lessons)\/[A-Za-z0-9-]+)\/?)$/.test(
      pathname,
    )
  );
}

export function worldLessonHistoryPath(id: string, version: string) {
  return (
    "/world/lessons/" +
    encodeURIComponent(id) +
    "/versions/" +
    encodeURIComponent(version)
  );
}

export function worldLessonHistoryRoute(pathname: string) {
  const match =
    /^\/world\/lessons\/([a-z0-9-]+)\/versions\/(\d+\.\d+\.\d+)\/?$/.exec(
      pathname,
    );
  return match ? { id: match[1], version: match[2] } : null;
}
