// Explicit opt-in to a NEW, empty local family archive. Does not discover,
// import, replace or merge either original website's learner data.
import { createInterface } from "node:readline/promises";
import { resolve, join } from "node:path";
import { realpathSync, mkdirSync } from "node:fs";
import { startFamily } from "../../apps/family/server.ts";
import { RecordsDatabase } from "../../packages/records/database.ts";
import { PrivateRecords } from "../../packages/records/service.ts";
const root = new URL("../..", import.meta.url).pathname;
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
if (!["setup", "serve"].includes(action)) {
  console.log(
    "用法：node scripts/local/family.ts setup | serve\nsetup：家长交互设置新的本机档案；serve：前台运行候选存档入口 http://127.0.0.1:38445/subjects/english\n原本后台入口 38444 不受影响。不会读取或导入旧学习数据。",
  );
  process.exitCode = action ? 1 : 0;
} else if (process.argv.length !== 3)
  throw Error("不接受额外参数；请勿把账号或密码写在命令行。");
else {
  if (action === "setup" && !process.stdin.isTTY)
    throw Error("请在本机终端交互设置，密码不会回显。");
  const parent = join(root, ".local-runtime");
  mkdirSync(parent, { recursive: true, mode: 0o700 });
  const directory = join(realpathSync(parent), "family-records");
  if (action === "setup") {
    if (!process.stdin.isTTY)
      throw Error("请在本机终端交互设置，密码不会回显。");
    const store = new RecordsDatabase(directory, false);
    try {
      const records = new PrivateRecords(store);
      if (records.access.configured())
        throw Error("家庭档案已经设置；未重置账号或任何记录。请打开家长登录。");
      console.log(
        "建立新的本机家庭档案，不导入旧记录或积分。孩子日常不输密码；家长只设置这一个账号。密码输入不会回显。",
      );
      const rl = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      const login = (await rl.question("家长账号：")).trim(),
        learner = (await rl.question("孩子的称呼：")).trim();
      rl.close();
      const password = await secret("家长密码（至少15个字符）："),
        again = await secret("再输入一次：");
      if (password !== again) throw Error("两次密码不一致，未创建账号。");
      await records.access.setup(login, password, learner);
      console.log(
        "设置完成。运行 npm run family:serve，在家长页面登录并允许这台设备一次即可。",
      );
    } finally {
      store.close();
    }
  } else {
    const app = await startFamily({
      root: resolve(root),
      directory,
      synthetic: false,
      deploymentAuthorized: true,
      port: 38445,
      mode: "loopback-development",
    });
    console.log(
      "家庭存档候选入口：http://127.0.0.1:38445/subjects/english\n仅限这台电脑；本命令前台运行，Ctrl+C停止。原38444后台服务不变，未导入旧数据。",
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
