import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import manifest from "./eggy-media.json" with { type: "json" };

export const mediaPath = "/pet-media/";
export const mediaFolder = ".local-runtime/pet-media";

export function readPetMedia(directory: string, legacyTree = false) {
  const media = new Map<string, Buffer>();
  for (const asset of manifest.assets) {
    const name = asset.file.split("/").at(-1)!;
    const path = join(directory, legacyTree ? asset.file : name);
    try {
      const stat = lstatSync(path);
      if (!stat.isFile() || stat.size > 1024 * 1024)
        throw Error("蛋仔素材文件无效：" + name);
      const bytes = readFileSync(path);
      if (createHash("sha256").update(bytes).digest("hex") !== asset.sha256)
        throw Error("蛋仔素材校验未通过：" + name);
      media.set(name, bytes);
    } catch (error) {
      if (!("optional" in asset && asset.optional)) throw error;
    }
  }
  return media;
}

export function loadLocalPetMedia(root: string) {
  try {
    return readPetMedia(join(root, mediaFolder));
  } catch {
    return new Map<string, Buffer>();
  }
}

export function audioRange(range: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(range);
  if (!match || (!match[1] && !match[2])) return;
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (
    Number.isSafeInteger(start) &&
    Number.isSafeInteger(end) &&
    start <= end &&
    !(!match[1] && Number(match[2]) === 0)
  )
    return { start, end };
}
