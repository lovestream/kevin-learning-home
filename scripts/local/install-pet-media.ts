import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { mediaFolder, readPetMedia } from "../../packages/growth/media.ts";

const source = process.argv[2];
if (!source)
  throw Error(
    "请提供原数学网站目录：node scripts/local/install-pet-media.ts /path/to/math-learning",
  );
const assets = readPetMedia(source, true);
const destination = join(
  fileURLToPath(new URL("../..", import.meta.url)),
  mediaFolder,
);
mkdirSync(destination, { recursive: true, mode: 0o700 });
for (const [name, bytes] of assets)
  writeFileSync(join(destination, name), bytes, { mode: 0o600 });
console.log("已核验并安装 " + assets.size + " 个原版蛋仔素材。");
