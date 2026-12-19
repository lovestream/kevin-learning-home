// Explicit opt-in to a NEW, empty local family archive. Does not discover,
// import, replace or merge either original website's learner data.
import { createInterface } from "node:readline/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { realpathSync, mkdirSync, existsSync, readFileSync } from "node:fs";
import { startFamily } from "../../apps/family/server.ts";
import { RecordsDatabase } from "../../packages/records/database.ts";
import { PrivateRecords } from "../../packages/records/service.ts";
import { verifyFamilyBuild } from "./family-release.ts";
const root = fileURLToPath(new URL("../..", import.meta.url));
async function secret(label: string) {
  if (!process.stdin.isTTY || !process.stdout.isTTY)
    throw Error(
      "请在本机终端亲自设置密码；不接受命令行参数、环境变量或管道中的密码。",
    );
  process.stdout.write(label);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  try {
    return await new Promise<string>((done, reject) => {
      let text = "";
      const finish = (error?: Error) => {
        process.stdin.off("data", read);
        error ? reject(error) : done(text);
      };
      const read = (buffer: Buffer) => {
        for (const ch of buffer.toString()) {
          if (ch === "\u0003") {
            finish(Error("已取消设置"));
            return;
          }
          if (ch === "\r" || ch === "\n") {
            finish();
            return;
          }
          if (ch === "\u007f" || ch === "\b") {
            text = [...text].slice(0, -1).join("");
            continue;
          }
          if (ch >= " " && text.length < 128) text += ch;
        }
      };
      process.stdin.on("data", read);
    });
  } finally {
    process.stdin.setRawMode(false);
    process.stdin.pause();
    process.stdout.write("\n");
  }
}
const action = process.argv[2];
if (!["setup", "setup-if-needed", "serve", "serve-local"].includes(action)) {
  console.log(
    "用法：node scripts/local/family.ts setup | serve\nsetup：家长交互设置新的本机档案；serve：前台运行候选存档入口 http://127.0.0.1:38445/subjects/english\n原本后台入口 38444 不受影响。不会读取或导入旧学习数据。",
  );
  process.exitCode = action ? 1 : 0;
} else if (process.argv.length !== 3)
  throw Error("不接受额外参数；请勿把账号或密码写在命令行。");
else {
  const setup = action === "setup" || action === "setup-if-needed";
  if (setup && (!process.stdin.isTTY || !process.stdout.isTTY))
    throw Error("请在本机终端交互设置，密码不会回显。");
  const parent = join(root, ".local-runtime");
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const directory = join(realpathSync(parent), "family-records");
  const exists = existsSync(join(directory, "private.sqlite"));
  if (setup) {
    let configured = false;
    if (exists) {
      const store = new RecordsDatabase(directory, false);
      try {
        configured = new PrivateRecords(store).access.configured();
      } finally {
        store.close();
      }
    }
    if (configured) {
      if (action === "setup")
        throw Error("家庭档案已经设置。请使用原家长账号。");
    } else {
      console.log("建立本机家庭档案。孩子日常不输密码，家长设置一个账号。");
      const rl = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      let login: string, learner: string;
      try {
        login = (await rl.question("家长账号：")).trim();
        learner = (await rl.question("孩子的称呼：")).trim();
      } finally {
        rl.close();
      }
      const password = await secret("家长密码（至少15个字符）："),
        again = await secret("再输入一次：");
      if (password !== again) throw Error("两次密码不一致，未创建账号。");
      const store = new RecordsDatabase(directory, false);
      try {
        const records = new PrivateRecords(store);
        await records.access.setup(login, password, learner);
        console.log("家长账号已设置。请在家长页面登录并允许这台设备一次。");
      } finally {
        store.close();
      }
    }
  } else {
    const background = action === "serve-local";
    let localBuildSha: string | undefined;
    if (background) {
      if (!exists) throw Error("请先启用家庭存档。");
      const release: unknown = JSON.parse(
        readFileSync(join(root, "apps/preview/dist/seal.json"), "utf8"),
      ).buildSha;
      if (typeof release !== "string" || !/^[a-f0-9]{40}$/.test(release))
        throw Error("本机课程版本无效。");
      verifyFamilyBuild(root, release);
      localBuildSha = release;
    }
    const port = background ? 38444 : 38445;
    const app = await startFamily({
      root,
      directory,
      synthetic: false,
      deploymentAuthorized: true,
      port,
      mode: "loopback-development",
      requireConfigured: background,
      // A verified, explicitly started local family service offers V2 to its
      // authenticated parent. The parent still confirms the policy in the UI;
      // starting/restarting is not a wallet mutation or automatic activation.
      localGrowthBankAuthorized: background,
      localBuildSha,
    });
    console.log(
      `家庭存档已在本机启动 http://127.0.0.1:${port}/subjects/english`,
    );
    let closing = false;
    for (const signal of ["SIGINT", "SIGTERM"] as const)
      process.on(signal, () => {
        if (!closing) {
          closing = true;
          void app.close();
        }
      });
  }
}
