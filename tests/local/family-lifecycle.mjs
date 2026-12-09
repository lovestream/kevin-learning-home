// Real macOS LaunchAgent lifecycle with an isolated synthetic archive and label.
// The everyday service, its port and its data are never used by this fixture.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  realpathSync,
  rmSync,
  writeFileSync,
  readFileSync,
} from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setTimeout as delay } from "node:timers/promises";
import { startFamily } from "../../apps/family/server.ts";
import { EnglishContent } from "../../packages/english/content.ts";
import { RecordsDatabase } from "../../packages/records/database.ts";
import { PrivateRecords } from "../../packages/records/service.ts";
import { fixture as wordsFixture } from "../english/fixture.ts";
import { config, plistXML } from "../../scripts/local/service.mjs";

process.env.NODE_ENV = "test";
const root = fileURLToPath(new URL("../..", import.meta.url));
const buildSha = JSON.parse(
  readFileSync(join(root, "apps/preview/dist/seal.json"), "utf8"),
).buildSha;
if (process.argv[2] === "--worker") {
  const [directory, fixture, port] = process.argv.slice(3);
  const app = await startFamily({
    root,
    directory,
    synthetic: true,
    port: Number(port),
    englishContent: new EnglishContent(fixture),
    requireConfigured: true,
    localBuildSha: buildSha,
  });
  process.once("SIGTERM", () => void app.close());
} else if (process.platform !== "darwin") {
  console.log("macOS lifecycle test skipped");
} else {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "klh-synthetic-agent-")));
  const fixture = await wordsFixture();
  const directory = join(tmp, "archive"),
    domain = "gui/" + process.getuid();
  const label = "com.lovestream.kevin-learning-home.synthetic-" + randomUUID();
  const key = domain + "/" + label,
    plist = join(tmp, "test.plist");
  const launch = (...args) =>
    execFileSync("/bin/launchctl", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
  let loaded = false;
  try {
    await assert.rejects(
      startFamily({
        root,
        directory,
        synthetic: true,
        englishContent: fixture.content,
        requireConfigured: true,
      }),
      /LOCAL_FAMILY_SETUP_REQUIRED/,
    );
    const store = new RecordsDatabase(directory, true);
    let child, learnerId;
    try {
      const records = new PrivateRecords(store);
      const password = "Synthetic lifecycle test only!";
      ({ learnerId } = await records.access.setup(
        "synthetic-parent",
        password,
        "模拟学习者",
      ));
      const parent = await records.access.login(
        "synthetic-parent",
        password,
        "synthetic",
      );
      child = records.access.enroll(
        records.access.session(parent.cookie),
        learnerId,
      );
    } finally {
      store.close();
    }
    const socket = createServer();
    await new Promise((resolve) => socket.listen(0, "127.0.0.1", resolve));
    const { port } = socket.address();
    await new Promise((resolve) => socket.close(resolve));
    assert.notEqual(port, 38444);
    assert.notEqual(port, 38445);
    const origin = "http://127.0.0.1:" + port;
    const cfg = {
      ...config(root, process.execPath, "family"),
      Label: label,
      ProgramArguments: [
        process.execPath,
        fileURLToPath(import.meta.url),
        "--worker",
        directory,
        fixture.directory,
        String(port),
      ],
      StandardOutPath: join(tmp, "out.log"),
      StandardErrorPath: join(tmp, "err.log"),
    };
    writeFileSync(plist, plistXML(cfg), { mode: 0o600 });
    const start = async () => {
      launch("enable", key);
      launch("bootstrap", domain, plist);
      loaded = true;
      for (let n = 0; n < 35; n++) {
        try {
          const r = await fetch(origin + "/health/ready", {
            signal: AbortSignal.timeout(1000),
          });
          if (r.ok) {
            assert.deepEqual(await r.json(), {
              ready: true,
              buildSha,
              storage: "private-durable",
              configured: true,
              synthetic: true,
            });
            const job = launch("print", key);
            const pid = Number(job.match(/\bpid = (\d+)/)?.[1]);
            assert(pid > 1);
            return pid;
          }
        } catch (e) {
          if (e.code === "ERR_ASSERTION") throw e;
        }
        await delay(300);
      }
      throw Error("合成家庭后台没有成功启动。");
    };
    const stop = async () => {
      launch("bootout", key);
      loaded = false;
      for (let n = 0; n < 30; n++) {
        try {
          await fetch(origin + "/health/ready", {
            signal: AbortSignal.timeout(200),
          });
        } catch {
          try {
            launch("print", key);
          } catch {
            return;
          }
        }
        await delay(100);
      }
      throw Error("合成后台仍在监听。");
    };
    const api = origin + "/private-api/v1/learners/" + learnerId + "/english";
    const headers = {
      cookie: "klh-dev-device=" + child.cookie,
      origin,
      "content-type": "application/json",
      "x-csrf-token": child.csrf,
    };
    const first = await start();
    assert.equal((await fetch(origin + "/subjects/english")).status, 200);
    assert.equal((await fetch(origin + "/subjects/math")).status, 200);
    assert.equal((await fetch(api + "/state")).status, 401);
    const result = await fetch(api + "/commands", {
      method: "POST",
      headers,
      body: JSON.stringify({
        requestId: randomUUID(),
        expectedRevision: 0,
        input: {
          action: "library-favorite",
          wordId: "synthetic-candy",
          saved: true,
        },
      }),
    });
    assert.equal(result.status, 200);
    assert.deepEqual((await result.json()).state.favoriteIds, [
      "synthetic-candy",
    ]);
    await stop();
    assert.notEqual(await start(), first);
    const state = await fetch(api + "/state", { headers });
    assert.equal(state.status, 200);
    assert.deepEqual((await state.json()).favoriteIds, ["synthetic-candy"]);
    await stop();
    console.log(
      "PASS: isolated macOS LaunchAgent, readiness, device authorization and SQLite survive background restart.",
    );
  } finally {
    if (loaded) launch("bootout", key);
    fixture.cleanup();
    rmSync(tmp, { recursive: true, force: true });
  }
}
