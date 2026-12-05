import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, realpathSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { startFamily } from "../../apps/family/server.ts";
import { fixture } from "../english/fixture.ts";
process.env.NODE_ENV = "test";
test("English private HTTP requires device, learner scope, same origin and CSRF; parent cannot impersonate a child", async () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "klh-english-http-"))),
    words = await fixture();
  const app = await startFamily({
    directory: join(root, "records"),
    synthetic: true,
    englishContent: words.content,
  });
  try {
    const ids = await app.records.access.setup(
        "synthetic-parent",
        "Synthetic test HTTP parent phrase!",
        "合成学习者",
      ),
      parent = await app.records.access.login(
        "synthetic-parent",
        "Synthetic test HTTP parent phrase!",
        "synthetic",
      ),
      p = app.records.access.session(parent.cookie),
      child = app.records.access.enroll(p, ids.learnerId);
    const url =
        app.origin + "/private-api/v1/learners/" + ids.learnerId + "/english",
      headers = {
        cookie: "klh-dev-device=" + child.cookie,
        "content-type": "application/json",
        origin: app.origin,
        "x-csrf-token": child.csrf,
      };
    assert.equal((await fetch(url + "/state")).status, 401);
    const body = JSON.stringify({
      requestId: randomUUID(),
      expectedRevision: 0,
      input: {
        action: "start",
        groupId: "synthetic-group",
        mode: "full",
        wordIds: ["synthetic-candy"],
      },
    });
    assert.equal(
      (
        await fetch(url + "/commands", {
          method: "POST",
          headers: { ...headers, origin: "https://untrusted.invalid" },
          body,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(url + "/commands", {
          method: "POST",
          headers: { ...headers, "x-csrf-token": "invalid" },
          body,
        })
      ).status,
      403,
    );
    assert.equal(
      (
        await fetch(url.replace(ids.learnerId, randomUUID()) + "/state", {
          headers,
        })
      ).status,
      404,
    );
    assert.equal(
      (
        await fetch(url + "/commands", {
          method: "POST",
          headers: {
            ...headers,
            cookie: "klh-dev-parent=" + parent.cookie,
            "x-klh-role": "parent",
            "x-csrf-token": parent.csrf,
          },
          body,
        })
      ).status,
      403,
    );
    const r = await fetch(url + "/commands", { method: "POST", headers, body });
    assert.equal(r.status, 200);
    const { result, state } = await r.json();
    assert.equal(state.attemptCount, 0);
    const fake = {
      requestId: randomUUID(),
      expectedRevision: 1,
      input: {
        action: "answer",
        sessionId: result.sessionId,
        taskId: result.taskId,
        answer: "wrong",
        correct: true,
      },
    };
    assert.equal(
      (
        await fetch(url + "/commands", {
          method: "POST",
          headers,
          body: JSON.stringify(fake),
        })
      ).status,
      422,
    );
    const view = await (await fetch(url + "/state", { headers })).json();
    assert.equal(view.sourceRevision, 1);
    assert.equal(view.attemptCount, 0);
    assert(!JSON.stringify(view).includes('"tasks"'));
    assert(!JSON.stringify(view).includes('"wordId"'));
    await assert.rejects(
      startFamily({
        directory: join(root, "forbidden"),
        synthetic: false,
        deploymentAuthorized: true,
        englishContent: words.content,
      }),
      /SYNTHETIC_CONTENT_ONLY/,
    );
  } finally {
    await app.close();
    words.cleanup();
    rmSync(root, { recursive: true, force: true });
  }
});
