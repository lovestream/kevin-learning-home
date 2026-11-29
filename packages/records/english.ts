import { z } from "zod";
import { AppError } from "../contracts/index.ts";
import {
  EnglishTraining,
  type TrainingCheckpoint,
} from "../english/training.ts";
import type { EnglishContent } from "../english/content.ts";
import type { AttemptEvidence, QuizView } from "../english/contract.ts";
import {
  dailyReview,
  localDay,
  nextSchedule,
  type WordSchedule,
} from "../english/review.ts";
import type { Principal } from "./contracts.ts";
import type { PrivateRecords } from "./service.ts";
import { editJSON } from "./lossless.ts";
import { rebuildReviewIndex } from "./review.ts";
import {
  hasArchivedWeek,
  hasWeeklyCandidates,
  monday,
  runWeekly,
  weeklyView,
  type WeeklyPlans,
  type WeeklyView,
} from "./english-weekly.ts";

const KEY = "klhEnglishV1";
const command = z.strictObject({
  requestId: z.uuid(),
  expectedRevision: z.number().int().nonnegative(),
  input: z.record(z.string(), z.unknown()),
});
type State = {
  version: 1;
  contentVersion: string;
  timeZone: string;
  lastNow: number;
  startedAt: number;
  reviewTrial: boolean;
  active: TrainingCheckpoint | null;
  archived: Record<
    string,
    {
      checkpoint: TrainingCheckpoint;
      draft: string;
      startedAt: number;
      reviewTrial: boolean;
      endedAt: number;
      reason: "replaced" | "closed";
    }
  >;
  draft: string;
  progress: Record<string, WordSchedule>;
  events: Record<string, AttemptEvidence>;
  scheduled: string[];
  tokens: Record<string, number>;
  weekly?: WeeklyPlans;
};
type Content = Pick<EnglishContent, "cards" | "card" | "group" | "bundle">;
export type EnglishRecordView = {
  sourceRevision: number;
  day: string;
  timeZone: string;
  storage: "private-durable";
  coinsIssued: 0;
  active: QuizView | null;
  groupId: string | null;
  draft: string;
  due: { bankId: string }[];
  backlog: number;
  newLimit: number;
  estimatedMinutes: number;
  trackedWords: number;
  attemptCount: number;
  archivedSessions: number;
  independentFull: number;
  assistedFull: number;
  unresolvedWords: number;
  nextDueAt: number | null;
  weekly: WeeklyView;
};
/** Native evidence is namespaced beside the untouched imported envelope. No
 * aggregate legacy score is promoted into a first answer or a new schedule. */
export class PrivateEnglish {
  readonly records: PrivateRecords;
  readonly content: Content;
  readonly now: () => number;
  readonly timeZone: string;
  constructor(
    records: PrivateRecords,
    content: Content,
    now = Date.now,
    timeZone = "Asia/Shanghai",
  ) {
    this.records = records;
    this.content = content;
    this.now = now;
    this.timeZone = timeZone;
    localDay(now(), timeZone);
  }
  read(payload: string | null): State {
    const s = payload
      ? (JSON.parse(payload)[KEY] as State | undefined)
      : undefined;
    if (s !== undefined) {
      if (
        !s ||
        typeof s !== "object" ||
        s.version !== 1 ||
        s.contentVersion !== this.content.bundle.contentVersion ||
        s.timeZone !== this.timeZone ||
        !s.progress ||
        !s.events ||
        !s.tokens ||
        !s.archived ||
        !Array.isArray(s.scheduled) ||
        !Number.isFinite(s.lastNow) ||
        !Number.isFinite(s.startedAt) ||
        typeof s.reviewTrial !== "boolean"
      )
        throw new AppError("ENGLISH_MIGRATION_REQUIRED", 409);
      return s;
    }
    return {
      version: 1,
      contentVersion: this.content.bundle.contentVersion,
      timeZone: this.timeZone,
      lastNow: 0,
      startedAt: 0,
      reviewTrial: false,
      active: null,
      archived: {},
      draft: "",
      progress: {},
      events: {},
      scheduled: [],
      tokens: {},
    };
  }
  engine(s: State, now: number) {
    const e = new EnglishTraining(this.content, () => now);
    if (s.active) e.restore(s.active);
    return e;
  }
  projection(
    s: State,
    revision: number,
    payload: string | null,
    at = this.now(),
  ): EnglishRecordView {
    const now = Math.max(at, s.lastNow),
      known = Object.fromEntries(
        Object.entries(s.progress).filter(([id]) => this.content.cards.has(id)),
      ),
      plan = dailyReview(known, now);
    const full = Object.values(s.events).filter(
        (e) => e.mode === "full" && e.firstAttempt,
      ),
      engine = this.engine(s, now),
      active = s.active ? engine.view(engine.sessions.get(s.active.id)!) : null;
    const day = localDay(now, s.timeZone),
      week = monday(day),
      weekly = s.weekly?.[week];
    return {
      sourceRevision: revision,
      storage: "private-durable",
      coinsIssued: 0,
      day,
      timeZone: s.timeZone,
      active,
      groupId: s.active?.groupId ?? null,
      draft: s.draft,
      // Some source IDs contain the spelling. Review preparation must not
      // disclose the selected targets before the learner answers.
      due: plan.ids.map((id) => ({ bankId: this.content.card(id).bankId })),
      backlog: plan.backlog,
      newLimit: plan.newLimit,
      estimatedMinutes: plan.estimatedMinutes,
      trackedWords: Object.keys(known).length,
      unresolvedWords:
        Object.keys(s.progress).length - Object.keys(known).length,
      attemptCount: Object.keys(s.events).length,
      archivedSessions: Object.keys(s.archived).length,
      independentFull: full.filter(
        (e) => e.answerCorrect && !e.usedHint && !e.answerShown && !e.usedAudio,
      ).length,
      assistedFull: full.filter(
        (e) => e.usedHint || e.answerShown || e.usedAudio,
      ).length,
      nextDueAt: Object.keys(known).length
        ? Math.min(...Object.values(known).map((p) => p.dueAt))
        : null,
      weekly: weeklyView(
        week,
        weekly,
        !weekly && hasArchivedWeek(payload, week),
        !weekly &&
          hasWeeklyCandidates(this.content.cards, known, day, s.timeZone),
      ),
    };
  }
  view(p: Principal, learner: string) {
    this.records.access.authorize(p, learner);
    const c = this.records.subject(p, learner, "english");
    return this.projection(this.read(c.payload), c.revision, c.payload);
  }
  dispatch(p: Principal, learner: string, raw: unknown) {
    this.records.access.authorize(p, learner, "child");
    const parsed = command.safeParse(raw);
    if (!parsed.success) throw new AppError("ENGLISH_COMMAND_SCHEMA", 422);
    const c = parsed.data;
    return this.records.receipt(
      learner,
      c.requestId,
      { kind: "english.command", ...c },
      () => {
        const current = this.records.subject(p, learner, "english");
        if (current.revision !== c.expectedRevision)
          throw new AppError("STALE_REVISION", 409, current.revision);
        const s = this.read(current.payload),
          now = Math.max(this.now(), s.lastNow),
          e = this.engine(s, now);
        let input = { ...c.input },
          result: any;
        if (input.action === "pk-start" || input.action === "pk-tick")
          throw new AppError("ENGLISH_PK_TEMPORARY_ONLY", 422);
        if (
          typeof input.action === "string" &&
          input.action.startsWith("weekly-")
        ) {
          result = runWeekly(
            input,
            (s.weekly ??= {}),
            this.content.cards,
            s.progress,
            {
              now,
              timeZone: s.timeZone,
              payload: current.payload,
              requestId: c.requestId,
            },
          );
        } else if (input.action === "draft") {
          const d = z
            .strictObject({
              action: z.literal("draft"),
              sessionId: z.uuid(),
              taskId: z.uuid(),
              answer: z.string().max(200),
            })
            .safeParse(input);
          if (
            !d.success ||
            !s.active ||
            s.active.id !== d.data.sessionId ||
            s.active.tasks[s.active.index]?.id !== d.data.taskId
          )
            throw new AppError("ENGLISH_TASK_CHANGED", 409);
          s.draft = d.data.answer;
          result = { saved: true };
        } else {
          if (input.action === "review-start") {
            const d = z
              .strictObject({
                action: z.literal("review-start"),
                bankId: z.string().max(40),
              })
              .safeParse(input);
            if (!d.success) throw new AppError("ENGLISH_COMMAND_SCHEMA", 422);
            const known = Object.fromEntries(
              Object.entries(s.progress).filter(([id]) =>
                this.content.cards.has(id),
              ),
            );
            const ids = dailyReview(known, now).ids.filter(
              (id) => this.content.card(id).bankId === d.data.bankId,
            );
            if (!ids.length) throw new AppError("ENGLISH_NOT_DUE", 409);
            input = {
              action: "start",
              groupId:
                this.content.card(ids[0]).sourceGroupId ??
                this.content.bundle.groups.find((g) =>
                  g.wordIds.includes(ids[0]),
                )!.id,
              wordIds: ids,
              mode: "full",
              source: "review",
            };
          }
          if (["start", "sprint-start"].includes(String(input.action))) {
            if (s.active)
              s.archived[s.active.id] = {
                checkpoint: s.active,
                draft: s.draft,
                startedAt: s.startedAt,
                reviewTrial: s.reviewTrial,
                endedAt: now,
                reason: "replaced",
              };
            e.clear();
            s.startedAt = now;
            s.reviewTrial = c.input.action === "review-start";
            s.scheduled = [];
            s.tokens = Object.fromEntries(
              Object.entries(s.progress).map(([id, p]) => [
                id,
                p.scheduleToken,
              ]),
            );
          } else if (input.sessionId !== s.active?.id)
            throw new AppError("ENGLISH_SESSION_CHANGED", 409);
          try {
            result = e.act({
              ...input,
              ...(["start", "sprint-start"].includes(String(input.action))
                ? {}
                : { requestId: c.requestId }),
            });
          } catch (error) {
            throw new AppError(
              error instanceof Error ? error.message : "ENGLISH_INPUT_REJECTED",
              422,
            );
          }
          if (result.storage) result.storage = "private-durable";
          if (result.latestEvidence)
            result.latestEvidence.storage = "private-durable";
          if (Array.isArray(result.evidence))
            result.evidence = result.evidence.map((ev: AttemptEvidence) => ({
              ...ev,
              storage: "private-durable",
            }));
          if (input.action === "close") {
            if (s.active)
              s.archived[s.active.id] = {
                checkpoint: s.active,
                draft: s.draft,
                startedAt: s.startedAt,
                reviewTrial: s.reviewTrial,
                endedAt: now,
                reason: "closed",
              };
            s.active = null;
          } else {
            const id = result.sessionId ?? s.active?.id;
            s.active = e.checkpoint(id);
            s.active.evidence = s.active.evidence.map((ev) => ({
              ...ev,
              storage: "private-durable",
            }));
            const latest = result.latestEvidence as AttemptEvidence | undefined;
            if (latest) {
              s.events[latest.attemptId] = latest;
              // One schedule decision per word/session. A corrected answer,
              // cloze, sprint drill or repeated familiar success cannot advance it.
              if (
                latest.mode === "full" &&
                latest.firstAttempt &&
                !s.scheduled.includes(latest.wordId)
              ) {
                const old = s.progress[latest.wordId],
                  independent =
                    latest.answerCorrect &&
                    !latest.usedHint &&
                    !latest.usedAudio &&
                    !latest.answerShown;
                const tokenMatches =
                  (old?.scheduleToken ?? 0) === (s.tokens[latest.wordId] ?? 0);
                if (
                  tokenMatches &&
                  (!independent ||
                    !old ||
                    (s.reviewTrial && old.dueAt <= s.startedAt))
                )
                  s.progress[latest.wordId] = nextSchedule(
                    old,
                    independent,
                    now,
                    s.timeZone,
                  );
                s.scheduled.push(latest.wordId);
              }
            }
          }
          if (
            [
              "answer",
              "next",
              "start",
              "sprint-start",
              "sprint-advance",
              "close",
            ].includes(String(input.action))
          )
            s.draft = "";
        }
        s.lastNow = now;
        const payload = editJSON(
          current.payload ??
            '{"schemaVersion":2,"settings":{},"stats":{},"progress":{}}',
          (root) => {
            root[KEY] = s;
          },
        );
        if (Buffer.byteLength(payload) > 16 * 1024 * 1024)
          throw new AppError("ENGLISH_RECORD_LIMIT", 413);
        const revision = current.revision + 1;
        this.records.store.db
          .prepare(
            "INSERT INTO private_subject_state VALUES(?,?,?,?,?,?,NULL) ON CONFLICT(learner_id,subject_id) DO UPDATE SET revision=excluded.revision,payload=excluded.payload",
          )
          .run(
            learner,
            "english",
            revision,
            current.schemaVersion ?? "klh-english-v1",
            current.contentVersion ?? this.content.bundle.contentVersion,
            payload,
          );
        rebuildReviewIndex(
          this.records.store,
          learner,
          "english",
          revision,
          payload,
        );
        this.records.fact(
          c.requestId,
          learner,
          "english",
          "english",
          revision,
          {
            kind: "english." + c.input.action,
            reviewTrial: s.reviewTrial,
            sessionId: s.active?.id ?? null,
            attemptId: result.latestEvidence?.attemptId ?? null,
            ...(result.week
              ? {
                  week: result.week,
                  recognitionEventId: result.recognitionEventId,
                }
              : {}),
            sourceRevision: revision,
            coinsIssued: 0,
          },
          new Date(now).toISOString(),
        );
        // Receipts are JSON too: the original and an acknowledged replay must
        // have the same shape, including omission of optional undefined fields.
        return JSON.parse(
          JSON.stringify({
            result,
            state: this.projection(s, revision, current.payload, now),
          }),
        ) as { result: any; state: EnglishRecordView };
      },
    );
  }
}
