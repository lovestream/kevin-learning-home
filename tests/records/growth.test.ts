import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { test } from "node:test";
import { PrivateGrowth } from "../../packages/records/growth.ts";
import { PrivateMath } from "../../packages/records/math.ts";
import { PrivateEnglish } from "../../packages/records/english.ts";
import { PrivateWorld } from "../../packages/records/world.ts";
import { RecordsDatabase } from "../../packages/records/database.ts";
import { PrivateRecords } from "../../packages/records/service.ts";
import { placedDecorations } from "../../packages/growth/catalog.ts";
import {
  restoreArchive,
  snapshotArchive,
} from "../../packages/records/checkpoint.ts";
import { readWorldRelease } from "../../packages/world/release.ts";
import { fixture as words } from "../english/fixture.ts";
import { fixture, PASSWORD } from "./helpers.ts";

test("one learner wallet receives verified math, English and approved work exactly once; care and restore are durable", async () => {
  const f = await fixture();
  const englishWords = await words({
    additionalWords: [{ word: "kitten", zh: "小猫" }],
  });
  try {
    const g = new PrivateGrowth(f.records);
    const view = () => g.view(f.child, f.learnerId);
    const next = (action: object) => ({
      requestId: randomUUID(),
      expectedRevision: view().state.revision,
      ...action,
    });
    const parent = (action: object) =>
      g.dispatch(f.parent, f.learnerId, next(action));
    const child = (action: object) =>
      g.dispatch(f.child, f.learnerId, next(action));
    assert.equal(view().state.balance, 0);
    assert.throws(() => child({ kind: "enable" }), /ROLE_FORBIDDEN/);
    assert.throws(
      () => child({ kind: "buy", treatId: "berry" }),
      /GROWTH_DISABLED/,
    );
    const historical = '{"schemaVersion":1,"coins":99}';
    f.records.importSnapshot(
      f.learnerId,
      "math",
      Buffer.from(historical),
      "fixture",
      "legacy",
      0,
      randomUUID(),
    );
    parent({ kind: "enable" });
    assert.equal(view().state.balance, 0);
    const math = new PrivateMath(f.records, g);
    const mathCall = (
      channel: string,
      input: Record<string, unknown>,
      requestId = randomUUID(),
    ) =>
      math.dispatch(f.child, f.learnerId, {
        requestId,
        channel,
        input,
        expectedRevision: math.view(f.child, f.learnerId).sourceRevision,
      });
    const { id, revision, tasks } = mathCall("session-start", {
      lessonId: "G3-U01-B01",
      setName: "warmup",
    }).result as {
      id: string;
      revision: number;
      tasks: { id: string; kind: string }[];
    };
    const taskId = tasks.find((t) => t.kind === "choice")!.id;
    const installed = JSON.parse(
      f.records.subject(f.child, f.learnerId, "math").payload!,
    ).studio.sessions[id].tasks.find((t: { id: string }) => t.id === taskId);
    const answer = { value: String(installed.expected) };
    mathCall("self-check", {
      phase: "first",
      sessionId: id,
      taskId,
      revision,
      answer,
    });
    mathCall("self-check", {
      phase: "evidence",
      sessionId: id,
      taskId,
      revision: revision + 1,
      evidence: {
        checks: ["读清了题", "检查了过程", "核对了答案"],
        reflection: "合成自查",
        format: "checklist-v1",
        finalConfirmed: true,
      },
    });
    assert.equal(
      mathCall("submit", {
        sessionId: id,
        taskId,
        revision: revision + 2,
        answer,
      }).pointsEarned,
      2,
    );
    assert.equal(
      mathCall("submit", {
        sessionId: id,
        taskId,
        revision: revision + 3,
        answer,
      }).pointsEarned,
      0,
    );

    const english = new PrivateEnglish(
      f.records,
      englishWords.content,
      Date.now,
      "Asia/Shanghai",
      g,
    );
    const eng = (input: Record<string, unknown>) =>
      english.dispatch(f.child, f.learnerId, {
        requestId: randomUUID(),
        expectedRevision: english.view(f.child, f.learnerId).sourceRevision,
        input,
      });
    const spell = () =>
      eng({
        action: "start",
        groupId: "synthetic-group",
        mode: "full",
        wordIds: ["synthetic-candy"],
      }).result;
    const q = spell();
    assert.equal(
      eng({
        action: "answer",
        sessionId: q.sessionId,
        taskId: q.taskId,
        answer: "candy",
      }).pointsEarned,
      2,
    );
    const retry = spell();
    assert.equal(
      eng({
        action: "answer",
        sessionId: retry.sessionId,
        taskId: retry.taskId,
        answer: "candy",
      }).pointsEarned,
      0,
    );

    const world = new PrivateWorld(
      f.records,
      readWorldRelease("content/world"),
    );
    const attemptId = randomUUID();
    world.save(f.child, f.learnerId, {
      requestId: randomUUID(),
      attemptId,
      expectedRevision: 0,
      lessonId: "trust-the-clock",
      contentVersion: "1.0.0",
      actions: [
        { kind: "activity-choice", index: 0 },
        { kind: "transfer-choice", index: 1 },
        { kind: "reflection", text: "约好的事能提前问清楚。" },
      ],
    });
    assert.equal(view().state.balance, 4);
    assert.equal(view().candidates.length, 0);
    assert.throws(
      () => child({ kind: "review", source: "world", id: attemptId }),
      /ROLE_FORBIDDEN/,
    );
    parent({ kind: "review", source: "world", id: attemptId });
    assert.throws(
      () => parent({ kind: "review", source: "world", id: attemptId }),
      /GROWTH_EVIDENCE_UNAVAILABLE/,
    );
    assert.equal(view().state.balance, 8);

    const explore = f.create();
    const append = (detail: object) =>
      f.records.append(f.child, f.learnerId, explore.projectId, {
        requestId: randomUUID(),
        expectedRevision: f.records.project(
          f.child,
          f.learnerId,
          explore.projectId,
        ).revision,
        detail,
      });
    append({
      kind: "hypothesis_submitted",
      text: "折过以后可能更稳。",
      assistance: "none",
    });
    append({
      kind: "evidence_added",
      text: "放一块橡皮，折桥仍然站着。",
      source: "observed",
      citation: "",
      inference: "",
      assistance: "none",
      artifactIds: [],
    });
    append({
      kind: "reflection_written",
      text: "下次保持纸张大小相同。",
      assistance: "none",
    });
    parent({ kind: "review", source: "explore", id: explore.projectId });
    assert.equal(view().state.balance, 14);
    const adopt = next({ kind: "adopt", petId: "sprout" });
    const receipt = g.dispatch(f.child, f.learnerId, adopt);
    assert.deepEqual(g.dispatch(f.child, f.learnerId, adopt), receipt);
    assert.equal(view().state.balance, 2);
    const before = view().state;
    assert.throws(
      () => child({ kind: "buy", treatId: "cookie" }),
      /GROWTH_BALANCE/,
    );
    assert.deepEqual(view().state, before);
    child({ kind: "buy", treatId: "berry" });
    child({ kind: "feed", treatId: "berry", petId: "sprout" });
    assert.equal(view().state.friends.sprout?.xp, 2);
    assert.equal(view().state.balance, 0);
    assert.throws(
      () => child({ kind: "feed", treatId: "berry", petId: "sprout" }),
      /GROWTH_TREAT_REQUIRED/,
    );
    assert.throws(
      () =>
        g.dispatch(f.child, f.learnerId, {
          ...next({ kind: "select", petId: "bubble" }),
          expectedRevision: 0,
        }),
      /STALE_REVISION/,
    );
    const award = view().entries.find((row) => row.kind === "award")!;
    assert.throws(
      () => parent({ kind: "reverse", id: award.id, reason: "合成更正" }),
      /GROWTH_BALANCE/,
    );
    assert.throws(() => g.view(f.child, randomUUID()), /NOT_FOUND/);
    const backup = await snapshotArchive(f.store, PASSWORD);
    const target = join(f.root, "growth-restored");
    await restoreArchive(backup, target, PASSWORD, true);
    const restored = new RecordsDatabase(target, true);
    try {
      const records = new PrivateRecords(restored);
      const parentLogin = await records.access.login(
        "synthetic-parent",
        PASSWORD,
        "restore",
      );
      const data = new PrivateGrowth(records).view(
        records.access.session(parentLogin.cookie),
        f.learnerId,
      );
      assert.deepEqual(data.state, view().state);
      assert.deepEqual(data.entries, view().entries);
    } finally {
      restored.close();
    }
  } finally {
    englishWords.cleanup();
    f.close();
  }
});

test("invalid first result cannot earn later, Shanghai cap applies across subjects, and audited reversal is one-time", async () => {
  const f = await fixture();
  try {
    let now = Date.parse("2026-12-04T15:50:00Z");
    const g = new PrivateGrowth(f.records, () => now);
    const parent = (action: object) =>
      g.dispatch(f.parent, f.learnerId, {
        requestId: randomUUID(),
        expectedRevision: g.view(f.parent, f.learnerId).state.revision,
        ...action,
      });
    const score = (source: "math" | "english", id: string, ok = true) =>
      f.store.transaction(() =>
        g.learn(f.learnerId, source, id, ok, randomUUID(), id),
      );
    parent({ kind: "enable" });
    assert.equal(score("math", "same-task", false), 0);
    assert.equal(score("math", "same-task"), 0);
    for (let i = 0; i < 12; i++)
      assert.equal(score(i % 2 ? "math" : "english", "different-" + i), 2);
    assert.equal(score("math", "too-many"), 0);
    const awarded = g
      .view(f.parent, f.learnerId)
      .entries.find((row) => row.kind === "award")!;
    parent({ kind: "reverse", id: awarded.id, reason: "确认这项证据记录有误" });
    assert.throws(
      () => parent({ kind: "reverse", id: awarded.id, reason: "再更正一次" }),
      /GROWTH_REVERSAL_UNAVAILABLE/,
    );
    assert.equal(g.view(f.parent, f.learnerId).state.balance, 22);
    assert.equal(score("math", "same-day"), 0);
    now += 20 * 60_000;
    assert.equal(score("math", "too-many"), 0);
    assert.equal(score("math", "new-day"), 2);
  } finally {
    f.close();
  }
});

test("the original cottage keeps earlier points, pets, food and furnishings when new options are used", async () => {
  const f = await fixture();
  try {
    const at = "2026-12-04T04:00:00.000Z";
    f.records.fact(
      "legacy-growth-state",
      f.learnerId,
      "growth",
      "home",
      7,
      {
        id: randomUUID(),
        delta: 0,
        label: "合成旧小屋",
        kind: "decorate",
        day: "2026-12-04",
        at,
        state: {
          version: 1,
          revision: 7,
          enabled: true,
          balance: 172,
          active: "bubble",
          friends: { bubble: { xp: 60, meals: 20 } },
          pantry: { berry: 2 },
          furnishings: ["plant"],
          decoration: "plant",
        },
      },
      at,
    );
    const g = new PrivateGrowth(f.records);
    const read = () => g.view(f.child, f.learnerId).state;
    const child = (action: object) =>
      g.dispatch(f.child, f.learnerId, {
        requestId: randomUUID(),
        expectedRevision: read().revision,
        ...action,
      });
    assert.deepEqual(placedDecorations(read()), ["plant"]);
    child({ kind: "adopt", petId: "dongdong" });
    assert.equal(read().balance, 172);
    child({ kind: "adopt", petId: "honey" });
    assert.equal(read().balance, 12);
    assert.throws(
      () => child({ kind: "adopt", petId: "ducky" }),
      /GROWTH_BALANCE/,
    );
    child({ kind: "scene", sceneId: "sunset" });
    assert.throws(
      () => child({ kind: "scene", sceneId: "starlight" }),
      /GROWTH_SCENE_LOCKED/,
    );
    child({ kind: "decorate", decorationId: "flowers", placed: true });
    child({ kind: "decorate", decorationId: "flowers", placed: false });
    child({ kind: "decorate", decorationId: "flowers", placed: true });
    assert.deepEqual(placedDecorations(read()), ["plant", "flowers"]);
    assert.equal(read().scene, "sunset");
    assert.equal(read().balance, 2);
    assert.deepEqual(read().friends.bubble, { xp: 60, meals: 20 });
    assert.equal(read().pantry.berry, 2);
  } finally {
    f.close();
  }
});

test("direct feeding charges and raises growth once, and old point entries stay visible after room activity", async () => {
  const f = await fixture();
  try {
    const g = new PrivateGrowth(f.records);
    const learner = f.learnerId;
    const child = (action: object) =>
      g.dispatch(f.child, learner, {
        requestId: randomUUID(),
        expectedRevision: g.view(f.child, learner).state.revision,
        ...action,
      });
    g.dispatch(f.parent, learner, {
      kind: "enable",
      requestId: randomUUID(),
      expectedRevision: 0,
    });
    const purchase = {
      kind: "buy-and-feed",
      petId: "dongdong",
      treatId: "icecream",
      requestId: randomUUID(),
      expectedRevision: 1,
    };
    assert.throws(
      () => g.dispatch(f.child, learner, purchase),
      /GROWTH_BALANCE/,
    );
    assert.equal(g.view(f.child, learner).state.friends.dongdong?.xp, 0);
    assert.equal(g.view(f.child, learner).state.pantry.icecream, 1);
    const award = f.store.transaction(() => {
      const ids = Array.from({ length: 5 }, () => randomUUID());
      for (const id of ids)
        assert.equal(
          g.learn(learner, "math", id, true, id, "独立完成数学题"),
          2,
        );
      return ids[0];
    });
    const command = {
      ...purchase,
      expectedRevision: g.view(f.child, learner).state.revision,
    };
    const first = g.dispatch(f.child, learner, command);
    assert.deepEqual(g.dispatch(f.child, learner, command), first);
    assert.equal(first.state.balance, 5);
    assert.deepEqual(first.state.friends.dongdong, { xp: 6, meals: 1 });
    assert.equal(first.state.pantry.icecream, 1);
    assert.throws(
      () => g.dispatch(f.child, learner, { ...command, treatId: "berry" }),
      /IDEMPOTENCY_CONFLICT/,
    );
    for (let i = 0; i < 32; i++) child({ kind: "select", petId: "dongdong" });
    assert.ok(
      !g.view(f.child, learner).entries.some((row) => row.id === award),
    );
    g.dispatch(f.parent, learner, {
      kind: "reverse",
      reason: "核对发现重复登记",
      id: award,
      requestId: randomUUID(),
      expectedRevision: g.view(f.parent, learner).state.revision,
    });
    assert.equal(
      g.ledger(f.parent, learner).entries.find((row) => row.id === award)
        ?.reversed,
      true,
    );
    let now = Date.now() + 86_400_000;
    const future = new PrivateGrowth(f.records, () => now);
    for (let day = 0; day < 2; day++, now += 86_400_000) {
      for (let i = 0; i < 10; i++) {
        const id = randomUUID();
        assert.equal(
          f.store.transaction(() =>
            future.learn(learner, "english", id, true, id, "独立完成英语词卡"),
          ),
          2,
        );
      }
    }
    const head = g.ledger(f.child, learner);
    assert.equal(head.entries.length, 20);
    assert.ok(head.nextCursor);
    const history = g.ledger(f.child, learner, head.nextCursor);
    assert.equal(history.entries.length, 7);
    assert.ok(
      history.entries.some((entry) => entry.id === award && entry.reversed),
    );
    assert.equal(
      new Set([...head.entries, ...history.entries].map((entry) => entry.id))
        .size,
      27,
    );
    assert.throws(() => g.ledger(f.child, learner, 0), /GROWTH_CURSOR/);
    assert.throws(() => g.ledger(f.child, randomUUID()));
  } finally {
    f.close();
  }
});
