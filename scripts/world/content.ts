import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { compileWorld } from "../../packages/world/catalog.ts";
import {
  activateWorldRelease,
  inspectWorldEdition,
  readWorldEdition,
  publishWorldRelease,
  readWorldRelease,
} from "../../packages/world/release.ts";
import { editionSchema } from "../../packages/world/schema.ts";

const root = fileURLToPath(new URL("../../content/world/", import.meta.url));
const [action, input] = process.argv.slice(2);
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
if (action === "check" || action === "catalog") {
  const catalog = readWorldRelease(root);
  console.log(
    JSON.stringify(action === "check" ? describe(catalog) : catalog, null, 2),
  );
} else if (action === "export") {
  console.log(JSON.stringify(readWorldEdition(root, input), null, 2));
} else if (action === "rollback" && input) {
  activateWorldRelease(root, input);
  console.log("Activated " + input);
} else if (["preview", "publish"].includes(action) && input) {
  const edition = editionSchema.parse(JSON.parse(readFileSync(input, "utf8")));
  const { catalog, changes } = inspectWorldEdition(root, edition);
  if (action === "publish") {
    publishWorldRelease(root, edition);
    console.log(JSON.stringify(describe(catalog), null, 2));
  } else {
    console.log(JSON.stringify({ changes, catalog }, null, 2));
  }
} else {
  throw new Error(
    "Usage: content.ts check | catalog | export [version] | preview <file> | publish <file> | rollback <version>",
  );
}
