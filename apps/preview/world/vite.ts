import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildWorldSearch } from "../../../packages/world/catalog.ts";
import {
  readWorldArchive,
  readWorldRelease,
  worldEditionIds,
} from "../../../packages/world/release.ts";
import type { Plugin } from "vite";
export function worldPublicCatalog(): Plugin {
  return {
    name: "world-public-catalog",
    resolveId(id) {
      if (
        [
          "virtual:world-catalog",
          "virtual:world-search",
          "virtual:world-archive",
        ].includes(id)
      )
        return "\0" + id;
    },
    load(id) {
      if (
        ![
          "\0virtual:world-catalog",
          "\0virtual:world-search",
          "\0virtual:world-archive",
        ].includes(id)
      )
        return;
      const directory = fileURLToPath(
        new URL("../../../content/world/", import.meta.url),
      );
      this.addWatchFile(directory + "current");
      this.addWatchFile(directory + "seed.json");
      for (const edition of worldEditionIds(directory))
        this.addWatchFile(directory + "releases/" + edition + ".json");
      if (id.endsWith("archive"))
        return "export default " + JSON.stringify(readWorldArchive(directory));
      const catalog = readWorldRelease(directory);
      const math: {
        lessons: Array<{ lessonId: string; contentVersion: string }>;
      } = JSON.parse(
        readFileSync(
          new URL("../content/catalog.json", import.meta.url),
          "utf8",
        ),
      );
      for (const lesson of catalog.lessons)
        if (
          lesson.math &&
          !math.lessons.some(
            (entry) =>
              entry.lessonId === lesson.math?.lessonId &&
              entry.contentVersion === lesson.math.contentVersion,
          )
        )
          throw Error("Unknown math lesson or version: " + lesson.id);
      return (
        "export default " +
        JSON.stringify(
          id.endsWith("search") ? buildWorldSearch(catalog) : catalog,
        )
      );
    },
  };
}
