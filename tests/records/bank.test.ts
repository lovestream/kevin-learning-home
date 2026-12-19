import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  applyBank,
  bankCommandSchema,
  bankReport,
  dayTasks,
  defaultPolicy,
  gameAvailability,
  startBank,
  versionAt,
  type Bank,
  type BankCommand,
} from "../../packages/growth/bank.ts";
import { PrivateGrowth } from "../../packages/records/growth.ts";
import { RecordsDatabase } from "../../packages/records/database.ts";
import { PrivateRecords } from "../../packages/records/service.ts";
import {
  snapshotArchive,
  restoreArchive,
} from "../../packages/records/checkpoint.ts";
import { fixture, PASSWORD } from "./helpers.ts";

const friday = "2026-12-18",
  saturday = "2026-12-19",
  monday = "2026-12-21";
test("stable plan, holiday, nonapplicable denominator, forward-only versions and supplement", () => {
  const p = defaultPolicy();
  p.calendar[monday] = "holiday";
  let bank = startBank(friday, p),
    balance = 0;
  const send = (
    c: BankCommand,
    role: "parent" | "child" = "parent",
    today = friday,
  ) => {
    const result = applyBank(bank, bankCommandSchema.parse(c), {
      today,
      role,
      balance,
      requestId: randomUUID(),
    });
    bank = result.bank;
    balance += result.effect.delta;
    return result.effect;
  };
  assert.equal(dayTasks(bank, friday).length, 10);
  assert.equal(
    dayTasks(bank, friday).reduce((n, x) => n + x.habit.points, 0),
    11,
  );
  assert.equal(
    dayTasks(bank, saturday).filter((x) => x.habit.id === "habit.threading")
      .length,
    2,
  );
  assert.equal(
    dayTasks(bank, saturday).reduce((n, x) => n + x.habit.points, 0),
    12,
  );
  assert.equal(dayTasks(bank, monday).length, 11);
  send({ kind: "bank-day-type", day: friday, dayType: "weekend" });
  assert.equal(dayTasks(bank, friday).length, 11);
  send({ kind: "bank-day-type", day: friday, dayType: "school" });
  assert.equal(dayTasks(bank, friday).length, 10);
  const math = { day: friday, habitId: "habit.math", slot: 1 };
  assert.throws(
    () =>
      send({ kind: "bank-confirm", ...math, decision: "confirmed" }, "child"),
    /ROLE_FORBIDDEN/,
  );
  send(
    {
      kind: "bank-claim",
      ...math,
      skip: false,
      autonomy: "independent",
      note: "做错后订正",
    },
    "child",
  );
  assert.equal(balance, 0);
  assert.throws(
    () => send({ kind: "bank-day-type", day: friday, dayType: "holiday" }),
    /BANK_DAY_ALREADY_RECORDED/,
  );
  send({ kind: "bank-confirm", ...math, decision: "rejected" });
  send(
    {
      kind: "bank-claim",
      ...math,
      skip: false,
      autonomy: "independent",
      note: "已补救",
    },
    "child",
  );
  assert.equal(
    send({ kind: "bank-confirm", ...math, decision: "confirmed" }).delta,
    2,
  );
  assert.throws(
    () => send({ kind: "bank-confirm", ...math, decision: "confirmed" }),
    /BANK_TASK_SETTLED/,
  );
  send({
    kind: "bank-confirm",
    day: friday,
    habitId: "habit.chinese",
    slot: 1,
    decision: "skipped",
  });
  assert.equal(bankReport(bank, friday, friday).applicable, 9);
  assert.equal(bankReport(bank, friday, friday).completed, 1);
  assert.equal(bankReport(bank, friday, friday).independent, 1);
  assert.throws(
    () =>
      send({
        kind: "bank-confirm",
        day: saturday,
        habitId: "habit.threading",
        slot: 1,
        decision: "confirmed",
      }),
    /BANK_DATE/,
  );
  const next = structuredClone(p);
  next.habits[0].points = 3;
  next.habits[1].active = false;
  next.habits.push({
    ...next.habits[0],
    id: "habit.new",
    name: "新项目",
    school: 1,
    weekend: 1,
  });
  send({ kind: "bank-policy", effective: saturday, policy: next });
  assert.equal(versionAt(bank, friday)?.version, 1);
  assert.equal(dayTasks(bank, friday)[0].habit.points, 1);
  assert.equal(dayTasks(bank, saturday)[0].habit.points, 3);
  assert.ok(dayTasks(bank, saturday).some((x) => x.habit.id === "habit.new"));
  assert.ok(
    !dayTasks(bank, saturday).some((x) => x.habit.id === "habit.eye-care"),
  );
  assert.throws(
    () => send({ kind: "bank-policy", effective: friday, policy: p }),
    /BANK_EFFECTIVE_DATE/,
  );
  assert.throws(
    () => send({ kind: "bank-policy", effective: monday, policy: p }),
    /BANK_RETIRE_NOT_DELETE/,
  );
  assert.equal(balance, 2);
});

test("redemption uses integer balance, approved day/week cap, independent base and refund restores quota", () => {
  for (const price of [10, 5]) {
    const p = defaultPolicy();
    p.price = price;
    let b = startBank(friday, p),
      balance = 64;
    let requestId = "";
    const send = (
      c: BankCommand,
      today = friday,
      role: "parent" | "child" = "parent",
    ) => {
      requestId = randomUUID();
      const r = applyBank(b, c, { today, role, balance, requestId });
      b = r.bank;
      balance += r.effect.delta;
      return r.effect;
    };
    assert.equal(gameAvailability(b, friday, balance).available, 5);
    send({ kind: "bank-base", minutes: 10 });
    assert.equal(balance, 64);
    assert.equal(gameAvailability(b, friday, balance).base, 10);
    assert.throws(
      () =>
        send(
          { kind: "bank-redeem", productId: "game", quantity: 1 },
          monday,
          "child",
        ),
      /BANK_GAME_LIMIT/,
    );
    assert.throws(
      () =>
        send(
          { kind: "bank-redeem", productId: "game", quantity: 6 },
          friday,
          "child",
        ),
      /BANK_GAME_LIMIT/,
    );
    send(
      { kind: "bank-redeem", productId: "game", quantity: 5 },
      friday,
      "child",
    );
    const first = requestId;
    assert.equal(balance, 64);
    assert.throws(
      () =>
        send(
          {
            kind: "bank-redemption-review",
            id: first,
            decision: "approved",
            reason: "",
          },
          "2026-12-18",
          "child",
        ),
      /ROLE_FORBIDDEN/,
    );
    send({
      kind: "bank-redemption-review",
      id: first,
      decision: "approved",
      reason: "",
    });
    assert.equal(balance, 64 - 5 * price);
    assert.equal(gameAvailability(b, friday, balance).available, 0);
    assert.throws(
      () =>
        send({
          kind: "bank-redemption-review",
          id: first,
          decision: "approved",
          reason: "",
        }),
      /BANK_REDEMPTION_EXPIRED/,
    );
    send({
      kind: "bank-redemption-review",
      id: first,
      decision: "refunded",
      reason: "临时取消",
    });
    assert.equal(balance, 64);
    assert.equal(gameAvailability(b, friday, balance).available, 5);
    let remain = Math.floor(64 / price);
    for (const d of [friday, saturday, "2026-12-20"]) {
      const n = Math.min(5, remain);
      if (!n) continue;
      send({ kind: "bank-redeem", productId: "game", quantity: n }, d, "child");
      send(
        {
          kind: "bank-redemption-review",
          id: requestId,
          decision: "approved",
          reason: "",
        },
        d,
      );
      remain -= n;
    }
    assert.equal(balance, 4);
    assert.equal(gameAvailability(b, monday, balance).available, 0);
  }
});
test("extra cap, same fact, self-check symmetry and milestone retirement", () => {
  let bank = startBank(friday),
    balance = 0,
    id = "";
  const send = (c: BankCommand, role: "parent" | "child" = "parent") => {
    id = randomUUID();
    const r = applyBank(bank, c, {
      today: friday,
      role,
      balance,
      requestId: id,
    });
    bank = r.bank;
    balance += r.effect.delta;
    return r.effect;
  };
  send(
    {
      kind: "bank-extra",
      day: friday,
      typeId: "extra.correct",
      description: "检查一道题并订正",
    },
    "child",
  );
  const correct = id;
  send({ kind: "bank-extra-review", id: correct, approve: true });
  assert.equal(balance, 1);
  assert.throws(
    () =>
      send({
        kind: "bank-confirm",
        day: friday,
        habitId: "habit.self-check",
        slot: 1,
        decision: "confirmed",
      }),
    /BANK_SELF_CHECK_OVERLAP/,
  );
  assert.throws(
    () =>
      send({
        kind: "bank-extra",
        day: friday,
        typeId: "extra.help",
        description: "检查一道题 并订正",
      }),
    /BANK_EXTRA_DUPLICATE/,
  );
  send({
    kind: "bank-extra",
    day: friday,
    typeId: "extra.try",
    description: "用另一种纸桥折法",
  });
  send({ kind: "bank-extra-review", id, approve: true });
  assert.equal(balance, 3);
  send({
    kind: "bank-extra",
    day: friday,
    typeId: "extra.art",
    description: "画一幅合成画",
  });
  assert.throws(
    () => send({ kind: "bank-extra-review", id, approve: true }),
    /BANK_EXTRA_LIMIT/,
  );
  send({
    kind: "bank-extra",
    day: friday,
    typeId: "extra.project",
    description: "完成合成小项目",
  });
  send({ kind: "bank-extra-review", id, approve: true });
  assert.equal(balance, 8);
  send({
    kind: "bank-extra",
    day: friday,
    typeId: "extra.ai",
    description: "另一合成构思",
  });
  const ai = id;
  assert.throws(
    () => send({ kind: "bank-extra-review", id: ai, approve: true, points: 6 }),
    /BANK_MILESTONE_RANGE/,
  );
  send({ kind: "bank-extra-review", id: ai, approve: true, points: 5 });
  assert.equal(balance, 13);
});
test("unified durable wallet: permissions, stale revision, receipt, evidence dedup, insufficient correction and encrypted restore", async () => {
  const f = await fixture();
  try {
    let clock = Date.parse("2026-12-18T03:00:00Z");
    const g = new PrivateGrowth(f.records, () => clock);
    const view = () => g.view(f.parent, f.learnerId);
    const command = (action: object, requestId = randomUUID()) => ({
      requestId,
      expectedRevision: view().state.revision,
      ...action,
    });
    const parent = (action: object) =>
      g.dispatch(f.parent, f.learnerId, command(action));
    const child = (action: object) =>
      g.dispatch(f.child, f.learnerId, command(action));
    assert.throws(
      () => child({ kind: "bank-enable", policy: defaultPolicy() }),
      /ROLE_FORBIDDEN/,
    );
    const locked = new PrivateGrowth(f.records, () => clock, false);
    assert.throws(
      () =>
        locked.dispatch(
          f.parent,
          f.learnerId,
          command({ kind: "bank-enable", policy: defaultPolicy() }),
        ),
      /BANK_ACTIVATION_REVIEW_REQUIRED/,
    );
    parent({ kind: "enable" });
    f.store.transaction(() =>
      g.learn(
        f.learnerId,
        "math",
        "pre-bank-1",
        true,
        randomUUID(),
        "合成数学",
      ),
    );
    assert.equal(view().state.balance, 2);
    parent({ kind: "bank-enable", policy: defaultPolicy() });
    assert.equal(view().state.balance, 2);
    assert.ok(view().state.bank);
    assert.throws(
      () =>
        parent({
          kind: "bank-confirm",
          day: friday,
          habitId: "habit.math",
          slot: 1,
          decision: "confirmed",
        }),
      /BANK_LEGACY_OVERLAP/,
    );
    clock += 86400000;
    const task = { day: saturday, habitId: "habit.math", slot: 1 };
    assert.equal(
      f.store.transaction(() =>
        g.learn(
          f.learnerId,
          "math",
          "after-bank-1",
          true,
          randomUUID(),
          "合成数学",
        ),
      ),
      0,
    );
    assert.equal(
      f.store.transaction(() =>
        g.learn(
          f.learnerId,
          "math",
          "after-bank-1",
          true,
          randomUUID(),
          "合成数学",
        ),
      ),
      0,
    );
    assert.deepEqual(view().bankEvidence, [
      { day: saturday, source: "math", count: 1 },
    ]);
    assert.deepEqual(g.view(f.child, f.learnerId).bankEvidence, []);
    child({
      kind: "bank-claim",
      ...task,
      skip: false,
      autonomy: "independent",
      note: "合成订正",
    });
    const approve = command({
      kind: "bank-confirm",
      ...task,
      decision: "confirmed",
    });
    assert.throws(
      () => g.dispatch(f.child, f.learnerId, approve),
      /ROLE_FORBIDDEN/,
    );
    assert.throws(
      () => g.dispatch(f.parent, f.learnerId, { ...approve, points: 999 }),
      /unrecognized_keys/,
    );
    f.store.db.exec(
      "CREATE TEMP TRIGGER bank_injected_failure BEFORE INSERT ON private_events WHEN NEW.module_id='growth' BEGIN SELECT RAISE(ABORT,'BANK_INJECTED_FAILURE'); END",
    );
    assert.throws(
      () => g.dispatch(f.parent, f.learnerId, approve),
      /BANK_INJECTED_FAILURE/,
    );
    f.store.db.exec("DROP TRIGGER bank_injected_failure");
    assert.equal(view().state.balance, 2);
    assert.equal(
      view().state.bank?.tasks[saturday + "/habit.math/1"].status,
      "pending",
    );
    g.dispatch(f.parent, f.learnerId, approve);
    const replay = g.dispatch(f.parent, f.learnerId, approve);
    assert.equal(replay.state.balance, 4);
    assert.equal(view().state.balance, 4);
    assert.throws(
      () =>
        g.dispatch(f.parent, f.learnerId, {
          ...approve,
          requestId: randomUUID(),
        }),
      /STALE_REVISION/,
    );
    assert.throws(
      () => parent({ kind: "bank-confirm", ...task, decision: "confirmed" }),
      /BANK_TASK_SETTLED/,
    );
    child({ kind: "buy", treatId: "cookie" });
    assert.equal(view().state.balance, 0);
    parent({ kind: "reverse", id: approve.requestId, reason: "合成误录" });
    assert.equal(view().state.balance, 0);
    assert.equal(view().state.bank?.corrections[approve.requestId], "合成误录");
    for (const slot of [1, 2])
      parent({
        kind: "bank-confirm",
        day: saturday,
        habitId: "habit.threading",
        slot,
        decision: "confirmed",
      });
    parent({ kind: "reverse", id: approve.requestId, reason: "合成重试更正" });
    assert.equal(view().state.balance, 0);
    assert.equal(
      view().state.bank?.tasks[saturday + "/habit.math/1"].status,
      "reversed",
    );
    assert.equal(Object.keys(view().state.bank!.corrections).length, 0);
    assert.throws(
      () =>
        parent({ kind: "reverse", id: approve.requestId, reason: "重复更正" }),
      /GROWTH_REVERSAL_UNAVAILABLE/,
    );
    const ledger = g.ledger(f.parent, f.learnerId).entries;
    assert.equal(
      ledger.find((x) => x.id === approve.requestId)?.reversed,
      true,
    );
    assert.equal(
      ledger.find((x) => x.id === approve.requestId)?.balanceAfter,
      4,
    );
    const facts = f.store.db
      .prepare("SELECT fact FROM private_events WHERE module_id='growth'")
      .all()
      .map((x) => JSON.parse(String(x.fact)));
    assert.ok(facts.every((x) => !x.state.bank));
    assert.ok(facts.some((x) => x.bankPatch?.tasks));
    const receipts = f.store.db
      .prepare("SELECT response FROM private_receipts")
      .all()
      .map((x) => JSON.parse(String(x.response)));
    assert.ok(receipts.every((x) => !x.state?.bank));
    const projected = f.store.db
      .prepare(
        "SELECT payload FROM private_subject_state WHERE subject_id='growth-bank'",
      )
      .get();
    assert.deepEqual(JSON.parse(String(projected!.payload)), view().state.bank);
    const replayed: Record<string, any> = {
      versions: [],
      dayOverrides: {},
      tasks: {},
      extras: {},
      redemptions: {},
      base: {},
      corrections: {},
    };
    for (const fact of facts) {
      const patch = fact.bankPatch;
      if (!patch) continue;
      if (patch.start) replayed.start = patch.start;
      if (patch.versions) replayed.versions.push(...patch.versions);
      for (const key of [
        "dayOverrides",
        "tasks",
        "extras",
        "redemptions",
        "base",
        "corrections",
      ]) {
        for (const [k, v] of Object.entries(patch[key] ?? {})) {
          if (v === null) delete replayed[key][k];
          else replayed[key][k] = v;
        }
      }
    }
    assert.deepEqual(replayed, view().state.bank);
    const saved = await snapshotArchive(f.store, PASSWORD);
    const restoreDir = join(f.root, "bank-restored");
    await restoreArchive(saved, restoreDir, PASSWORD, true);
    const restored = new RecordsDatabase(restoreDir, true);
    try {
      const records = new PrivateRecords(restored),
        login = await records.access.login(
          "synthetic-parent",
          PASSWORD,
          "bank-restore",
        ),
        session = records.access.session(login.cookie);
      const restoredGrowth = new PrivateGrowth(records, () => clock);
      assert.deepEqual(
        restoredGrowth.view(session, f.learnerId).state,
        view().state,
      );
    } finally {
      restored.close();
    }
  } finally {
    f.close();
  }
});

test("game calendar overrides holiday, previous week usage survives forward limit changes", () => {
  const p = defaultPolicy();
  p.gameCalendar[monday] = true;
  let bank = startBank(friday, p),
    balance = 200,
    id = "";
  const send = (c: BankCommand, today = friday) => {
    id = randomUUID();
    const r = applyBank(bank, c, {
      today,
      role: "parent",
      balance,
      requestId: id,
    });
    bank = r.bank;
    balance += r.effect.delta;
  };
  send({ kind: "bank-redeem", productId: "game", quantity: 5 });
  send({
    kind: "bank-redemption-review",
    id,
    decision: "approved",
    reason: "",
  });
  const next = structuredClone(p);
  next.weeklyMinutes = 5;
  send({ kind: "bank-policy", effective: saturday, policy: next });
  assert.equal(gameAvailability(bank, saturday, balance).available, 0);
  assert.equal(gameAvailability(bank, monday, balance).available, 5);
  const old = structuredClone(next);
  old.gameCalendar[friday] = false;
  assert.throws(
    () => send({ kind: "bank-policy", effective: monday, policy: old }),
    /BANK_PAST_CALENDAR/,
  );
});
