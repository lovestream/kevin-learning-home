import { editionSchema, seedSchema } from "./schema.ts";

function index<T extends { id: string }>(records: T[]) {
  const map = new Map(records.map((record) => [record.id, record]));
  if (map.size !== records.length) throw new Error("Duplicate record ID");
  return map;
}

export function compileWorld(seedInput: unknown, editionInput: unknown) {
  const seed = seedSchema.parse(seedInput);
  const edition = editionSchema.parse(editionInput);
  index(seed.domains);
  index(seed.concepts);
  const domains = index(edition.domains);
  for (const domain of seed.domains)
    if (
      !domains.has(domain.id) &&
      !edition.redirects.some((r) => r.from === domain.id)
    ) {
      throw new Error("Missing original domain or redirect: " + domain.id);
    }
  const draftConcepts = new Set(seed.concepts.map((concept) => concept.id));
  for (const concept of seed.concepts)
    if (
      concept.domainIds.some((id) => !seed.domains.some((d) => d.id === id))
    ) {
      throw new Error("Unknown seed domain: " + concept.id);
    }
  const concepts = index(edition.concepts);
  const lessons = index(edition.lessons);
  for (const concept of concepts.values()) {
    if (
      concept.domainIds.some((id) => !domains.has(id)) ||
      new Set(concept.domainIds).size !== concept.domainIds.length
    ) {
      throw new Error("Invalid domain membership: " + concept.id);
    }
  }
  for (const lesson of lessons.values()) {
    if (
      !concepts.has(lesson.conceptId) ||
      lesson.ages[0] > lesson.ages[1] ||
      (lesson.status === "trial" &&
        concepts.get(lesson.conceptId)?.editorialStatus !== "trial-reviewed")
    )
      throw new Error("Invalid lesson: " + lesson.id);
    const { blocks, interaction } = lesson;
    if (
      blocks[0] !== "story" ||
      blocks[1] !== "activity" ||
      !blocks.includes("transfer") ||
      new Set(blocks).size !== blocks.length ||
      (blocks.includes("reflection") && !lesson.reflection)
    ) {
      throw Error("Invalid lesson blocks: " + lesson.id);
    }
    if (
      interaction.engine === "social-simulation" &&
      interaction.model.mode === "budget"
    ) {
      const { items, total } = interaction.model;
      if (
        new Set(items.map((item) => item.preference)).size !== items.length ||
        new Set(items.map((item) => item.name)).size !== items.length ||
        items.some((item) => item.cost > total)
      ) {
        throw new Error("Invalid budget choices: " + lesson.id);
      }
    }
  }
  const nodes = new Set([...draftConcepts, ...concepts.keys()]);
  const dependencies = new Map<string, string[]>();
  const edges = new Set<string>();
  for (const { from, to, type } of edition.relations) {
    const key = [from, to, type].join(":");
    if (from === to || !nodes.has(from) || !nodes.has(to) || edges.has(key))
      throw new Error("Invalid relation: " + key);
    edges.add(key);
    if (type === "prerequisite")
      dependencies.set(from, [...(dependencies.get(from) ?? []), to]);
  }
  const visited = new Set<string>();
  const visiting = new Set<string>();
  function visit(id: string) {
    if (visiting.has(id)) throw new Error("Prerequisite cycle: " + id);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const prerequisite of dependencies.get(id) ?? []) visit(prerequisite);
    visiting.delete(id);
    visited.add(id);
  }
  for (const id of nodes) visit(id);
  const aliases = new Map<string, string | null>();
  for (const { from, to } of [
    ...edition.redirects,
    ...edition.domains.flatMap((d) =>
      d.aliases.map((from) => ({ from, to: d.id })),
    ),
  ]) {
    if (
      domains.has(from) ||
      lessons.has(from) ||
      aliases.has(from) ||
      (to && !domains.has(to) && !lessons.has(to))
    ) {
      throw new Error("Invalid redirect: " + from);
    }
    aliases.set(from, to);
  }

  const trial = edition.lessons.filter((lesson) => lesson.status === "trial");
  const publicIds = new Set(trial.map((lesson) => lesson.conceptId));
  return {
    edition: edition.edition,
    domains: [...domains.values()]
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id))
      .map(({ aliases: _, ...d }) => d),
    concepts: edition.concepts.filter((concept) => publicIds.has(concept.id)),
    lessons: trial,
    relations: edition.relations.filter(
      ({ from, to }) => publicIds.has(from) && publicIds.has(to),
    ),
    redirects: Object.fromEntries(
      [...aliases].filter(
        ([, to]) =>
          !to || domains.has(to) || trial.some((lesson) => lesson.id === to),
      ),
    ),
  };
}
export type WorldCatalog = ReturnType<typeof compileWorld>;

export function buildWorldSearch(catalog: WorldCatalog) {
  const concepts = new Map(
    catalog.concepts.map((record) => [record.id, record]),
  );
  const domains = new Map(catalog.domains.map((record) => [record.id, record]));
  return catalog.lessons.map(
    ({ id, title, hook, art, story, conceptId, contentVersion }) => {
      const concept = concepts.get(conceptId);
      const terms = [
        title,
        hook,
        story,
        concept?.title ?? "",
        ...(concept?.domainIds ?? []).map(
          (id) => domains.get(id)?.childTitle ?? "",
        ),
      ];
      return {
        id,
        title,
        hook,
        art,
        conceptId,
        contentVersion,
        search: terms.join(" ").toLowerCase(),
      };
    },
  );
}
