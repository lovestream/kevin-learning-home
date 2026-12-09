// Synthetic words and learners only; real HTTP, cookies, SQLite and Chromium.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chromium, expect } from "@playwright/test";
import { startFamily } from "../../apps/family/server.ts";
import { fixture } from "../english/fixture.ts";
process.env.NODE_ENV = "test";
const root = fs.realpathSync(
    fs.mkdtempSync(path.join(os.tmpdir(), "klh-private-english-browser-")),
  ),
  out = ".evidence/records/english-browser",
  password = "Synthetic browser parent phrase 2026!",
  words = await fixture(),
  browser = await chromium.launch(),
  rows = [];
fs.mkdirSync(out, { recursive: true });
try {
  for (const width of [390, 768, 1440]) {
    let now = Date.parse("2026-11-28T04:00:00Z");
    const app = await startFamily({
      directory: path.join(root, String(width)),
      synthetic: true,
      englishContent: words.content,
      englishNow: () => now,
    });
    const family = await app.records.access.setup(
        "synthetic-parent",
        password,
        "合成学习者",
      ),
      context = await browser.newContext({
        viewport: { width, height: 960 },
        reducedMotion: "reduce",
      }),
      page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(12000);
    await context.tracing.start({ screenshots: true, snapshots: true });
    try {
      await page.goto(app.origin + "/subjects/english?view=review");
      await expect(
        page.getByRole("heading", { name: "请家长允许这台设备" }),
      ).toBeVisible();
      await page.goto(app.origin + "/parent");
      await page
        .getByLabel("家长账号", { exact: true })
        .fill("synthetic-parent");
      await page.getByLabel("家长密码", { exact: true }).fill(password);
      await page.getByRole("button", { name: "家长登录", exact: true }).click();
      await page.getByRole("button", { name: "允许这台设备学习" }).click();
      await expect(page.getByRole("status")).toContainText("这台设备已获允许");
      await page.getByRole("button", { name: "退出家长查看" }).click();
      await page.goto(
        app.origin + "/subjects/english?bank=core2000&group=synthetic-group",
      );
      await page
        .getByRole("button", { name: "直接完整拼写", exact: true })
        .click();
      const answer = page.getByRole("textbox", { name: "写出完整单词或短语" });
      await answer.fill("cab");
      await page
        .locator(".english-storage-notice")
        .getByRole("link", { name: "到期复习", exact: true })
        .click();
      await expect
        .poll(
          () =>
            JSON.parse(
              app.store.db
                .prepare(
                  "SELECT payload FROM private_subject_state WHERE learner_id=? AND subject_id='english'",
                )
                .get(family.learnerId).payload,
            ).klhEnglishV1.draft,
        )
        .toBe("cab");
      await page
        .locator(".english-storage-notice")
        .getByRole("link", { name: "继续上次练习" })
        .click();
      await expect(answer).toHaveValue("cab");
      await answer.fill("can");
      await expect(
        page.getByRole("status").filter({ hasText: "草稿已保存" }),
      ).toBeVisible();
      await page.reload();
      await page
        .locator(".english-storage-notice")
        .getByRole("link", { name: "继续上次练习" })
        .click();
      await expect(answer).toHaveValue("can");
      await answer.fill("wrong");
      await page
        .getByRole("button", { name: "确认这次答案", exact: true })
        .click();
      await expect(page.locator(".english-first")).toContainText("wrong");
      await page
        .getByRole("button", { name: "给一个首字母提示", exact: true })
        .click();
      await expect(page.locator(".english-answer-zone")).toContainText(
        "首字母：c",
      );
      await page.reload();
      await expect(page.locator(".english-first")).toContainText("wrong");
      await expect(page.locator(".english-answer-zone")).toContainText(
        "首字母：c",
      );
      await page.screenshot({
        path: out + `/first-and-hint-${width}.png`,
        fullPage: true,
      });
      // Lose a committed response, then retry the same answer command.
      let dropped = false;
      await page.route("**/english/commands", async (route) => {
        const c = route.request().postDataJSON();
        if (!dropped && c.input.action === "answer") {
          dropped = true;
          await route.fetch();
          await route.abort("failed");
        } else await route.continue();
      });
      await answer.fill("candy");
      await page
        .getByRole("button", { name: "确认这次答案", exact: true })
        .click();
      await expect(page.getByRole("alert")).toContainText("连接中断");
      // Let the draft queue reconcile a lost answer before the visible retry.
      // The original envelope must still be replayable at its old revision.
      await page.waitForTimeout(900);
      await page
        .getByRole("button", { name: "重试刚才提交", exact: true })
        .click();
      await expect(page.locator(".english-feedback")).toContainText("订正正确");
      assert(dropped);
      await page.unroute("**/english/commands");
      now += 600001;
      await page
        .locator(".english-storage-notice")
        .getByRole("link", { name: "到期复习", exact: true })
        .click();
      await expect(
        page.locator(".english-review-counts article").first(),
      ).toContainText("1");
      await page.screenshot({
        path: out + `/due-${width}.png`,
        fullPage: true,
      });
      await page
        .getByRole("button", { name: "回想 核心词卡 的到期词" })
        .click();
      await answer.fill("candy");
      await page
        .getByRole("button", { name: "确认这次答案", exact: true })
        .click();
      await expect(page.locator(".english-feedback")).toContainText("首答正确");
      const payload = JSON.parse(
        app.store.db
          .prepare(
            "SELECT payload FROM private_subject_state WHERE learner_id=? AND subject_id='english'",
          )
          .get(family.learnerId).payload,
      ).klhEnglishV1;
      assert.equal(payload.progress["synthetic-candy"].step, 1);
      assert.equal(Object.values(payload.events).length, 3);
      assert.equal(Object.values(payload.events)[0].answer, "wrong");
      // Two already-open pages race against the same authoritative revision.
      await page.goto(
        app.origin + "/subjects/english?bank=core2000&group=synthetic-group",
      );
      await page
        .getByRole("button", { name: "直接完整拼写", exact: true })
        .click();
      const other = await context.newPage();
      await other.goto(app.origin + "/subjects/english?view=resume");
      await expect(
        other.getByRole("textbox", { name: "写出完整单词或短语" }),
      ).toBeVisible();
      await answer.fill("wrong-again");
      await page
        .getByRole("button", { name: "确认这次答案", exact: true })
        .click();
      await expect(page.locator(".english-first")).toContainText("wrong-again");
      await other
        .getByRole("textbox", { name: "写出完整单词或短语" })
        .fill("candy");
      await other
        .getByRole("button", { name: "确认这次答案", exact: true })
        .click();
      await expect(other.getByRole("alert")).toContainText(
        "另一个页面更新了进度",
      );
      await expect(
        other.getByRole("textbox", { name: "写出完整单词或短语" }),
      ).toHaveValue("candy");
      await other.screenshot({
        path: out + `/conflict-${width}.png`,
        fullPage: true,
      });
      await other.close();
      await page.goto(app.origin + "/subjects/english?view=review");
      const weekly = page.getByRole("region", { name: "每周词义回顾" });
      await expect(weekly).toContainText("今天新学的词");
      now += 86400000;
      await page.reload();
      await weekly.getByRole("button", { name: "开始本周回顾" }).click();
      await expect(weekly).toContainText("第 1 / 1 题");
      await expect(weekly).toContainText("糖果");
      await weekly.getByRole("button", { name: "pencil", exact: true }).click();
      await expect(weekly).toContainText("正确答案是 candy");
      await page.reload();
      await expect(weekly).toContainText("第一次选择已保存");
      await expect(
        weekly.getByRole("button", { name: "candy", exact: true }),
      ).toBeDisabled();
      await weekly.screenshot({ path: out + `/weekly-${width}.png` });
      await weekly.getByRole("button", { name: "查看本周结果" }).click();
      await expect(weekly).toContainText("第一次选对 0 / 1 题");
      await page.reload();
      await expect(weekly).toContainText("第一次选对 0 / 1 题");
      const english = app.origin + "/subjects/english";
      await page.goto(english + "?bank=core2000&group=synthetic-group");
      await page.getByRole("button", { name: "加入收藏", exact: true }).click();
      await expect(
        page.getByRole("button", { name: "移出收藏", exact: true }),
      ).toBeVisible();
      await page.goto(english + "?view=notebook");
      await expect(
        page.getByRole("heading", { name: "我的收藏", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole("checkbox", { name: "选择 candy", exact: true }),
      ).toBeVisible();
      await page.reload();
      await expect(
        page.getByRole("checkbox", { name: "选择 candy", exact: true }),
      ).toBeVisible();

      await page.goto(english + "?view=mywords");
      await page.getByRole("button", { name: "手动加一个词" }).click();
      await page.getByLabel("英文单词或短语", { exact: true }).fill("lantern");
      await page
        .getByLabel("英文释义", { exact: true })
        .fill("A lamp you can carry.");
      await page
        .getByLabel("英文例句", { exact: true })
        .fill("I carry a lantern.");
      await page.getByLabel("来自哪本书或哪篇文章").fill("Synthetic book");
      await page.getByRole("button", { name: "先看词卡预览" }).click();
      await page
        .getByRole("button", { name: "保存到生词本", exact: true })
        .click();
      const lantern = page
        .locator(".english-custom-list article")
        .filter({ hasText: "lantern" });
      await lantern.getByRole("checkbox").check();
      await page
        .getByRole("button", { name: "练习所选词（最多30词）" })
        .click();
      await answer.fill("wrong");
      await page
        .getByRole("button", { name: "确认这次答案", exact: true })
        .click();
      await expect(page.locator(".english-first")).toContainText("wrong");
      await page.goto(english + "?view=resume");
      await expect(page.locator(".english-first")).toContainText("wrong");

      await page.goto(english + "?view=pack");
      const imagePath = Object.values(words.content.bundle.media)[0].path;
      const image =
        "data:image/webp;base64," +
        fs
          .readFileSync(path.join(words.directory, imagePath))
          .toString("base64");
      const packWord = (word, spellingChunks, train) => ({
        word,
        ipa: "/test/",
        lemma: word,
        pos: "n.",
        en: "A small object.",
        example: "I see a " + word + ".",
        tip: "Look at its shape.",
        spellingChunks,
        train,
        image,
      });
      await page.getByLabel("选择生词包").setInputFiles({
        name: "synthetic.wordpack.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify({
            format: "kevin-word-quest-ai-pack",
            version: 1,
            title: "Synthetic picture pack",
            words: [
              packWord("marble", ["mar", "ble"], true),
              packWord("button", ["but", "ton"], false),
            ],
          }),
        ),
      });
      await page.getByRole("button", { name: "把所选词加入我的生词" }).click();
      await expect(page.getByRole("alert")).toContainText("已保存 1 个新词");
      await page.goto(english + "?view=mywords");
      await expect(lantern).toContainText(/已存作答\s*1\s*次/);
      const marble = page
        .locator(".english-custom-list article")
        .filter({ hasText: "marble" });
      await expect(marble.getByRole("img")).toBeVisible();
      await expect
        .poll(() => marble.getByRole("img").evaluate((img) => img.naturalWidth))
        .toBeGreaterThan(0);
      await expect(
        page
          .locator(".english-custom-list article")
          .filter({ hasText: "button" }),
      ).toHaveCount(0);
      await page.screenshot({
        path: out + `/library-${width}.png`,
        fullPage: true,
      });
      await lantern.getByRole("button", { name: "归档这个词" }).click();
      await expect(lantern).toHaveCount(0);
      await page.reload();
      await expect(lantern).toHaveCount(0);
      await expect(marble.getByRole("img")).toBeVisible();
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      assert.equal(
        await page.evaluate(() => localStorage.length + sessionStorage.length),
        0,
      );
      assert.deepEqual(errors, []);
      rows.push({
        width,
        status: "PASS",
        draftReload: true,
        firstAnswerAndHintRestored: true,
        committedResponseRetryExactlyOnce: true,
        dueIndependentReview: true,
        staleTabRejected: true,
        weeklyFirstChoiceRestored: true,
        familyLibraryRestored: true,
        realData: false,
      });
      await context.tracing.stop({ path: out + `/trace-${width}.zip` });
    } catch (e) {
      await page
        .screenshot({ path: out + `/failure-${width}.png`, fullPage: true })
        .catch(() => {});
      fs.writeFileSync(
        out + `/failure-${width}.txt`,
        String(e) + "\n" + (await page.locator("body").innerText()),
      );
      await context.tracing
        .stop({ path: out + `/failure-${width}.zip` })
        .catch(() => {});
      throw e;
    } finally {
      await context.close();
      await app.close();
    }
  }
  const files = [
    "packages/records/english.ts",
    "packages/records/english-library.ts",
    "packages/english/pack.ts",
    "packages/english/my-words.ts",
    "packages/records/image-worker.ts",
    "packages/records/media.ts",
    "packages/records/english-weekly.ts",
    "apps/family/EnglishWeekly.tsx",
    "apps/family/english-weekly.css",
    "packages/english/review.ts",
    "packages/english/training.ts",
    "apps/family/EnglishRecords.tsx",
    "apps/family/server.ts",
    "apps/preview/english/English.tsx",
    "apps/preview/english/persistence.tsx",
    "apps/preview/DesignShell.tsx",
    "tests/records/english-browser.mjs",
  ];
  fs.writeFileSync(
    out + "/result.json",
    JSON.stringify(
      {
        sourceSha: execFileSync("git", ["rev-parse", "HEAD"], {
          encoding: "utf8",
        }).trim(),
        dirty: !!execFileSync("git", ["status", "--porcelain"], {
          encoding: "utf8",
        }).trim(),
        inputs: Object.fromEntries(
          files.map((f) => [
            f,
            createHash("sha256").update(fs.readFileSync(f)).digest("hex"),
          ]),
        ),
        status: "PASS",
        rows,
        realData: false,
        physicalDevices: "NOT_RUN",
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "PASS: private English resume, 409, due and weekly review, favorites, custom practice and selected pack images at 390/768/1440; synthetic only",
  );
} finally {
  await browser.close();
  words.cleanup();
  fs.rmSync(root, { recursive: true, force: true });
}
