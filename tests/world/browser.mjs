import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, expect } from "@playwright/test";
import { readWorldRelease } from "../../packages/world/release.ts";
import { startPreview } from "../../apps/preview/server.ts";

const catalog = readWorldRelease("content/world");
const server = await startPreview({ enabled: true, port: 0 });
const origin = "http://127.0.0.1:" + server.address().port;
const out = ".evidence/world";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const exercised = [];
const lessons = [
  [
    "borrow-a-ruler",
    async (page) => {
      await page.getByRole("button", { name: "值日约定" }).click();
      await page.getByRole("button", { name: "借尺子的我" }).click();
      await expect(
        page.getByText("我可以按规则借尺，也要记得归还。"),
      ).toBeVisible();
      await page.getByRole("button", { name: "小雨", exact: true }).click();
      await expect(page.getByText(/换一个人来借/)).toBeVisible();
      await page.getByRole("button", { name: /希望我明天送她东西/ }).click();
      await page.getByRole("button", { name: /小禾借出了剪刀/ }).click();
      await expect(page.getByText(/你最先选的是/)).toContainText(
        "希望我明天送她东西",
      );
    },
  ],
  [
    "trust-the-clock",
    async (page) => {
      await page.getByRole("button", { name: /等到放学后再说/ }).click();
      await expect(page.getByText(/已经为了等气筒/)).toBeVisible();
      await expect(page.getByText(/确认由谁、在哪/)).toBeVisible();
    },
  ],
  [
    "show-a-paper-bridge",
    async (page) => {
      await page.getByRole("button", { name: /全班最结实/ }).click();
      await expect(page.getByText(/怎么保证条件一样/)).toBeVisible();
      await page.getByRole("button", { name: /它托住了四块/ }).click();
      await expect(page.getByText(/把纸摊平/)).toBeVisible();
    },
  ],
  [
    "choose-with-one-wallet",
    async (page) => {
      await page.getByRole("button", { name: "买书", exact: true }).click();
      await expect(page.locator(".world-numbers")).toContainText("40 元");
      await expect(page.getByText("「买玩具」", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "全部存起来" }).click();
      await expect(page.locator(".world-numbers")).toContainText("0 元");
      await expect(page.getByText("「买书」", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "重新试" }).click();
      await expect(page.getByText("「买书」", { exact: true })).toHaveCount(0);
    },
  ],
  [
    "change-the-game",
    async (page) => {
      await page.getByRole("button", { name: /都成功/ }).click();
      await expect(page.locator(".world-numbers")).toContainText("2 分");
      await page.getByRole("button", { name: /都没成功/ }).click();
      await expect(page.locator(".world-numbers")).toContainText("0 分");
    },
  ],
  [
    "share-the-court",
    async (page) => {
      await page.getByRole("button", { name: "小梅", exact: true }).click();
      await expect(page.getByText(/一共玩 5 分钟/)).toBeVisible();
      await page.getByRole("button", { name: /没上场的人玩/ }).click();
      await expect(page.getByText(/一共玩 5 分钟/)).toHaveCount(0);
      await page.getByRole("button", { name: "小梅", exact: true }).click();
      await expect(page.getByText(/一次同样长的机会/)).toBeVisible();
    },
  ],
  [
    "ice-cream-and-umbrellas",
    async (page) => {
      const clue = page.getByRole("button", { name: "翻开新线索" });
      await expect(clue).toHaveCount(0);
      await page.getByRole("button", { name: /撑伞让人想吃/ }).click();
      await clue.click();
      await expect(page.getByText(/34 ℃/)).toBeVisible();
      await page.getByRole("button", { name: /原因待查/ }).click();
      await expect(page.getByText(/你最先选的是/)).toContainText("撑伞让人");
    },
  ],
  [
    "test-paper-again",
    async (page) => {
      await page.getByRole("button", { name: /把两本书挪近/ }).click();
      await expect(page.getByText(/纸保持平的/)).toBeVisible();
      await page.getByRole("textbox").fill("小书距可能托得住更多。");
      await page.reload();
      await page.getByRole("button", { name: /把两本书挪近/ }).click();
      await expect(page.getByRole("textbox")).toHaveValue("");
    },
  ],
];
const rows = [];
const errors = [];
try {
  for (const width of [360, 390, 768, 1280, 1440]) {
    const ctx = await browser.newContext({
      viewport: { width, height: 960 },
      hasTouch: width < 800,
      reducedMotion: "reduce",
    });
    const page = await ctx.newPage();
    const writes = [];
    const external = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("request", (request) => {
      if (!request.url().startsWith(origin + "/")) external.push(request.url());
      if (!["GET", "HEAD"].includes(request.method()))
        writes.push(request.url());
    });
    await page.addInitScript(() => {
      window.worldPolicy = [];
      window.addEventListener("securitypolicyviolation", (event) =>
        window.worldPolicy.push(event.violatedDirective),
      );
    });
    const fit = async () =>
      assert.equal(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
        true,
        "OVERFLOW_" + width,
      );
    try {
      if (width === 1440) {
        await page.goto(origin);
        const search = page.getByRole("searchbox", { name: "在家园找一找" });
        await search.fill("机会成本");
        await page.getByRole("link", { name: /100 元该怎样用/ }).click();
        await expect(
          page.getByRole("heading", { name: "100 元该怎样用？" }),
        ).toBeVisible();
      }
      await page.goto(origin + "/world");
      await expect(
        page.getByRole("heading", { name: "认识世界", exact: true }),
      ).toBeVisible();
      await expect(page.locator(".world-landmark")).toHaveCount(12);
      const panorama = page.locator(".world-panorama img");
      await panorama.evaluate((img) => img.decode());
      assert.ok(
        await panorama.evaluate(
          (img) =>
            Math.abs(
              img.getBoundingClientRect().width -
                img.parentElement.getBoundingClientRect().width,
            ) < 2,
        ),
        "Atlas image and link coordinate space should match",
      );
      if (width === 1440) {
        for (const [place, slug] of [
          ["球场", "share-the-court"],
          ["集市", "choose-with-one-wallet"],
          ["纸桥展", "show-a-paper-bridge"],
        ]) {
          await page.locator(".world-place").filter({ hasText: place }).click();
          await expect(page).toHaveURL(origin + "/world/lessons/" + slug);
          await page
            .locator(".world-lesson-hero img")
            .evaluate((image) => image.decode());
          await page.goBack();
        }
      }
      await fit();
      await page.screenshot({
        path: out + "/map-" + width + ".png",
        fullPage: true,
      });
      const list = page.getByRole("button", { name: "列表", exact: true });
      await list.focus();
      await page.keyboard.press("Enter");
      await expect(page.locator(".world-domain-list li")).toHaveCount(12);
      await page.getByRole("searchbox").fill("太阳伞");
      await expect(page.locator(".world-lesson-list li")).toHaveCount(1);
      await page.getByRole("link", { name: /冰淇淋卖得多/ }).click();
      await expect(
        page.getByRole("heading", { name: /冰淇淋卖得多/ }),
      ).toBeVisible();
      await fit();
      if (width === 1440) {
        await page.goto(origin + "/world/discoveries");
        await expect(page.locator(".world-lesson-list li")).toHaveCount(12);
        await page.getByRole("button", { name: "下一页" }).click();
        await expect(page.locator(".world-pagination")).toContainText(
          "第 2 页",
        );
        await page.getByRole("button", { name: "上一页" }).click();
        await expect(page.locator(".world-pagination")).toContainText(
          "第 1 页",
        );
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({
          path: out + "/directory-1440.png",
          fullPage: true,
        });
        for (const [id, interaction] of lessons) {
          await page.goto(origin + "/world/lessons/" + id);
          await interaction(page);
          await fit();
          await page.evaluate(() => window.scrollTo(0, 0));
          assert.deepEqual(await page.evaluate(() => window.worldPolicy), []);
          await page.screenshot({
            path: out + "/" + id + "-1440.png",
            fullPage: true,
          });
        }
        await page.goto(origin + "/world/lessons/ice-cream-and-umbrellas");
        await page
          .getByRole("link", { name: /去数学书房试试怎样收集数据/ })
          .click();
        await expect(
          page.locator('[data-lesson-id="G3-L05-B01"]'),
        ).toBeVisible();
        await page.goBack();
        await expect(
          page.getByRole("heading", { name: /冰淇淋卖得多/ }),
        ).toBeVisible();
        for (const lesson of catalog.lessons) {
          await page.goto(origin + "/world/lessons/" + lesson.id);
          await expect(
            page.getByRole("heading", { name: lesson.title, exact: true }),
          ).toBeVisible();
          const activity = page.locator("#world-comparison");
          if (lesson.interaction.engine === "role-perspective") {
            await activity
              .getByRole("button", {
                name: lesson.interaction.scenes[1].title,
                exact: true,
              })
              .click();
            await activity
              .getByRole("button", {
                name: lesson.interaction.scenes[1].roles[0].name,
                exact: true,
              })
              .click();
            await expect(activity.getByRole("status")).toContainText(
              lesson.interaction.scenes[1].roles[0].view,
            );
          } else {
            const first = activity.getByRole("button").first();
            await first.click();
            await expect(first).toHaveAttribute("aria-pressed", "true");
          }
          const transfer = page.locator("#world-transfer");
          await transfer.getByRole("button").first().click();
          await expect(transfer.getByRole("status")).toContainText(
            lesson.transfer.options[0].feedback,
          );
          await fit();
          exercised.push(lesson.id);
        }
        await page.goto(origin + "/world/lessons/test-paper-again");
        await page.getByRole("link", { name: "打开探索本" }).click();
        await expect(page.locator(".linked-lesson")).toContainText(
          "从认识世界",
        );
        await page
          .locator("#curiosity-question")
          .fill("怎样在家检查一张纸桥能承受多重？");
        await page.locator(".question-composer button[type=submit]").click();
        await page.getByRole("link", { name: /回到认识世界/ }).click();
        await expect(page).toHaveURL(
          /world\/lessons\/test-paper-again\/versions\/1\.0\.0$/,
        );
        await expect(page.getByText("课堂存档 · 1.0.0")).toBeVisible();
        await expect(
          page.getByRole("link", { name: "打开探索本" }),
        ).toHaveCount(0);
        await page.goto(
          origin + "/world/lessons/show-a-paper-bridge/versions/1.0.0",
        );
        await expect(page.getByText("课堂存档 · 1.0.0")).toBeVisible();
        await expect(
          page.getByRole("heading", { name: "纸桥做得好，怎样让别人看懂？" }),
        ).toBeVisible();
        await expect(
          page.getByRole("link", { name: "打开目前的课堂" }),
        ).toBeVisible();
        await page.goto(
          origin + "/world/lessons/test-paper-again/versions/99.0.0",
        );
        await expect(
          page.getByRole("heading", { name: "这个课程版本暂时无法打开" }),
        ).toBeVisible();
        await page.goto(origin + "/world/concepts/WC-0099");
        await expect(
          page.getByRole("heading", { name: "这个页面暂时没有开放" }),
        ).toBeVisible();
        await page.goto(origin + "/world/domains/rules");
        await expect(
          page.getByRole("heading", { name: "规则研究所" }),
        ).toBeVisible();
        await page.getByRole("link", { name: /球场只剩十分钟/ }).click();
        await page.getByRole("link", { name: /了解「公平/ }).click();
        await expect(
          page.getByRole("heading", { name: "公平的多种含义" }),
        ).toBeVisible();
      } else {
        await page.goto(origin + "/world/lessons/borrow-a-ruler");
        const scene = page.getByRole("button", { name: "关心朋友" });
        if (width < 800) await scene.tap();
        else await scene.click();
        await expect(page.getByText(/快交图了/)).toBeVisible();
        await page.screenshot({
          path: out + "/ruler-" + width + ".png",
          fullPage: true,
        });
      }
      if (width === 390) {
        await page.evaluate(() => {
          const world = [...document.styleSheets].find((sheet) =>
            sheet.href?.includes("/World-"),
          );
          if (!world) throw Error("WORLD_STYLES_MISSING");
          world.insertRule(
            "html {font-size:200% !important}",
            world.cssRules.length,
          );
        });
        await fit();
      }
      assert.deepEqual(await page.evaluate(() => window.worldPolicy), []);
      assert.deepEqual(writes, []);
      assert.deepEqual(external, []);
      rows.push(width);
    } catch (error) {
      await page.screenshot({
        path: out + "/failure-" + width + ".png",
        fullPage: true,
      });
      throw error;
    } finally {
      await ctx.close();
    }
  }
  assert.deepEqual(errors, []);
  const runtime = await fetch(origin + "/preview-api/v1/runtime").then(
    (response) => response.json(),
  );
  const summary = {
    widths: rows,
    lessons: exercised,
    writes: 0,
    externalRequests: 0,
    pageErrors: 0,
    buildSha: runtime.buildSha ?? runtime.commitSha,
  };
  writeFileSync(out + "/results.json", JSON.stringify(summary, null, 2) + "\n");
  console.log(JSON.stringify(summary));
} finally {
  await browser.close();
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
}
