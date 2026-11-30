import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  buildWorldSearch,
  compileWorld,
} from "../../packages/world/catalog.ts";
import {
  readWorldRelease,
  publishWorldRelease,
  activateWorldRelease,
} from "../../packages/world/release.ts";
import {
  budgetResult,
  gameScores,
  respond,
  worldPath,
} from "../../packages/world/rules.ts";
import type { Edition } from "../../packages/world/schema.ts";

const root = new URL("../../content/world/", import.meta.url);
const seed = JSON.parse(readFileSync(new URL("seed.json", root), "utf8"));
const snapshot: Edition = JSON.parse(
  readFileSync(new URL("releases/1.0.0.json", root), "utf8"),
).edition;
const load = () => structuredClone(snapshot);
const wcId = (n: number) => "WC-" + String(n).padStart(4, "0");

test("frozen framework and reviewed trial catalog use different release boundaries", () => {
  const catalog = readWorldRelease(fileURLToPath(root));
  assert.equal(seed.concepts.length, 72);
  assert.deepEqual(
    seed.concepts.map(({ id }: { id: string }) => id),
    Array.from({ length: 72 }, (_, i) => wcId(i + 1)),
  );
  assert.equal(catalog.domains.length, 12);
  assert.equal(catalog.lessons.length, 8);
  assert.equal(
    new Set(catalog.lessons.map((lesson) => lesson.interaction.engine)).size,
    6,
  );
  assert.deepEqual(
    catalog.lessons.map(({ id }) => id),
    buildWorldSearch(catalog).map(({ id }) => id),
  );
  assert.ok(!JSON.stringify(catalog).includes(seed.note));
  assert.deepEqual(compileWorld(seed, snapshot), catalog);
});

test("unpublished, withdrawn and reserved material never enters the public catalog or search", () => {
  const edition = load();
  edition.lessons.push({
    ...edition.lessons[0],
    id: "hidden-work",
    title: "独特私有草稿",
    status: "draft",
  });
  edition.lessons[1].status = "withdrawn";
  edition.relations.push({ from: wcId(73), to: wcId(1), type: "related" });
  edition.concepts.push({
    ...edition.concepts[0],
    id: wcId(73),
    title: "尚无课程的原理",
  });
  const catalog = compileWorld(seed, edition);
  const publicText = JSON.stringify([catalog, buildWorldSearch(catalog)]);
  for (const absent of [
    "hidden-work",
    "独特私有草稿",
    "trust-the-clock",
    wcId(73),
    "尚无课程的原理",
  ])
    assert.ok(!publicText.includes(absent));
});

test("rejects ambiguous configs, unknown engines, paths and cyclic prerequisite graphs", () => {
  const duplicate = load();
  duplicate.lessons.push(duplicate.lessons[0]);
  assert.throws(() => compileWorld(seed, duplicate), /Duplicate/);
  const broken = load();
  broken.concepts[0].domainIds.push("missing");
  assert.throws(() => compileWorld(seed, broken), /membership/);
  const cycle = load();
  cycle.relations.push({ from: wcId(64), to: wcId(13), type: "prerequisite" });
  assert.throws(() => compileWorld(seed, cycle), /cycle/);
  const unsafe = load();
  unsafe.lessons[0].story = "<script>";
  assert.throws(() => compileWorld(seed, unsafe), /plain text/);
  assert.throws(() =>
    compileWorld(seed, {
      ...snapshot,
      lessons: [{ ...snapshot.lessons[0], art: "../../other" }],
    }),
  );
  assert.throws(() =>
    compileWorld(seed, {
      ...snapshot,
      lessons: [{ ...snapshot.lessons[0], interaction: { engine: "unknown" } }],
    }),
  );
  assert.throws(() => readWorldRelease(fileURLToPath(root), "../../seed"));
});

test("13th domain, 73rd principle, movement and redirects require only content", () => {
  const edition = load();
  edition.domains.push({
    ...edition.domains[0],
    id: "observation-lab",
    order: 1,
    aliases: ["old-lab"],
  });
  edition.concepts.push({
    ...edition.concepts[0],
    id: wcId(73),
    domainIds: ["observation-lab", "growth"],
  });
  edition.lessons.push({
    ...edition.lessons[0],
    id: "observe-more",
    conceptId: wcId(73),
    ages: [12, 16],
  });
  edition.concepts[0].domainIds = ["relationships", "observation-lab"];
  edition.domains = edition.domains.filter(({ id }) => id !== "human-nature");
  edition.redirects.push(
    { from: "human-nature", to: "relationships" },
    { from: "retired-domain", to: null },
  );
  const catalog = compileWorld(seed, edition);
  assert.equal(catalog.redirects["old-lab"], "observation-lab");
  assert.equal(catalog.redirects["human-nature"], "relationships");
  assert.equal(catalog.redirects["retired-domain"], null);
  assert.equal(catalog.lessons[0].id, snapshot.lessons[0].id);
  assert.equal(catalog.concepts.at(-1)?.id, wcId(73));
  edition.domains.push({
    ...edition.domains[0],
    id: "another-district",
    order: 99,
  });
  assert.equal(compileWorld(seed, edition).domains.length, 13);
});

test("30 domains, 300 concepts and 500 lessons compile and index without new components", () => {
  const edition = load();
  const template = edition.lessons[0];
  for (let index = edition.domains.length; index < 30; index++) {
    edition.domains.push({
      ...edition.domains[0],
      id: "district-" + index,
      order: index + 1,
    });
  }
  for (let index = 1; edition.concepts.length < 300; index++) {
    if (edition.concepts.some((concept) => concept.id === wcId(index)))
      continue;
    edition.concepts.push({
      ...edition.concepts[0],
      id: wcId(index),
      domainIds: [edition.domains[index % 30].id],
    });
  }
  for (let index = edition.lessons.length; index < 500; index++) {
    edition.lessons.push({
      ...template,
      id: "trial-" + index,
      conceptId: edition.concepts[index % 300].id,
    });
  }
  const catalog = compileWorld(seed, edition);
  assert.deepEqual(
    [
      catalog.domains.length,
      catalog.concepts.length,
      catalog.lessons.length,
      buildWorldSearch(catalog).length,
    ],
    [30, 300, 500, 500],
  );
});

test("budget conserves the total; opportunity cost is one best alternative", () => {
  const items = [
    { cost: 60, preference: 3 },
    { cost: 70, preference: 2 },
    { cost: 0, preference: 1 },
  ];
  for (let choice = 0; choice < items.length; choice++) {
    const result = budgetResult(100, items, choice);
    assert.equal(result.spent + result.saved, 100);
    assert.equal(result.alternative, choice === 0 ? 1 : 0);
  }
  assert.deepEqual(budgetResult(10, items, 0), {
    spent: 0,
    saved: 10,
    alternative: null,
  });
  assert.deepEqual(budgetResult(100, items, -1), {
    spent: 0,
    saved: 100,
    alternative: null,
  });
});

test("attempt retries retain first response and invalid transitions are ignored", () => {
  const first = respond({ first: null, latest: null }, 0, 2);
  assert.deepEqual(respond(first, 1, 2), { first: 0, latest: 1 });
  assert.strictEqual(respond(first, 5, 2), first);
  assert.strictEqual(respond(first, 0.5, 2), first);
});

test("World routes retain the old alias and never match unrelated paths", () => {
  for (const route of [
    "/world",
    "/world/",
    "/subjects/world",
    "/world/discoveries",
    "/world/domains/rules",
    "/world/lessons/share-the-court",
    "/world/concepts/WC-0046",
  ])
    assert.ok(worldPath(route), route);
  for (const route of [
    "/words",
    "/world-admin",
    "/world/domains",
    "/world/lessons/example/extra",
    "/world/lessons/%2e%2e",
  ])
    assert.ok(!worldPath(route), route);
});

test("release failure leaves the old pointer and rollback recovers the original build input", () => {
  const local = mkdtempSync(join(tmpdir(), "klh-world-release-"));
  try {
    writeFileSync(
      join(local, "seed.json"),
      readFileSync(new URL("seed.json", root)),
    );
    publishWorldRelease(local, snapshot);
    const invalid = {
      ...snapshot,
      edition: "2.0.0",
      lessons: [...snapshot.lessons, snapshot.lessons[0]],
    };
    assert.throws(() => publishWorldRelease(local, invalid), /Duplicate/);
    assert.equal(readWorldRelease(local).edition, "1.0.0");
    const next = load();
    next.edition = "1.1.0";
    next.lessons[0].status = "withdrawn";
    publishWorldRelease(local, next);
    assert.equal(readWorldRelease(local).lessons.length, 7);
    assert.throws(() => publishWorldRelease(local, next), /EEXIST/);
    assert.throws(() => activateWorldRelease(local, "99.0.0"));
    assert.deepEqual(
      activateWorldRelease(local, "1.0.0"),
      compileWorld(seed, snapshot),
    );
    assert.equal(readWorldRelease(local).edition, "1.0.0");
  } finally {
    rmSync(local, { recursive: true, force: true });
  }
});

test("the single prize stays fixed; qualification rules credit each team separately", () => {
  assert.deepEqual(gameScores({ kind: "winner", winner: 1, prize: 3 }), {
    points: [0, 3],
    total: 3,
  });
  assert.deepEqual(
    gameScores({ kind: "qualify", qualified: [true, true], prize: 3 }),
    { points: [3, 3], total: 6 },
  );
  assert.deepEqual(
    gameScores({ kind: "qualify", qualified: [false, false], prize: 3 }),
    { points: [0, 0], total: 0 },
  );
});
