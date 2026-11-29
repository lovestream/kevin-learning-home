import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import sharp from "sharp";
import { fixture, PASSWORD } from "./helpers.ts";
import { fixture as words } from "../english/fixture.ts";
import { EnglishTraining } from "../../packages/english/training.ts";
import { PrivateEnglish } from "../../packages/records/english.ts";
import { recordsSummary } from "../../packages/records/summary.ts";
import { RecordsDatabase } from "../../packages/records/database.ts";
import { PrivateRecords } from "../../packages/records/service.ts";
import { englishEnvelope } from "../../packages/records/migration.ts";
import {
  snapshotArchive,
  restoreArchive,
} from "../../packages/records/checkpoint.ts";
import {
  calendarDays,
  nextSchedule,
  dailyReview,
  localDay,
} from "../../packages/english/review.ts";
async function setup() {
  const f = await fixture(),
    w = await words({
      additionalWords: [
        { word: "color", zh: "颜色" },
        { word: "sweet", zh: "甜食" },
        { word: "confection", zh: "糖果" },
        { word: "river", zh: "河流" },
        { word: "chair", zh: "椅子" },
        { word: "window", zh: "窗户" },
        { word: "garden", zh: "花园" },
      ],
    });
  let now = Date.parse("2026-11-28T04:00:00Z");
  const engine = new PrivateEnglish(f.records, w.content, () => now),
    view = () => engine.view(f.child, f.learnerId);
  const call = (input: Record<string, unknown>, overrides = {}) =>
    engine.dispatch(f.child, f.learnerId, {
      requestId: randomUUID(),
      expectedRevision: view().sourceRevision,
      input,
      ...overrides,
    });
  const start = (extra = {}) =>
    call({
      action: "start",
      groupId: "synthetic-group",
      mode: "full",
      wordIds: ["synthetic-candy"],
      ...extra,
    }).result;
  const answer = (q: any, answer = "candy", extra = {}) =>
    call({
      action: "answer",
      sessionId: q.sessionId,
      taskId: q.taskId,
      answer,
      ...extra,
    });
  const state = () =>
    JSON.parse(f.records.subject(f.child, f.learnerId, "english").payload!)
      .klhEnglishV1;
  return {
    ...f,
    w,
    engine,
    view,
    call,
    start,
    answer,
    state,
    advance: (n: number) => (now += n),
    clock: () => now,
    cleanup: () => {
      w.cleanup();
      f.close();
    },
  };
}
test("English v2 intervals retain calendar-day semantics in Shanghai and across DST", () => {
  const at = Date.parse("2026-11-28T15:59:59.123Z");
  assert.equal(localDay(at, "Asia/Shanghai"), "2026-11-28");
  assert.equal(localDay(at + 1000, "Asia/Shanghai"), "2026-11-29");
  let s = nextSchedule(undefined, true, at, "Asia/Shanghai");
  assert.equal(s.dueAt, at + 600000);
  for (const days of [1, 3, 7, 14, 30, 60, 120, 240, 365, 365]) {
    s = nextSchedule(s, true, at, "Asia/Shanghai");
    assert.equal(s.dueAt, at + days * 86400000);
  }
  assert.equal(
    calendarDays(Date.parse("2026-03-07T17:00:00Z"), 1, "America/New_York"),
    Date.parse("2026-03-08T16:00:00Z"),
  );
  assert.equal(
    calendarDays(Date.parse("2026-10-31T16:00:00Z"), 1, "America/New_York"),
    Date.parse("2026-11-01T17:00:00Z"),
  );
  const reset = nextSchedule(s, false, at, "Asia/Shanghai");
  assert.equal(reset.step, 0);
  assert.equal(reset.lapses, 1);
  assert.equal(reset.correct, s.correct);
});
test("daily load caps at 25, prioritizes fragile words and does not punish backlog", () => {
  const p = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [
      "w" + String(i).padStart(2, "0"),
      {
        ...nextSchedule(undefined, true, 0, "Asia/Shanghai"),
        dueAt: 1,
        step: 3,
      },
    ]),
  );
  p.w39.status = "relearning";
  const plan = dailyReview(p, 2);
  assert.equal(plan.ids[0], "w39");
  assert.equal(plan.ids.length, 25);
  assert.equal(plan.backlog, 15);
  assert.equal(plan.newLimit, 0);
  assert.equal(dailyReview(p, 0).ids.length, 0);
});
test("server grades immutable first answer; correction and cloze do not advance recall", async () => {
  const f = await setup();
  try {
    const q = f.start();
    f.answer(q, "wrong");
    f.answer(q, "candy");
    assert.equal(f.state().progress["synthetic-candy"].step, 0);
    assert.equal(f.state().progress["synthetic-candy"].correct, 0);
    assert.equal(f.view().active!.firstAnswer!.answer, "wrong");
    assert.equal(f.view().independentFull, 0);
    assert.equal(f.view().attemptCount, 2);
    const cloze = f.start({ mode: "cloze", wordIds: ["synthetic-colour"] });
    f.answer(cloze, "colour");
    assert.equal(f.state().progress["synthetic-colour"], undefined);
    assert(!JSON.stringify(f.view()).includes('"spellingVariants"'));
    assert.equal(f.view().coinsIssued, 0);
  } finally {
    f.cleanup();
  }
});
test("hint/audio/reference are durable assistance, including before first answer", async () => {
  const f = await setup();
  try {
    for (const action of ["hint", "audio", "reference"]) {
      const q = f.start();
      f.call({ action, sessionId: q.sessionId, taskId: q.taskId });
      const restarted = new PrivateEnglish(f.records, f.w.content, f.clock);
      assert.equal(
        restarted.view(f.child, f.learnerId).active?.[
          action === "hint"
            ? "usedHint"
            : action === "audio"
              ? "usedAudio"
              : "answerShown"
        ],
        true,
      );
      f.answer(q);
      assert.equal(f.view().active!.firstAnswer!.assisted, true);
      assert.equal(f.state().progress["synthetic-candy"].correct, 0);
    }
    assert.equal(f.view().assistedFull, 3);
  } finally {
    f.cleanup();
  }
});
test("due independent first answer advances once; familiar repeats cannot farm stages", async () => {
  const f = await setup();
  try {
    let q = f.start();
    f.answer(q);
    assert.equal(f.state().progress["synthetic-candy"].step, 0);
    q = f.start();
    f.answer(q);
    assert.equal(f.state().progress["synthetic-candy"].step, 0);
    f.advance(600001);
    assert(!JSON.stringify(f.view().due).includes("candy"));
    q = f.call({ action: "review-start", bankId: "core2000" }).result;
    f.answer(q);
    assert.equal(f.state().progress["synthetic-candy"].step, 1);
    f.call({ action: "close", sessionId: q.sessionId });
    assert.equal(f.state().archived[q.sessionId].reviewTrial, true);
    assert.equal(
      f.state().progress["synthetic-candy"].dueAt,
      f.clock() + 86400000,
    );
    q = f.start();
    f.answer(q);
    assert.equal(f.state().progress["synthetic-candy"].step, 1);
    f.advance(-86400000);
    q = f.start();
    f.answer(q);
    assert.equal(f.state().progress["synthetic-candy"].step, 1);
  } finally {
    f.cleanup();
  }
});
test("starting before due and waiting for the answer does not certify a delayed trial", async () => {
  const f = await setup();
  try {
    f.answer(f.start());
    const q = f.start();
    f.advance(600001);
    f.answer(q);
    assert.equal(f.state().progress["synthetic-candy"].step, 0);
  } finally {
    f.cleanup();
  }
});
test("receipt replay, stale second tab and mutated idempotency key never overwrite evidence", async () => {
  const f = await setup();
  try {
    const q = f.start(),
      c = {
        requestId: randomUUID(),
        expectedRevision: f.view().sourceRevision,
        input: {
          action: "answer",
          sessionId: q.sessionId,
          taskId: q.taskId,
          answer: "wrong",
        },
      };
    const a = f.engine.dispatch(f.child, f.learnerId, c);
    assert.deepEqual(f.engine.dispatch(f.child, f.learnerId, c), a);
    assert.equal(f.view().attemptCount, 1);
    assert.throws(
      () =>
        f.engine.dispatch(f.child, f.learnerId, {
          ...c,
          input: { ...c.input, answer: "candy" },
        }),
      /IDEMPOTENCY_CONFLICT/,
    );
    assert.throws(
      () =>
        f.engine.dispatch(f.child, f.learnerId, {
          ...c,
          requestId: randomUUID(),
        }),
      /STALE_REVISION/,
    );
    assert.equal(f.view().active!.firstAnswer!.answer, "wrong");
  } finally {
    f.cleanup();
  }
});
test("legacy V1/V2 unknown numeric lexemes, orphan records and wallet remain exact", async () => {
  for (const version of [1, 2]) {
    const f = await setup();
    try {
      const raw = `{"format":"kevin-word-quest-portable-record","formatVersion":${version},"future":9007199254740993,"state":{"schemaVersion":${version},"settings":{},"stats":{"coins":23,"learned":999},"progress":{"legacy":{"dueAt":1}},"orphanProgress":{"missing":{"dueAt":null}}}}`;
      f.records.importSnapshot(
        f.learnerId,
        "english",
        Buffer.from(raw),
        "synthetic",
        "wordquest",
        0,
        randomUUID(),
      );
      assert.equal(f.view().trackedWords, 0);
      assert.equal(f.view().attemptCount, 0);
      f.answer(f.start());
      const payload = f.records.subject(
        f.child,
        f.learnerId,
        "english",
      ).payload!;
      assert(payload.includes("9007199254740993"));
      assert.deepEqual(JSON.parse(payload).state, JSON.parse(raw).state);
      englishEnvelope(payload);
      const rows = f.store.db
        .prepare(
          "SELECT namespace FROM private_review_index WHERE learner_id=? AND subject_id='english'",
        )
        .all(f.learnerId)
        .map((x) => x.namespace);
      assert(rows.includes("english-native-v1"));
      assert(rows.includes("english-unresolved"));
    } finally {
      f.cleanup();
    }
  }
});
test("draft, first answer, hint, revision and due queue survive actual SQLite reopen", async () => {
  const f = await setup();
  let reopened: RecordsDatabase | undefined;
  try {
    const q = f.start();
    f.call({ action: "hint", sessionId: q.sessionId, taskId: q.taskId });
    f.call({
      action: "draft",
      sessionId: q.sessionId,
      taskId: q.taskId,
      answer: "can",
    });
    const before = f.view();
    f.store.close();
    reopened = new RecordsDatabase(join(f.root, "records"), true);
    const r = new PrivateRecords(reopened),
      e = new PrivateEnglish(r, f.w.content, f.clock);
    assert.deepEqual(e.view(f.child, f.learnerId), before);
    e.dispatch(f.child, f.learnerId, {
      requestId: randomUUID(),
      expectedRevision: before.sourceRevision,
      input: {
        action: "answer",
        sessionId: q.sessionId,
        taskId: q.taskId,
        answer: "candy",
      },
    });
    assert.equal(e.view(f.child, f.learnerId).assistedFull, 1);
    englishEnvelope(r.subject(f.child, f.learnerId, "english").payload!);
  } finally {
    reopened?.close();
    f.cleanup();
  }
});
test("encrypted backup restores English state byte-for-byte and revokes old devices", async () => {
  const f = await setup();
  let restored: RecordsDatabase | undefined;
  try {
    f.answer(f.start(), "wrong");
    const payload = f.records.subject(f.child, f.learnerId, "english").payload!,
      backup = await snapshotArchive(f.store, PASSWORD),
      target = join(f.root, "restored");
    await restoreArchive(backup, target, PASSWORD, true);
    restored = new RecordsDatabase(target, true);
    const r = new PrivateRecords(restored);
    assert.equal(
      restored.db
        .prepare(
          "SELECT payload FROM private_subject_state WHERE learner_id=? AND subject_id='english'",
        )
        .get(f.learnerId)!.payload,
      payload,
    );
    assert.throws(
      () =>
        new PrivateEnglish(r, f.w.content, f.clock).view(f.child, f.learnerId),
      /SESSION/,
    );
  } finally {
    restored?.close();
    f.cleanup();
  }
});
test("foreign learner, fake grading flags, unknown content versions and PK cannot write", async () => {
  const f = await setup();
  try {
    assert.throws(
      () => f.engine.view(f.child, randomUUID()),
      /FORBIDDEN|NOT_FOUND/,
    );
    const q = f.start(),
      before = f.records.subject(f.child, f.learnerId, "english").payload;
    assert.throws(
      () => f.answer(q, "candy", { correct: true }),
      /ENGLISH|Unrecognized|unrecognized/,
    );
    assert.throws(
      () => f.call({ action: "pk-start", bankId: "core2000" }),
      /ENGLISH_PK_TEMPORARY_ONLY/,
    );
    assert.equal(
      f.records.subject(f.child, f.learnerId, "english").payload,
      before,
    );
    const version = f.w.content.bundle.contentVersion;
    f.w.content.bundle.contentVersion = "synthetic-future";
    assert.throws(() => f.view(), /ENGLISH_MIGRATION_REQUIRED/);
    f.w.content.bundle.contentVersion = version;
  } finally {
    f.cleanup();
  }
});
test("a reserved namespace from an unknown import is quarantined rather than reset", async () => {
  const f = await setup();
  try {
    const raw =
      '{"schemaVersion":2,"settings":{},"stats":{},"progress":{},"klhEnglishV1":null}';
    f.records.importSnapshot(
      f.learnerId,
      "english",
      Buffer.from(raw),
      "synthetic",
      "v2",
      0,
      randomUUID(),
    );
    assert.throws(() => f.view(), /ENGLISH_MIGRATION_REQUIRED/);
    assert.equal(
      f.records.subject(f.child, f.learnerId, "english").payload,
      raw,
    );
  } finally {
    f.cleanup();
  }
});
test("later study cannot retrospectively change a saved independent first answer", async () => {
  const f = await setup();
  try {
    const q = f.start();
    f.answer(q);
    const first = f.view().active!.firstAnswer;
    f.call({ action: "reference", sessionId: q.sessionId, taskId: q.taskId });
    assert.deepEqual(f.view().active!.firstAnswer, first);
    assert.equal(f.view().independentFull, 1);
    assert.equal(f.state().progress["synthetic-candy"].correct, 1);
  } finally {
    f.cleanup();
  }
});

test("restored checkpoints recheck spelling truth against the sealed card oracle", async () => {
  const f = await setup();
  try {
    const e = new EnglishTraining(f.w.content, f.clock),
      q = e.start({
        action: "start",
        groupId: "synthetic-group",
        mode: "full",
        wordIds: ["synthetic-candy"],
      });
    e.act({
      action: "answer",
      sessionId: q.sessionId,
      taskId: q.taskId,
      requestId: randomUUID(),
      answer: "candy",
    });
    const checkpoint = e.checkpoint(q.sessionId);
    checkpoint.tasks[0].answers[0].correct = false;
    checkpoint.tasks[0].passed = false;
    assert.throws(
      () => new EnglishTraining(f.w.content, f.clock).restore(checkpoint),
      /DURABLE_EVIDENCE_INVALID/,
    );
  } finally {
    f.cleanup();
  }
});

test("starting another group archives workbook first responses and all corrections", async () => {
  const f = await setup();
  try {
    const q = f.start();
    f.call({
      action: "exercise",
      sessionId: q.sessionId,
      responses: ["wrong", "colour"],
    });
    f.call({
      action: "exercise",
      sessionId: q.sessionId,
      responses: ["a", "color"],
    });
    f.start();
    const archived = f.state().archived[q.sessionId];
    assert.deepEqual(archived.checkpoint.workbook.first, ["wrong", "colour"]);
    assert.equal(archived.checkpoint.workbook.history.length, 2);
    assert.equal(f.view().archivedSessions, 1);
    assert.equal(archived.reviewTrial, false);
    const next = f.view().active!;
    f.call({ action: "close", sessionId: next.sessionId });
    assert.equal(f.view().archivedSessions, 2);
    assert.equal(f.view().active, null);
  } finally {
    f.cleanup();
  }
});

test("cloze warmup and familiar group practice cannot impersonate a delayed independent trial", async () => {
  const f = await setup();
  try {
    f.answer(f.start());
    f.advance(600001);
    let q = f.start({ mode: "sequence" });
    f.answer(q);
    q = f.call({
      action: "next",
      sessionId: q.sessionId,
      taskId: q.taskId,
    }).result;
    f.answer(q);
    assert.equal(f.state().progress["synthetic-candy"].step, 0);
    q = f.start({ source: "review" });
    f.answer(q);
    assert.equal(f.state().progress["synthetic-candy"].step, 0);
    q = f.call({ action: "review-start", bankId: "core2000" }).result;
    f.answer(q);
    assert.equal(f.state().progress["synthetic-candy"].step, 1);
  } finally {
    f.cleanup();
  }
});

test("weekly review freezes older unique words and cannot overwrite a first choice or change spelling schedules", async () => {
  const f = await setup();
  try {
    for (const id of [
      "candy",
      "colour",
      "color",
      "pencil",
      "chair",
      "garden",
      "window",
      "river",
    ])
      f.answer(f.start({ wordIds: ["synthetic-" + id] }), id);
    f.w.content.cards.get("synthetic-color")!.bankId = "ket";
    assert.equal(f.view().weekly.status, "empty");
    f.advance(86400000);
    f.answer(f.start({ wordIds: ["synthetic-sweet"] }), "sweet");
    const { week, status } = f.view().weekly;
    assert.equal(status, "ready");
    assert.equal(week, "2026-11-23");
    f.call({ action: "weekly-start", week });
    const plan = f.state().weekly[week];
    const ids = plan.questions.map((q: { cardId: string }) => q.cardId);
    assert.equal(ids.length, 5);
    assert(
      ids.filter((id: string) =>
        ["synthetic-color", "synthetic-colour"].includes(id),
      ).length <= 1,
    );
    assert(!ids.includes("synthetic-sweet"));
    const spelling = JSON.stringify(f.state().progress),
      active = f.view().active;
    const first = f.view().weekly.question!;
    assert(!JSON.stringify(first).includes("synthetic-"));
    assert.equal(f.view().weekly.feedback, undefined);
    assert.equal(Object.hasOwn(first, "answerId"), false);
    assert.deepEqual(
      new PrivateEnglish(f.records, f.w.content, f.clock).view(
        f.child,
        f.learnerId,
      ).weekly,
      f.view().weekly,
    );
    f.call({ action: "weekly-start", week });
    assert.deepEqual(f.view().weekly.question, first);
    assert.throws(
      () => f.call({ action: "weekly-next", week, questionId: first.id }),
      /ENGLISH_WEEK_UNANSWERED/,
    );
    assert.throws(
      () =>
        f.call({
          action: "weekly-answer",
          week,
          questionId: first.id,
          optionId: randomUUID(),
        }),
      /ENGLISH_WEEK_OPTION_UNKNOWN/,
    );
    const wrong = first.options.find(
      (o) => o.id !== plan.questions[0].answerId,
    )!;
    const input = {
      action: "weekly-answer",
      week,
      questionId: first.id,
      optionId: wrong.id,
    };
    const requestId = randomUUID(),
      expectedRevision = f.view().sourceRevision;
    const result = f.call(input, { requestId, expectedRevision });
    assert.deepEqual(f.call(input, { requestId, expectedRevision }), result);
    assert.equal(result.state.weekly.feedback?.selectedId, wrong.id);
    assert.equal(result.state.weekly.correct, 0);
    const summary = recordsSummary(
      f.records,
      f.parent,
      f.learnerId,
    ).subjects.find((row) => row.subjectId === "english");
    assert.equal(summary?.counts?.nativeRecognitionEvents, 1);
    assert.throws(
      () => f.call({ ...input, optionId: plan.questions[0].answerId }),
      /ENGLISH_WEEK_FIRST_SAVED/,
    );
    f.call({ action: "weekly-next", week, questionId: first.id });
    assert.equal(f.view().weekly.answered, 1);
    assert.equal(JSON.stringify(f.state().progress), spelling);
    assert.deepEqual(f.view().active, active);
    f.advance(86400000);
    assert.equal(f.view().weekly.week, "2026-11-30");
    assert.equal(f.view().weekly.status, "ready");
    assert.throws(
      () => f.call({ action: "weekly-next", week, questionId: first.id }),
      /ENGLISH_WEEK_CHANGED/,
    );
    assert.equal(f.state().weekly[week].questions[0].first.optionId, wrong.id);
  } finally {
    f.cleanup();
  }
});

test("weekly options exclude semantic alternatives and matching clues, preserving an imported week", async () => {
  const f = await setup();
  try {
    f.answer(f.start());
    f.advance(86400000);
    const week = f.view().weekly.week;
    f.call({ action: "weekly-start", week });
    const q = f.view().weekly.question!;
    assert.equal(q.clue, "糖果");
    assert.equal(q.options.length, 4);
    assert(q.options.some((o) => o.label === "candy"));
    assert(!q.options.some((o) => ["sweet", "confection"].includes(o.label)));
    const raw = JSON.stringify({
      format: "kevin-word-quest-portable-record",
      formatVersion: 2,
      state: {
        schemaVersion: 2,
        settings: {},
        stats: {},
        progress: {},
        unresolvedData: {
          recognitionPlans: { [week]: { cardIds: ["missing"] } },
        },
      },
    });
    const revision = f.view().sourceRevision;
    f.records.importSnapshot(
      f.learnerId,
      "english",
      Buffer.from(raw),
      "synthetic",
      "wordquest",
      revision,
      randomUUID(),
    );
    assert.equal(f.view().weekly.status, "archived");
    assert.throws(
      () => f.call({ action: "weekly-start", week }),
      /ENGLISH_WEEK_ARCHIVED/,
    );
    assert.equal(
      f.records.subject(f.child, f.learnerId, "english").payload,
      raw,
    );
  } finally {
    f.cleanup();
  }
});

test("weekly review can use a masked Core definition without revealing the spelling", async () => {
  const f = await setup();
  try {
    const card = f.w.content.cards.get("synthetic-candy")!;
    card.zh = "";
    card.en = "Candy is a sweet food made with sugar.";
    f.answer(f.start());
    f.advance(86400000);
    const { week } = f.view().weekly;
    f.call({ action: "weekly-start", week });
    assert.equal(
      f.view().weekly.question?.clue,
      "____ is a sweet food made with sugar.",
    );
    assert.equal(f.view().weekly.feedback, undefined);
  } finally {
    f.cleanup();
  }
});

test("family favorites, edited custom words and original quiz snapshots survive a service reopen", async () => {
  const f = await setup();
  try {
    const draft = {
      word: "lantern",
      en: "A lamp you can carry.",
      example: "I carry a lantern.",
      sourceTag: "Book",
    };
    f.call({
      action: "library-favorite",
      wordId: "synthetic-candy",
      saved: true,
    });
    f.call({ action: "library-save", draft });
    const library = () => f.engine.library(f.child, f.learnerId);
    const word = library().words[0],
      wordId = word.card.id;
    assert.equal(library().favorites[0].word, "candy");
    const q = f.call({ action: "custom-start", wordIds: [wordId] }).result;
    assert.equal(q.mode, "cloze");
    assert(!JSON.stringify(q).includes("custom:"));
    f.call({
      action: "library-save",
      wordId,
      draft: {
        ...draft,
        word: "lamp",
        en: "A thing that gives light.",
        example: "Turn on the lamp.",
      },
    });
    f.call({ action: "library-archive", wordId, archived: true });
    const reopened = new PrivateEnglish(f.records, f.w.content, f.clock);
    assert.equal(reopened.view(f.child, f.learnerId).active?.taskId, q.taskId);
    assert.equal(
      f.answer(q, "lamp").result.latestEvidence.answerCorrect,
      false,
    );
    assert.equal(
      f.answer(q, "lantern").result.latestEvidence.answerCorrect,
      true,
    );
    assert.throws(
      () => f.call({ action: "custom-start", wordIds: [wordId] }),
      /ENGLISH_WORD_NOT_FOUND/,
    );
    assert.equal(library().attempts[wordId], 2);
    assert.equal(library().words[0].revisions[0].card.word, "lantern");
    assert.equal(Object.keys(f.state().progress).length, 0);
    f.start();
    assert.equal(
      f.state().archived[q.sessionId].customCards[0].word,
      "lantern",
    );
    assert.equal(
      reopened.library(f.child, f.learnerId).words[0].archived,
      true,
    );
    f.call({ action: "library-archive", wordId, archived: false });
    f.call({ action: "library-training", wordIds: [wordId], train: false });
    assert.equal(library().words[0].train, false);
    f.call({
      action: "library-favorite",
      wordId: "synthetic-candy",
      saved: false,
    });
    assert.equal(library().favorites.length, 0);
    f.store.close();
    const db = new RecordsDatabase(join(f.root, "records"), true);
    try {
      const replay = new PrivateEnglish(
        new PrivateRecords(db),
        f.w.content,
        f.clock,
      );
      const persisted = replay.library(f.child, f.learnerId);
      assert.equal(persisted.words[0].card.word, "lamp");
      assert.equal(persisted.attempts[wordId], 2);
    } finally {
      db.close();
    }
  } finally {
    f.cleanup();
  }
});

test("family word pack validates every selected image atomically, deduplicates and scopes images", async () => {
  const f = await setup();
  try {
    const image = await sharp({
      create: { width: 500, height: 400, channels: 3, background: "orange" },
    })
      .withMetadata()
      .png()
      .toBuffer();
    const draft = {
      word: "lantern",
      ipa: "/synthetic/",
      lemma: "lantern",
      pos: "n.",
      en: "A lamp you can carry.",
      example: "I carry a lantern.",
      tip: "Light up a path.",
      spellingChunks: ["lan", "tern"],
      image: "data:image/png;base64," + image.toString("base64"),
      train: false,
    };
    const make = (words: unknown[]) => ({
      requestId: randomUUID(),
      expectedRevision: f.view().sourceRevision,
      input: {
        action: "library-pack",
        pack: {
          format: "kevin-word-quest-ai-pack",
          version: 1,
          title: "Household test",
          words,
        },
      },
    });
    const bad = {
      ...draft,
      word: "pencil",
      lemma: "pencil",
      example: "I use a pencil.",
      spellingChunks: ["pen", "cil"],
      image: draft.image.replace("image/png", "image/webp"),
    };
    await assert.rejects(
      f.engine.importPack(f.child, f.learnerId, make([draft, bad])),
      /IMAGE_INVALID/,
    );
    assert.equal(f.view().sourceRevision, 0);
    const raw = make([draft]),
      first = await f.engine.importPack(f.child, f.learnerId, raw);
    assert.equal(first.result.added, 1);
    assert.deepEqual(
      await f.engine.importPack(f.child, f.learnerId, raw),
      first,
    );
    assert.equal(
      (await f.engine.importPack(f.child, f.learnerId, make([draft]))).result
        .added,
      0,
    );
    const entry = f.engine.library(f.child, f.learnerId).words[0];
    assert.equal(entry.train, false);
    const id = entry.card.image!.split("/").at(-1)!;
    const bytes = f.engine.image(f.child, f.learnerId, id),
      metadata = await sharp(bytes).metadata();
    assert.equal(metadata.format, "webp");
    assert.equal(metadata.width, 320);
    assert.equal(metadata.exif, undefined);
    assert.throws(() => f.engine.image(f.child, randomUUID(), id));
    assert(!JSON.stringify(f.view()).includes(id));
    const quiz = f.call({
      action: "custom-start",
      wordIds: [entry.card.id],
    }).result;
    assert.equal(quiz.image, null);
  } finally {
    f.cleanup();
  }
});
