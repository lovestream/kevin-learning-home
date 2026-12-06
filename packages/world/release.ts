import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { compileWorld } from "./catalog.ts";
import { editionSchema, version } from "./schema.ts";

export const worldDigest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export function readWorldEdition(root: string, requested?: string) {
  const id = version.parse(
    requested ?? readFileSync(join(root, "current"), "utf8").trim(),
  );
  const seed = readFileSync(join(root, "seed.json"), "utf8");
  const envelope = JSON.parse(
    readFileSync(join(root, "releases", id + ".json"), "utf8"),
  );
  if (
    envelope.edition?.edition !== id ||
    envelope.digest !== worldDigest(JSON.stringify(envelope.edition)) ||
    envelope.seedDigest !== worldDigest(seed)
  )
    throw new Error("Invalid release digest: " + id);
  return editionSchema.parse(envelope.edition);
}

export function readWorldRelease(root: string, requested?: string) {
  return compileWorld(
    JSON.parse(readFileSync(join(root, "seed.json"), "utf8")),
    readWorldEdition(root, requested),
  );
}

export function worldEditionIds(root: string) {
  return readdirSync(join(root, "releases"), { withFileTypes: true })
    .filter((file) => file.isFile() && /^\d+\.\d+\.\d+\.json$/.test(file.name))
    .map((file) => file.name.slice(0, -5))
    .sort((a, b) => b.localeCompare(a, "en", { numeric: true }));
}

export function worldInputsDigest(root: string) {
  const files = [
    "current",
    "seed.json",
    ...worldEditionIds(root).map((id) => "releases/" + id + ".json"),
  ];
  return worldDigest(
    JSON.stringify(
      files.map((file) => [
        file,
        worldDigest(readFileSync(join(root, file), "utf8")),
      ]),
    ),
  );
}

export function readWorldArchive(root: string) {
  const current = readWorldRelease(root);
  const catalogs = [
    current,
    ...worldEditionIds(root)
      .filter((id) => id !== current.edition)
      .map((id) => readWorldRelease(root, id)),
  ];
  const archive = new Map<
    string,
    {
      lesson: (typeof current.lessons)[number];
      concept: (typeof current.concepts)[number];
      domain?: (typeof current.domains)[number];
    }
  >();
  const seen = new Set<string>();
  for (const catalog of catalogs) {
    const concepts = new Map(catalog.concepts.map((item) => [item.id, item]));
    const domains = new Map(catalog.domains.map((item) => [item.id, item]));
    for (const lesson of catalog.lessons) {
      const key = lesson.id + "/" + lesson.contentVersion;
      if (seen.has(key)) continue;
      seen.add(key);
      if (catalog === current) continue;
      const concept = concepts.get(lesson.conceptId)!;
      archive.set(key, {
        lesson,
        concept,
        domain: domains.get(concept.domainIds[0]),
      });
    }
  }
  return Object.fromEntries(archive);
}

export function inspectWorldEdition(root: string, input: unknown) {
  const current = readWorldEdition(root);
  const edition = editionSchema.parse(input);
  const catalog = compileWorld(
    JSON.parse(readFileSync(join(root, "seed.json"), "utf8")),
    edition,
  );
  const previous = new Map(
    current.lessons.map(({ status: _, ...lesson }) => [lesson.id, lesson]),
  );
  const updated = edition.lessons
    .filter(({ status: _, ...lesson }) => {
      const old = previous.get(lesson.id);
      if (
        !old ||
        worldDigest(JSON.stringify(old)) === worldDigest(JSON.stringify(lesson))
      )
        return false;
      if (old.contentVersion === lesson.contentVersion)
        throw Error("WORLD_LESSON_VERSION_REQUIRED " + lesson.id);
      return true;
    })
    .map(({ id }) => id);
  function publishedLessons(source: typeof edition) {
    const concepts = new Map(
      source.concepts.map((concept) => [concept.id, concept]),
    );
    return source.lessons.flatMap(({ status, ...lesson }) => {
      if (status !== "trial") return [];
      const concept = concepts.get(lesson.conceptId)!;
      const explanation = [
        concept.title,
        concept.principle,
        concept.boundary,
        concept.counterexample,
        concept.type,
      ];
      const digest = worldDigest(JSON.stringify({ lesson, explanation }));
      return [
        { key: lesson.id + "/" + lesson.contentVersion, id: lesson.id, digest },
      ];
    });
  }
  const published = new Map<string, string>();
  for (const id of worldEditionIds(root)) {
    for (const item of publishedLessons(readWorldEdition(root, id)))
      published.set(item.key, item.digest);
  }
  for (const item of publishedLessons(edition)) {
    const oldDigest = published.get(item.key);
    if (oldDigest && oldDigest !== item.digest)
      throw Error("WORLD_PUBLISHED_VERSION_IMMUTABLE " + item.id);
  }
  const activeBefore = new Set(
    current.lessons
      .filter(({ status }) => status === "trial")
      .map(({ id }) => id),
  );
  const activeAfter = new Set(catalog.lessons.map(({ id }) => id));
  const changedSection = (
    key: "domains" | "concepts" | "relations" | "redirects",
  ) => JSON.stringify(current[key]) !== JSON.stringify(edition[key]);
  return {
    edition,
    catalog,
    changes: {
      from: current.edition,
      to: edition.edition,
      added: [...activeAfter].filter((id) => !activeBefore.has(id)),
      removed: [...activeBefore].filter((id) => !activeAfter.has(id)),
      updated,
      domainsChanged: changedSection("domains"),
      conceptsChanged: changedSection("concepts"),
      relationsChanged: changedSection("relations"),
      redirectsChanged: changedSection("redirects"),
    },
  };
}

export function activateWorldRelease(root: string, id: string) {
  const catalog = readWorldRelease(root, id);
  const temporary = join(root, ".current-" + randomUUID());
  writeFileSync(temporary, id + "\n", { flag: "wx" });
  try {
    renameSync(temporary, join(root, "current"));
  } catch (error) {
    unlinkSync(temporary);
    throw error;
  }
  return catalog;
}

export function publishWorldRelease(root: string, input: unknown) {
  const seed = readFileSync(join(root, "seed.json"), "utf8");
  const edition = existsSync(join(root, "current"))
    ? inspectWorldEdition(root, input).edition
    : editionSchema.parse(input);
  compileWorld(JSON.parse(seed), edition);
  const directory = join(root, "releases");
  mkdirSync(directory, { recursive: true });
  const temporary = join(directory, ".edition-" + randomUUID());
  writeFileSync(
    temporary,
    JSON.stringify(
      {
        seedDigest: worldDigest(seed),
        digest: worldDigest(JSON.stringify(edition)),
        edition,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  try {
    linkSync(temporary, join(directory, edition.edition + ".json"));
  } finally {
    unlinkSync(temporary);
  }
  return activateWorldRelease(root, edition.edition);
}
