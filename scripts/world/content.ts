import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { compileWorld } from "../../packages/world/catalog.ts";
import {
  activateWorldRelease,
  publishWorldRelease,
  readWorldRelease,
} from "../../packages/world/release.ts";
import { editionSchema } from "../../packages/world/schema.ts";

const root = fileURLToPath(new URL("../../content/world/", import.meta.url));
const [action, input] = process.argv.slice(2);
const seed = readFileSync(join(root, "seed.json"), "utf8");
const describe = (catalog: ReturnType<typeof compileWorld>) => ({
  version: catalog.edition,
  domains: catalog.domains.length,
  trials: catalog.lessons.map(
    ({ id, contentVersion, conceptId, interaction }) => ({
      id,
      contentVersion,
      conceptId,
      engine: interaction.engine,
    }),
  ),
});
function changes(
  previous: ReturnType<typeof compileWorld>,
  next: ReturnType<typeof compileWorld>,
) {
  const old = new Map(previous.lessons.map((lesson) => [lesson.id, lesson]));
  const current = new Map(next.lessons.map((lesson) => [lesson.id, lesson]));
  return {
    from: previous.edition,
    to: next.edition,
    added: next.lessons
      .filter((lesson) => !old.has(lesson.id))
      .map(({ id }) => id),
    removed: previous.lessons
      .filter((lesson) => !current.has(lesson.id))
      .map(({ id }) => id),
    updated: next.lessons
      .filter(
        (lesson) =>
          old.has(lesson.id) &&
          JSON.stringify(old.get(lesson.id)) !== JSON.stringify(lesson),
      )
      .map(({ id }) => id),
  };
}
if (action === "check" || action === "catalog") {
  const catalog = readWorldRelease(root);
  console.log(
    JSON.stringify(action === "check" ? describe(catalog) : catalog, null, 2),
  );
} else if (action === "rollback" && input) {
  activateWorldRelease(root, input);
  console.log("Activated " + input);
} else if (["preview", "publish"].includes(action) && input) {
  const edition = editionSchema.parse(JSON.parse(readFileSync(input, "utf8")));
  const catalog = compileWorld(JSON.parse(seed), edition);
  if (action === "publish") {
    publishWorldRelease(root, edition);
    console.log(JSON.stringify(describe(catalog), null, 2));
  } else {
    console.log(
      JSON.stringify(
        { changes: changes(readWorldRelease(root), catalog), catalog },
        null,
        2,
      ),
    );
  }
} else {
  throw new Error(
    "Usage: content.ts check | catalog | preview <file> | publish <file> | rollback <version>",
  );
}
