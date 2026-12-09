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
  readWorldArchive,
  worldInputsDigest,
  publishWorldRelease,
  inspectWorldEdition,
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
  const catalog = readWorldRelease(fileURLToPath(root), "1.0.0");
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

test("every frozen principle has exactly one published foundational class in the current release", () => {
  const catalog = readWorldRelease(fileURLToPath(root));
  const ids = seed.concepts.map((concept: { id: string }) => concept.id).sort();
  assert.deepEqual(catalog.concepts.map((concept) => concept.id).sort(), ids);
  assert.deepEqual(
    catalog.lessons.map((lesson) => lesson.conceptId).sort(),
    ids,
  );
  assert.ok(
    catalog.lessons.every(
      (lesson) =>
        lesson.ages[0] <= 8 &&
        lesson.ages[1] >= 10 &&
        lesson.reflection &&
        lesson.blocks.includes("idea"),
    ),
  );
  assert.equal(
    new Set(catalog.lessons.map((lesson) => lesson.story)).size,
    ids.length,
  );
  assert.equal(
    new Set(catalog.lessons.map((lesson) => lesson.transfer.story)).size,
    ids.length,
  );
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
    const originalDigest = worldInputsDigest(local);
    const next = load();
    next.edition = "1.1.0";
    const invalidRevision = load();
    invalidRevision.edition = "1.1.0";
    invalidRevision.lessons[0].title = "旧版本不能覆盖的改稿";
    assert.throws(
      () => inspectWorldEdition(local, invalidRevision),
      /WORLD_LESSON_VERSION_REQUIRED/,
    );
    invalidRevision.lessons[0].contentVersion = "1.0.1";
    assert.deepEqual(
      inspectWorldEdition(local, invalidRevision).changes.updated,
      [invalidRevision.lessons[0].id],
    );
    const revisedPrinciple = load();
    revisedPrinciple.edition = "1.1.0";
    const concept = revisedPrinciple.concepts.find(
      ({ id }) => id === revisedPrinciple.lessons[0].conceptId,
    )!;
    concept.principle = "修改了课堂会展示的原理。";
    assert.throws(
      () => inspectWorldEdition(local, revisedPrinciple),
      /WORLD_PUBLISHED_VERSION_IMMUTABLE/,
    );
    revisedPrinciple.lessons[0].contentVersion = "1.0.1";
    assert.equal(
      inspectWorldEdition(local, revisedPrinciple).changes.updated.length,
      1,
    );
    next.lessons[0].status = "withdrawn";
    assert.deepEqual(inspectWorldEdition(local, next).changes.removed, [
      next.lessons[0].id,
    ]);
    publishWorldRelease(local, next);
    assert.equal(readWorldRelease(local).lessons.length, 7);
    assert.notEqual(worldInputsDigest(local), originalDigest);
    const [original] = snapshot.lessons;
    const key = original.id + "/" + original.contentVersion;
    assert.equal(readWorldArchive(local)[key].lesson.title, original.title);
    const newer = load();
    newer.edition = "1.2.0";
    newer.lessons[0].contentVersion = "1.0.1";
    newer.lessons[0].title = "这节课的新版本";
    publishWorldRelease(local, newer);
    assert.equal(readWorldArchive(local)[key].lesson.title, original.title);
    activateWorldRelease(local, "1.0.0");
    const reused = structuredClone(newer);
    reused.edition = "1.3.0";
    reused.lessons[0].title = "冲突的版本内容";
    assert.throws(
      () => publishWorldRelease(local, reused),
      /WORLD_PUBLISHED_VERSION_IMMUTABLE/,
    );
    activateWorldRelease(local, "1.1.0");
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

test("each engine accepts a second, distinct scenario and rejects its invalid boundary", () => {
  const edition = load();
  const [roles, scenario, expression, budget, rules, , information, practice] =
    edition.lessons.map(({ interaction }) => interaction);
  if (
    roles.engine !== "role-perspective" ||
    scenario.engine !== "scenario-choice" ||
    expression.engine !== "expression-negotiation" ||
    budget.engine !== "social-simulation" ||
    budget.model.mode !== "budget" ||
    rules.engine !== "social-simulation" ||
    rules.model.mode !== "rules" ||
    information.engine !== "information-detective" ||
    practice.engine !== "real-life-practice"
  )
    throw Error("Missing trial engine fixture");

  const variants: {
    interaction: Edition["lessons"][number]["interaction"];
    reject: (value: Record<string, unknown>) => void;
  }[] = [
    {
      interaction: {
        ...roles,
        scenes: roles.scenes.map((scene) => ({
          ...scene,
          roles: [
            ...scene.roles,
            { name: "等候的同学", view: "我想知道什么时候轮到我。" },
          ],
        })),
      },
      reject: (value) => {
        value.scenes = [];
      },
    },
    {
      interaction: {
        ...scenario,
        prompt: "在班级约演练的时间之前，你会怎样安排？",
        options: [
          { label: "先确认时间", feedback: "大家可以一起核对。" },
          { label: "每天临时猜", feedback: "临时安排可能撞到别的事。" },
        ],
      },
      reject: (value) => {
        value.options = [];
      },
    },
    {
      interaction: {
        ...expression,
        prompt: "向同桌提出一起画海报的请求",
        options: [
          {
            label: "我画标题，你想画图吗？",
            feedback: "给了一个清楚的提议。",
            otherView: "同桌也可以提出别的分法。",
          },
          {
            label: "你必须画图。",
            feedback: "可以问对方是否愿意。",
            otherView: "同桌也许还有别的计划。",
          },
        ],
      },
      reject: (value) => {
        value.options = [{ label: "来画图", feedback: "问问对方" }];
      },
    },
    {
      interaction: {
        ...budget,
        model: {
          mode: "budget",
          total: 20,
          items: [
            { name: "一种画纸", cost: 12, preference: 2 },
            { name: "计划去展览", cost: 18, preference: 3 },
            { name: "留到下次", cost: 0, preference: 1 },
          ],
        },
      },
      reject: (value) => {
        value.model = {
          mode: "budget",
          total: 2,
          items: budget.model.mode === "budget" ? budget.model.items : [],
        };
      },
    },
    {
      interaction: {
        ...rules,
        model: {
          ...rules.model,
          people: ["甲队", "乙队"],
          outcomes: [
            {
              name: "先到的获五分",
              rule: { kind: "winner", winner: 1, prize: 5 },
              reason: "只有乙队得五分。",
            },
            {
              name: "每队独立达标",
              rule: { kind: "qualify", qualified: [true, false], prize: 5 },
              reason: "这次只有甲队达标。",
            },
          ],
        },
      },
      reject: (value) => {
        value.model = { mode: "rules", people: ["甲队", "乙队"], outcomes: [] };
      },
    },
    {
      interaction: {
        ...information,
        prompt: "只看两张借书记录，哪一句站得住？",
        clue: "今天的书角比昨天开放得久。",
        observations: {
          headers: ["借书", "还书"],
          rows: [
            { label: "昨天", values: [5, 1] },
            { label: "今天", values: [10, 2] },
          ],
        },
      },
      reject: (value) => {
        value.clue = "";
      },
    },
    {
      interaction: {
        ...practice,
        prompt: "怎样观察自己能否把书摆得更好找？",
        options: [
          {
            label: "按主题摆",
            change: "同一批书，只改顺序。",
            record: "看看找书花多久。",
          },
          {
            label: "用标记分栏",
            change: "书和摆放顺序保持一样。",
            record: "试试同一本书找几步。",
          },
        ],
      },
      reject: (value) => {
        value.safety = "<button>开始</button>";
      },
    },
  ];
  for (const [index, { interaction, reject }] of variants.entries()) {
    const synthetic = load();
    const alternate = {
      ...synthetic.lessons[0],
      id: "engine-fixture-" + index,
      interaction,
    };
    synthetic.lessons.push(alternate);
    assert.deepEqual(
      compileWorld(seed, synthetic).lessons.at(-1)?.interaction,
      interaction,
    );
    reject(synthetic.lessons.at(-1)!.interaction);
    assert.throws(() => compileWorld(seed, synthetic));
  }
});
