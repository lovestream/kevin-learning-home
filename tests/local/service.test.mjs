import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  config,
  assertOwnedConfig,
  plistXML,
  healthy,
  LABEL,
  switchLocalMode,
} from "../../scripts/local/service.mjs";
import {
  sealFamilyBuild,
  verifyFamilyBuild,
} from "../../scripts/local/family-release.ts";

test("agent owns only its exact checkout and executable; no database or NAS configuration", () => {
  const c = config("/tmp/Family & Kevin", "/local/node");
  assert.equal(c.Label, LABEL);
  assert.deepEqual(c.ProgramArguments, [
    "/local/node",
    "/tmp/Family & Kevin/apps/preview/server.ts",
  ]);
  assert.equal(c.EnvironmentVariables.KLH_PREVIEW_PORT, "38444");
  assert.doesNotThrow(() => assertOwnedConfig(c, structuredClone(c)));
  const reordered = {
    ...c,
    EnvironmentVariables: Object.fromEntries(
      Object.entries(c.EnvironmentVariables).reverse(),
    ),
  };
  assert.doesNotThrow(() => assertOwnedConfig(reordered, c));
  for (const key of [
    "ProgramArguments",
    "WorkingDirectory",
    "EnvironmentVariables",
  ]) {
    const foreign = {
      ...c,
      [key]:
        key === "ProgramArguments" ? ["/other/node", "other.ts"] : "foreign",
    };
    assert.throws(() => assertOwnedConfig(foreign, c), /不一致/);
  }
  assert(!JSON.stringify(c).match(/192\.168|sqlite|DATABASE|TOKEN|password/i));
});
test("plist encodes Unicode, spaces and metacharacters without shell interpolation", () => {
  const xml = plistXML(config('/tmp/学习 & <Kevin> "math"', "/tmp/node"));
  assert(xml.includes("学习 &amp; &lt;Kevin&gt; &quot;math&quot;"));
  assert(xml.includes("<false/>"));
  assert(xml.includes("<integer>10</integer>"));
});
test("readiness requires exact build, complete math and English, anonymous local boundary", () => {
  const r = {
    buildSha: "abc",
    contentOnly: true,
    database: false,
    lessons: 70,
    practiceTasks: 849,
    english: { cards: 6631, groups: 665, media: 1861 },
    storage: "page-memory-only",
  };
  assert(healthy(r, "abc"));
  for (const changes of [
    { buildSha: "old" },
    { database: true },
    { english: null },
    { lessons: 69 },
    { practiceTasks: 848 },
    { storage: "persistent" },
  ]) {
    assert(!healthy({ ...r, ...changes }, "abc"));
  }
  assert(!healthy(null, "abc"));
  const ready = {
    ready: true,
    configured: true,
    synthetic: false,
    storage: "private-durable",
    buildSha: "abc",
  };
  assert(healthy(r, "abc", ready));
  assert(!healthy(r, "abc", { ...ready, configured: false }));
  assert(!healthy(r, "abc", { ...ready, synthetic: true }));
  assert(!healthy(r, "abc", { ...ready, buildSha: "old" }));
});

test("family uses the existing label and a fixed local entry point", () => {
  const preview = config("/tmp/Kevin", "/test/node");
  const family = config("/tmp/Kevin", "/test/node", "family");
  assert.equal(preview.Label, family.Label);
  assert.deepEqual(family.ProgramArguments, [
    "/test/node",
    "/tmp/Kevin/scripts/local/family.ts",
    "serve-local",
  ]);
  assert.throws(
    () =>
      assertOwnedConfig(
        {
          ...family,
          ProgramArguments: [...family.ProgramArguments, "--other-db"],
        },
        family,
      ),
    /不一致/,
  );
  assert.throws(() => assertOwnedConfig(family, preview), /不一致/);
});

test("failed family switch restores the previously running preview once", async () => {
  const actions = [];
  let mode = "preview";
  const operations = {
    stop: () => actions.push("stop " + mode),
    write: (target) => {
      mode = target;
      actions.push("write " + target);
    },
    restore: (target) => {
      mode = target;
      actions.push("restore " + target);
    },
    start: () => {
      actions.push("start " + mode);
      if (mode === "family") throw Error("readiness error");
      return mode;
    },
  };
  await assert.rejects(
    switchLocalMode(
      { mode: "preview", loaded: true, running: true },
      "family",
      operations,
    ),
    /已恢复之前的本机配置/,
  );
  assert.deepEqual(actions, [
    "stop preview",
    "write family",
    "start family",
    "stop family",
    "restore preview",
    "start preview",
  ]);
  actions.length = 0;
  assert.equal(
    await switchLocalMode(
      { mode: "preview", loaded: true, running: true },
      "preview",
      operations,
    ),
    "preview",
  );
  assert.deepEqual(actions, ["start preview"]);
});

test("family release detects changed assets, mismatched SHA and broken entry references", () => {
  const root = mkdtempSync(join(tmpdir(), "kel-family-release-")),
    dist = join(root, "apps/family/dist");
  try {
    mkdirSync(join(dist, "family-assets"), { recursive: true });
    writeFileSync(
      join(dist, "index.html"),
      '<script src="/family-assets/test.js"></script><link href="/family-assets/test.css">',
    );
    writeFileSync(join(dist, "family-assets/test.js"), "export {}");
    writeFileSync(join(dist, "family-assets/test.css"), "html{}");
    sealFamilyBuild(root, "a".repeat(40));
    verifyFamilyBuild(root, "a".repeat(40));
    assert.throws(() => verifyFamilyBuild(root, "b".repeat(40)), /版本不一致/);
    writeFileSync(
      join(dist, "family-assets/test.js"),
      "export const changed = true",
    );
    assert.throws(() => verifyFamilyBuild(root, "a".repeat(40)), /已经变动/);
    writeFileSync(
      join(dist, "index.html"),
      '<script src="/family-assets/other.js"></script><link href="/family-assets/test.css">',
    );
    assert.throws(() => sealFamilyBuild(root, "a".repeat(40)), /入口资源无效/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
