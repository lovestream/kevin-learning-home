import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

function familyAssets(dist: string) {
  const files = ["index.html"];
  const assets = readdirSync(join(dist, "family-assets"), {
    withFileTypes: true,
  });
  for (const asset of assets) {
    if (!asset.isFile() || !/^[a-zA-Z0-9._-]+$/.test(asset.name))
      throw Error("家庭页面构建包含无法识别的资源。");
    files.push("family-assets/" + asset.name);
  }
  if (
    !assets.some((asset) => asset.name.endsWith(".js")) ||
    !assets.some((asset) => asset.name.endsWith(".css"))
  )
    throw Error("家庭页面构建缺少脚本或样式。");
  const html = readFileSync(join(dist, "index.html"), "utf8");
  const entry = [
    ...html.matchAll(/(?:src|href)="\/(family-assets\/[a-zA-Z0-9._-]+)"/g),
  ].map((match) => match[1]);
  if (
    !entry.some((name) => name.endsWith(".js")) ||
    !entry.some((name) => name.endsWith(".css")) ||
    entry.some((name) => !files.includes(name))
  )
    throw Error("家庭页面的入口资源无效。");
  return Object.fromEntries(
    files.sort().map((file) => [
      file,
      createHash("sha256")
        .update(readFileSync(join(dist, file)))
        .digest("hex"),
    ]),
  );
}

export function sealFamilyBuild(root: string, buildSha: string) {
  assert.match(buildSha, /^[a-f0-9]{40}$/);
  const dist = join(root, "apps/family/dist");
  writeFileSync(
    join(dist, "local-release.json"),
    JSON.stringify({ buildSha, files: familyAssets(dist) }),
    { mode: 0o600 },
  );
}

export function verifyFamilyBuild(root: string, buildSha: string) {
  const dist = join(root, "apps/family/dist");
  const seal = JSON.parse(
    readFileSync(join(dist, "local-release.json"), "utf8"),
  );
  assert.equal(seal.buildSha, buildSha, "家庭网页与本机课程版本不一致。");
  assert.deepEqual(
    familyAssets(dist),
    seal.files,
    "家庭构建文件已经变动，请重新构建。",
  );
}
