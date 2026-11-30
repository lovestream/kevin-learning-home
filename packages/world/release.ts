import { createHash, randomUUID } from "node:crypto";
import {
  linkSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { compileWorld } from "./catalog.ts";
import { editionSchema, version } from "./schema.ts";

export const worldDigest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export function readWorldRelease(root: string, requested?: string) {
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
  return compileWorld(JSON.parse(seed), envelope.edition);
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
  const edition = editionSchema.parse(input);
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
