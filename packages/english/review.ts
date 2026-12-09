// Port of Word Quest d0b42a8 assets/app.js schedule v2. Dates are calendar days
// in an explicit household timezone, independent of the server's OS timezone.
export const REVIEW_DELAYS = [0, 1, 3, 7, 14, 30, 60, 120, 240, 365] as const;
export type WordSchedule = {
  step: number;
  dueAt: number;
  learnedAt: number;
  lastReviewedAt: number;
  lastGrade: "again" | "good";
  scheduleVersion: 2;
  scheduleToken: number;
  lapses: number;
  correct: number;
  status: "relearning" | "reviewing" | "mature";
};
function parts(at: number, timeZone: string) {
  const p = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  return Object.fromEntries(
    p.filter((x) => x.type !== "literal").map((x) => [x.type, Number(x.value)]),
  );
}
export function localDay(at: number, timeZone: string) {
  const p = parts(at, timeZone);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}
export function calendarDays(at: number, days: number, timeZone: string) {
  const p = parts(at, timeZone),
    target = Date.UTC(
      p.year,
      p.month - 1,
      p.day + days,
      p.hour,
      p.minute,
      p.second,
      at % 1000,
    );
  // Resolve the desired wall time using zone offsets, including DST. In a
  // skipped hour choose the later valid time, matching Date.setDate semantics.
  let guess = target;
  const seen: number[] = [];
  for (let i = 0; i < 6; i++) {
    const q = parts(guess, timeZone),
      wall = Date.UTC(
        q.year,
        q.month - 1,
        q.day,
        q.hour,
        q.minute,
        q.second,
        guess % 1000,
      ),
      next = guess + target - wall;
    if (next === guess) return guess;
    if (seen.includes(next)) return Math.max(next, guess);
    seen.push(guess);
    guess = next;
  }
  throw Error("CALENDAR_DATE_UNRESOLVED");
}
export function nextSchedule(
  existing: WordSchedule | undefined,
  independent: boolean,
  now: number,
  timeZone: string,
): WordSchedule {
  const step = independent && existing ? Math.min(9, existing.step + 1) : 0;
  return {
    step,
    dueAt:
      step === 0
        ? now + 600000
        : calendarDays(now, REVIEW_DELAYS[step], timeZone),
    learnedAt: existing?.learnedAt ?? now,
    lastReviewedAt: now,
    lastGrade: independent ? "good" : "again",
    scheduleVersion: 2,
    scheduleToken: (existing?.scheduleToken ?? 0) + 1,
    lapses: (existing?.lapses ?? 0) + (independent ? 0 : 1),
    correct: (existing?.correct ?? 0) + (independent ? 1 : 0),
    status: !independent ? "relearning" : step >= 6 ? "mature" : "reviewing",
  };
}
export function dailyReview(
  progress: Record<string, WordSchedule>,
  now: number,
) {
  const priority = (id: string) => {
    const p = progress[id];
    return [
      p.status === "relearning" || p.step <= 1 ? 0 : 1,
      p.lapses > 0 ? 0 : 1,
      p.dueAt,
    ];
  };
  const ids = Object.keys(progress)
    .filter((id) => progress[id].dueAt <= now)
    .sort((a, b) => {
      const x = priority(a),
        y = priority(b);
      for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
      return a.localeCompare(b);
    });
  const planned = ids.slice(0, 25),
    limit =
      ids.length > 30 ? 0 : ids.length > 20 ? 5 : ids.length > 10 ? 8 : 10;
  return {
    ids: planned,
    backlog: ids.length - planned.length,
    newLimit: Math.max(
      0,
      Math.min(limit, Math.floor((20 - planned.length * 0.55) / 1.4)),
    ),
    estimatedMinutes: Math.ceil(planned.length * 0.55),
  };
}
