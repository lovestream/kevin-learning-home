import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { buildWorldSearch } from "../../packages/world/catalog.ts";
import { readWorldRelease } from "../../packages/world/release.ts";
import { defineConfig } from "vite";
export default defineConfig({
  root: new URL(".", import.meta.url).pathname,
  plugins: [
    {
      name: "world-public-catalog",
      resolveId(id) {
        if (id === "virtual:world-catalog" || id === "virtual:world-search")
          return "\0" + id;
      },
      load(id) {
        if (id !== "\0virtual:world-catalog" && id !== "\0virtual:world-search")
          return;
        const directory = fileURLToPath(
          new URL("../../content/world/", import.meta.url),
        );
        this.addWatchFile(directory + "current");
        this.addWatchFile(directory + "seed.json");
        const catalog = readWorldRelease(directory);
        const math: {
          lessons: Array<{ lessonId: string; contentVersion: string }>;
        } = JSON.parse(
          readFileSync(
            new URL("./content/catalog.json", import.meta.url),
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
    },
  ],
  build: {
    manifest: true,
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      input: {
        math: new URL("index.html", import.meta.url).pathname,
        english: new URL("english/index.html", import.meta.url).pathname,
      },
    },
  },
  server: { host: "127.0.0.1" },
});
