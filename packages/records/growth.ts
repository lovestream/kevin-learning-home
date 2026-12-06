import { z } from "zod";
import { AppError, sha256, canonical } from "../contracts/index.ts";
import { recognitionCandidate } from "../explore/domain.ts";
import { localDay } from "../english/review.ts";
import {
  dailyLimit,
  decorations,
  initialGrowth,
  pets,
  placedDecorations,
  rewardValues,
  scenes,
  sceneUnlocked,
  treats,
  type GrowthCandidate,
  type GrowthEntry,
  type GrowthLedgerPage,
  type GrowthSource,
  type GrowthState,
  type GrowthView,
} from "../growth/catalog.ts";
import type { EnglishCard, AttemptEvidence } from "../english/contract.ts";
import type { WorldObservation } from "../world/record.ts";
import type { Principal } from "./contracts.ts";
import type { PrivateRecords } from "./service.ts";

const petId = z.enum(Object.keys(pets) as (keyof typeof pets)[]);
const treatId = z.enum(Object.keys(treats) as (keyof typeof treats)[]);
const decorationId = z.enum(
  Object.keys(decorations) as (keyof typeof decorations)[],
);
const sceneId = z.enum(Object.keys(scenes) as (keyof typeof scenes)[]);
const base = {
  requestId: z.uuid(),
  expectedRevision: z.number().int().nonnegative(),
};
const command = z.discriminatedUnion("kind", [
  z.strictObject({ ...base, kind: z.literal("enable") }),
  z.strictObject({ ...base, kind: z.literal("adopt"), petId }),
  z.strictObject({ ...base, kind: z.literal("select"), petId }),
  z.strictObject({ ...base, kind: z.literal("buy"), treatId }),
  z.strictObject({ ...base, kind: z.literal("feed"), treatId, petId }),
  z.strictObject({ ...base, kind: z.literal("buy-and-feed"), treatId, petId }),
  z.strictObject({
    ...base,
    kind: z.literal("decorate"),
    decorationId,
    placed: z.boolean().optional(),
  }),
  z.strictObject({ ...base, kind: z.literal("scene"), sceneId }),
  z.strictObject({
    ...base,
    kind: z.literal("review"),
    source: z.enum(["world", "explore"]),
    id: z.uuid(),
  }),
  z.strictObject({
    ...base,
    kind: z.literal("reverse"),
    id: z.string().regex(/^[a-f0-9-]{36}$/),
    reason: z.string().trim().min(1).max(160),
  }),
]);
type Entry = GrowthEntry & {
  state: GrowthState;
  day: string;
  evidence?: string;
};
const requireCondition = (condition: unknown, code: string, status = 409) => {
  if (!condition) throw new AppError(code, status);
};

export class PrivateGrowth {
  constructor(privateRecords: PrivateRecords, now = Date.now) {
    this.records = privateRecords;
    this.now = now;
  }
  private readonly records: PrivateRecords;
  private readonly now: () => number;

  private state(learner: string): GrowthState {
    const row = this.records.store.db
      .prepare(
        "SELECT fact FROM private_events WHERE learner_id=? AND module_id='growth' ORDER BY rowid DESC LIMIT 1",
      )
      .get(learner);
    return row
      ? (JSON.parse(String(row.fact)) as Entry).state
      : initialGrowth();
  }

  private record(
    learner: string,
    state: GrowthState,
    entry: Omit<GrowthEntry, "at">,
    evidence?: string,
  ) {
    state.balance += entry.delta;
    requireCondition(state.balance >= 0, "GROWTH_BALANCE");
    state.revision++;
    const now = this.now();
    this.records.fact(
      "growth:" + entry.id,
      learner,
      "growth",
      "home",
      state.revision,
      {
        ...entry,
        evidence,
        state,
        day: localDay(now, "Asia/Shanghai"),
        at: new Date(now).toISOString(),
      },
      new Date(now).toISOString(),
    );
  }

  private today(learner: string) {
    return Number(
      this.records.store.db
        .prepare(
          "SELECT coalesce(sum(json_extract(fact,'$.delta')),0) AS total FROM private_events WHERE learner_id=? AND module_id='growth' AND json_extract(fact,'$.day')=? AND json_extract(fact,'$.kind')='award'",
        )
        .get(learner, localDay(this.now(), "Asia/Shanghai"))?.total ?? 0,
    );
  }

  private sourceKey(source: GrowthSource, unit: string) {
    return sha256(canonical(["growth-v1", source, unit]));
  }

  private consumed(learner: string, key: string) {
    return !!this.records.store.db
      .prepare(
        "SELECT 1 AS found FROM private_events WHERE learner_id=? AND module_id='growth-evidence' AND entity_id=?",
      )
      .get(learner, key);
  }

  /** Called from a subject command's existing receipt transaction. The source, key
      and decision must have been resolved by the subject's own grading engine. */
  learn(
    learner: string,
    source: "math" | "english",
    unit: string,
    qualifies: boolean,
    requestId: string,
    label: string,
  ) {
    const state = this.state(learner);
    if (!state.enabled) return 0;
    const key = this.sourceKey(source, unit);
    if (this.consumed(learner, key)) return 0;
    const points =
      qualifies && this.today(learner) + rewardValues[source] <= dailyLimit
        ? rewardValues[source]
        : 0;
    this.consume(learner, key, source, requestId, points, unit);
    if (points)
      this.record(
        learner,
        state,
        { id: requestId, kind: "award", source, label, delta: points },
        key,
      );
    return points;
  }

  english(
    learner: string,
    evidence: AttemptEvidence | undefined,
    card: EnglishCard | undefined,
    requestId: string,
  ) {
    if (
      evidence?.mode !== "full" ||
      !evidence.firstAttempt ||
      !card ||
      card.bankId === "custom" ||
      evidence.sprintPhase
    )
      return 0;
    return this.learn(
      learner,
      "english",
      card.id,
      evidence.firstAttemptCorrect &&
        !evidence.usedHint &&
        !evidence.usedAudio &&
        !evidence.answerShown,
      requestId,
      "独立拼写 · " + card.word,
    );
  }

  private consume(
    learner: string,
    key: string,
    source: GrowthSource,
    requestId: string,
    points: number,
    unit: string,
  ) {
    this.records.fact(
      "growth-evidence:" + requestId,
      learner,
      "growth-evidence",
      key,
      0,
      { policy: "growth-v1", source, unit, awarded: points },
      new Date(this.now()).toISOString(),
    );
  }

  private candidates(principal: Principal, learner: string): GrowthCandidate[] {
    const enabledAt = this.records.store.db
      .prepare(
        "SELECT at FROM private_events WHERE learner_id=? AND module_id='growth' AND json_extract(fact,'$.kind')='enable' ORDER BY rowid LIMIT 1",
      )
      .get(learner)?.at;
    if (typeof enabledAt !== "string") return [];
    const result: GrowthCandidate[] = [];
    for (const project of this.records.list(principal, learner)) {
      if (
        project.createdAt < enabledAt ||
        project.subjectRefs.length ||
        !recognitionCandidate(project)
      )
        continue;
      if (
        !this.consumed(learner, this.sourceKey("explore", project.projectId))
      ) {
        result.push({
          source: "explore",
          id: project.projectId,
          title: project.question,
          description: project.events
            .filter(({ detail }) =>
              [
                "hypothesis_submitted",
                "evidence_added",
                "reflection_written",
              ].includes(detail.kind),
            )
            .flatMap(({ detail }) => ("text" in detail ? [detail.text] : []))
            .slice(0, 12),
        });
      }
    }
    const history = this.records.store.db
      .prepare(
        "SELECT fact FROM private_events WHERE learner_id=? AND module_id='world' AND at>=? ORDER BY rowid DESC",
      )
      .all(learner, enabledAt);
    const attempts = new Map<string, WorldObservation[]>();
    for (const { fact } of history) {
      const observation = JSON.parse(String(fact)) as WorldObservation;
      if (this.consumed(learner, this.sourceKey("world", observation.lessonId)))
        continue;
      const rows = attempts.get(observation.attemptId) ?? [];
      rows.unshift(observation);
      attempts.set(observation.attemptId, rows);
    }
    for (const [id, rows] of attempts) {
      const actions = rows.flatMap((row) => row.actions);
      if (
        !actions.some(
          (a) => a.kind === "activity-choice" || a.kind === "perspective",
        ) ||
        !actions.some((a) => a.kind === "transfer-choice") ||
        !actions.some((a) => a.kind === "reflection")
      )
        continue;
      result.push({
        source: "world",
        id,
        title: rows[0].lessonTitle,
        description: rows.flatMap((row) => row.descriptions).slice(-16),
      });
    }
    return result;
  }

  view(principal: Principal, learner: string): GrowthView {
    const live = this.records.access.authorize(principal, learner);
    const state = this.state(learner);
    const entries = this.records.store.db
      .prepare(
        "SELECT fact FROM private_events WHERE learner_id=? AND module_id='growth' ORDER BY rowid DESC LIMIT 30",
      )
      .all(learner)
      .map(({ fact }) => publicEntry(String(fact)));
    return {
      state,
      entries,
      earnedToday: this.today(learner),
      candidates:
        live.role === "parent" && state.enabled
          ? this.candidates(live, learner)
          : [],
    };
  }

  ledger(
    principal: Principal,
    learner: string,
    before?: number,
  ): GrowthLedgerPage {
    this.records.access.authorize(principal, learner);
    requireCondition(
      before === undefined || (Number.isSafeInteger(before) && before > 0),
      "GROWTH_CURSOR",
      422,
    );
    const pageSize = 20;
    // Sequence cursors keep older pages stable when another device makes a new entry.
    const rows = this.records.store.db
      .prepare(
        `
      SELECT e.rowid AS position, e.fact, EXISTS (
        SELECT 1 FROM private_events AS correction
        WHERE correction.learner_id=e.learner_id AND correction.module_id='growth'
          AND json_extract(correction.fact,'$.reversalOf')=json_extract(e.fact,'$.id')
      ) AS reversed
      FROM private_events AS e
      WHERE e.learner_id=? AND e.module_id='growth'
        AND e.rowid < ? AND json_extract(e.fact,'$.delta')<>0
      ORDER BY e.rowid DESC LIMIT ?
    `,
      )
      .all(learner, before ?? Number.MAX_SAFE_INTEGER, pageSize + 1);
    const page = rows.slice(0, pageSize);
    return {
      entries: page.map((row) => ({
        ...publicEntry(String(row.fact)),
        reversed: row.reversed === 1,
      })),
      nextCursor: rows.length > pageSize ? Number(page.at(-1)!.position) : null,
    };
  }

  dispatch(principal: Principal, learner: string, input: unknown) {
    const c = command.parse(input);
    const parentAction =
      c.kind === "enable" || c.kind === "review" || c.kind === "reverse";
    this.records.access.authorize(
      principal,
      learner,
      parentAction ? "parent" : "child",
    );
    return this.records.receipt(
      learner,
      c.requestId,
      { module: "growth", ...c },
      () => {
        const s = this.state(learner);
        if (s.revision !== c.expectedRevision)
          throw new AppError("STALE_REVISION", 409, s.revision);
        if (c.kind !== "enable")
          requireCondition(s.enabled, "GROWTH_DISABLED", 403);
        const entry: Omit<GrowthEntry, "at"> = {
          id: c.requestId,
          kind: c.kind,
          label: "",
          delta: 0,
        };
        let evidence: string | undefined;
        switch (c.kind) {
          case "enable":
            requireCondition(!s.enabled, "GROWTH_ENABLED");
            s.enabled = true;
            if (s.active === "dongdong") s.pantry.icecream = 1;
            entry.label = "开启蛋仔家园 · " + pets[s.active].name + "加入";
            break;
          case "adopt":
            requireCondition(!s.friends[c.petId], "GROWTH_ALREADY_OWNED");
            s.friends[c.petId] = { xp: 0, meals: 0 };
            s.active = c.petId;
            entry.delta = -pets[c.petId].price;
            entry.label = "领养" + pets[c.petId].name;
            break;
          case "select":
            requireCondition(s.friends[c.petId], "GROWTH_NOT_OWNED");
            s.active = c.petId;
            entry.label = pets[c.petId].name + "来陪伴";
            break;
          case "buy":
            s.pantry[c.treatId] = (s.pantry[c.treatId] ?? 0) + 1;
            entry.delta = -treats[c.treatId].price;
            entry.label = "兑换" + treats[c.treatId].name;
            break;
          case "feed":
          case "buy-and-feed": {
            const friend = s.friends[c.petId];
            const count = s.pantry[c.treatId] ?? 0;
            requireCondition(friend, "GROWTH_NOT_OWNED");
            if (c.kind === "feed") {
              requireCondition(count > 0, "GROWTH_TREAT_REQUIRED");
              s.pantry[c.treatId] = count - 1;
            } else {
              entry.delta = -treats[c.treatId].price;
            }
            friend!.meals++;
            friend!.xp +=
              treats[c.treatId].growth +
              (pets[c.petId].favorite === c.treatId ? 1 : 0);
            entry.label =
              (c.kind === "buy-and-feed" ? "兑换并喂食 · " : "") +
              pets[c.petId].name +
              "吃了" +
              treats[c.treatId].name;
            break;
          }
          case "decorate": {
            const id = c.decorationId;
            const placed = new Set(placedDecorations(s));
            if (c.placed === false) {
              requireCondition(placed.delete(id), "GROWTH_ITEM_NOT_PLACED");
              entry.label = "收起" + decorations[id].name;
              if (s.decoration === id) s.decoration = null;
            } else {
              if (!s.furnishings.includes(id)) {
                s.furnishings.push(id);
                entry.delta = -decorations[id].price;
              }
              placed.add(id);
              s.decoration = id;
              entry.label = "布置" + decorations[id].name;
            }
            s.placed = [...placed];
            break;
          }
          case "scene":
            requireCondition(
              sceneUnlocked(s, c.sceneId),
              "GROWTH_SCENE_LOCKED",
            );
            s.scene = c.sceneId;
            entry.label = "换到" + scenes[c.sceneId].name;
            break;
          case "review": {
            const candidate = this.candidates(principal, learner).find(
              (row) => row.source === c.source && row.id === c.id,
            );
            requireCondition(candidate, "GROWTH_EVIDENCE_UNAVAILABLE");
            let unit = c.id;
            if (c.source === "world") {
              const row = this.records.store.db
                .prepare(
                  "SELECT fact FROM private_events WHERE learner_id=? AND module_id='world' AND entity_id=? LIMIT 1",
                )
                .get(learner, c.id);
              unit = (JSON.parse(String(row?.fact)) as WorldObservation)
                .lessonId;
            }
            evidence = this.sourceKey(c.source, unit);
            entry.delta = rewardValues[c.source];
            requireCondition(
              this.today(learner) + entry.delta <= dailyLimit,
              "GROWTH_DAILY_LIMIT",
            );
            this.consume(
              learner,
              evidence,
              c.source,
              c.requestId,
              entry.delta,
              unit,
            );
            entry.kind = "award";
            entry.source = c.source;
            entry.label =
              c.source === "world"
                ? "家长核对 · 课堂思考"
                : "家长核对 · 观察与反思";
            break;
          }
          case "reverse": {
            const row = this.records.store.db
              .prepare(
                "SELECT fact FROM private_events WHERE learner_id=? AND module_id='growth' AND json_extract(fact,'$.id')=?",
              )
              .get(learner, c.id);
            const awarded = row
              ? (JSON.parse(String(row.fact)) as Entry)
              : undefined;
            const reversed = this.records.store.db
              .prepare(
                "SELECT 1 AS found FROM private_events WHERE learner_id=? AND module_id='growth' AND json_extract(fact,'$.reversalOf')=?",
              )
              .get(learner, c.id);
            requireCondition(
              awarded?.kind === "award" && !reversed,
              "GROWTH_REVERSAL_UNAVAILABLE",
            );
            entry.delta = -awarded!.delta;
            entry.reversalOf = c.id;
            entry.label = "更正积分 · " + c.reason;
            break;
          }
        }
        this.record(learner, s, entry, evidence);
        return this.view(principal, learner);
      },
    );
  }
}

function publicEntry(fact: string): GrowthEntry {
  const { id, kind, label, delta, at, source, reversalOf } = JSON.parse(
    fact,
  ) as Entry;
  return {
    id,
    kind,
    label,
    delta,
    at,
    ...(source ? { source } : {}),
    ...(reversalOf ? { reversalOf } : {}),
  };
}
