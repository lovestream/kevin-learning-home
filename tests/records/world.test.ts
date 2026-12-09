import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { RecordsDatabase } from "../../packages/records/database.ts";
import { PrivateRecords } from "../../packages/records/service.ts";
import { PrivateWorld } from "../../packages/records/world.ts";
import {
  restoreArchive,
  snapshotArchive,
} from "../../packages/records/checkpoint.ts";
import { readWorldRelease } from "../../packages/world/release.ts";
import type { WorldCommand } from "../../packages/world/record.ts";
import { fixture, PASSWORD } from "./helpers.ts";

test("world attempt CAS, idempotency, preserved first choice, and encrypted restore", async () => {
  const f = await fixture();
  try {
    const catalog = readWorldRelease("content/world");
    const lesson = catalog.lessons.find(({ id }) => id === "trust-the-clock")!;
    const world = new PrivateWorld(f.records, catalog);
    const command: WorldCommand = {
      requestId: randomUUID(),
      attemptId: randomUUID(),
      expectedRevision: 0,
      lessonId: lesson.id,
      contentVersion: lesson.contentVersion,
      actions: [
        { kind: "activity-choice", index: 0 },
        { kind: "activity-choice", index: 1 },
      ],
    };
    assert.throws(
      () => world.save(f.parent, f.learnerId, command),
      /ROLE_FORBIDDEN/,
    );
    assert.throws(
      () => world.list(f.child, randomUUID()),
      /NOT_FOUND|FORBIDDEN/,
    );
    const first = world.save(f.child, f.learnerId, command);
    assert.equal(first.firstChoice, 0);
    assert.deepEqual(world.save(f.child, f.learnerId, command), first);
    assert.throws(
      () =>
        world.save(f.child, f.learnerId, {
          ...command,
          actions: [{ kind: "activity-choice", index: 1 }],
        }),
      /IDEMPOTENCY_CONFLICT/,
    );
    const retry = {
      ...command,
      requestId: randomUUID(),
      actions: [
        { kind: "transfer-choice", index: 1 },
        { kind: "reflection", text: "先问清约定。" },
      ],
    };
    assert.throws(
      () => world.save(f.child, f.learnerId, retry),
      /STALE_REVISION/,
    );
    assert.throws(
      () =>
        world.save(f.child, f.learnerId, {
          ...retry,
          expectedRevision: 1,
          contentVersion: "99.0.0",
        }),
      /WORLD_LESSON_VERSION_UNAVAILABLE/,
    );
    assert.throws(
      () =>
        world.save(f.child, f.learnerId, {
          ...retry,
          expectedRevision: 1,
          actions: [{ kind: "transfer-choice", index: 7 }],
        }),
      /WORLD_ACTION_INVALID/,
    );
    const next = world.save(f.child, f.learnerId, {
      ...retry,
      expectedRevision: 1,
    });
    assert.equal(next.firstChoice, 0);
    assert.equal(next.firstTransferChoice, 1);
    assert.equal(world.list(f.parent, f.learnerId).length, 2);
    const backup = await snapshotArchive(f.store, PASSWORD);
    const destination = join(f.root, "restored-world");
    await restoreArchive(backup, destination, PASSWORD, true);
    const restored = new RecordsDatabase(destination, true);
    try {
      const records = new PrivateRecords(restored);
      const issued = await records.access.login(
        "synthetic-parent",
        PASSWORD,
        "restore",
      );
      const session = records.access.session(issued.cookie);
      const observations = new PrivateWorld(records, catalog).list(
        session,
        f.learnerId,
      );
      assert.equal(observations[0].firstChoice, 0);
      assert.equal(observations[0].descriptions.at(-1), "先问清约定。");
    } finally {
      restored.close();
    }
  } finally {
    f.close();
  }
});
