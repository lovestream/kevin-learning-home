// Actual family gateway, SQLite, image worker and Chromium; no request mocks.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { chromium,expect } from "@playwright/test";
import sharp from "sharp";
import { startFamily } from "../../apps/family/server.ts";
process.env.NODE_ENV="test";
const password="Synthetic browser parent phrase 2026!",root=fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(),"klh-family-browser-"))),out=".evidence/records/browser";
const sourceSha=execFileSync("git",["rev-parse","HEAD"],{encoding:"utf8"}).trim();
fs.rmSync(out,{recursive:true,force:true});
fs.mkdirSync(out,{recursive:true});
const worldDirectory=path.join(root,"world");
fs.cpSync(new URL("../../content/world/",import.meta.url),worldDirectory,{recursive:true});
const app=await startFamily({directory:path.join(root,"records"),worldDirectory,synthetic:true});
const family=await app.records.access.setup("synthetic-parent",password,"合成学习者");
app.records.importSnapshot(family.learnerId,"english",Buffer.from(JSON.stringify({schemaVersion:1,settings:{bank:"ket"},stats:{learned:999,coins:23},progress:{"synthetic-word":{dueAt:1790000000000}},orphanProgress:{"unmatched":{dueAt:null}}})),"synthetic-english-v1","wordquest-state-v1",0,randomUUID());
const browser=await chromium.launch(),rows=[],errors=[];
const login=async page=>{
  await page.goto(app.origin+"/parent");await page.getByLabel("家长账号",{exact:true}).fill("synthetic-parent");await page.getByLabel("家长密码",{exact:true}).fill(password);await page.getByRole("button",{name:"家长登录",exact:true}).click();await expect(page.getByRole("heading",{name:"看看想法怎样慢慢长出来"})).toBeVisible();
};
const enroll=async page=>{await login(page);await page.getByRole("button",{name:"允许这台设备学习"}).click();await expect(page.getByRole("status")).toContainText("这台设备已获允许");await page.getByRole("button",{name:"退出家长查看"}).click();await page.goto(app.origin+"/explore");await expect(page.getByRole("heading",{name:"今天，你好奇什么？"})).toBeVisible();};
try {
  for(const width of [360,390,768,1280,1440]) {
    const context=await browser.newContext({viewport:{width,height:960},reducedMotion:"reduce"}),page=await context.newPage();page.setDefaultTimeout(12000);
    page.on("pageerror",e=>errors.push(e.message));const external=[];page.on("request",r=>{if(new URL(r.url()).origin!==app.origin)external.push(r.url());});
    if(width===1440){
      await page.goto(app.origin+"/");
      await expect(page.locator(".experience-chip")).toHaveText("家庭学习入口");
      await expect(page.locator(".home-preview-note")).toContainText("设备经家长授权后可保存学习记录");
    }
    await page.goto(app.origin+"/explore");await expect(page.getByRole("heading",{name:"请家长允许这台设备"})).toBeVisible();assert.equal(await page.locator('input[type="password"]').count(),0);
    await enroll(page);
    if(width===1440){
      await login(page);
      await page.getByRole("button",{name:"开启统一积分与养成"}).click();
      await expect(page.getByRole("region",{name:"成长积分管理"})).toContainText("余额 0 分");
      await page.getByRole("button",{name:"退出家长查看"}).click();
      await page.goto(app.origin+"/world/lessons/trust-the-clock");
      await page.locator("#world-comparison button").first().click();
      await page.locator("#world-transfer button").first().click();
      await page.getByLabel("用自己的话记一句想法").fill("合成课堂想法：先问清归还时间。");
      await page.getByRole("button",{name:"保存本课记录"}).click();
      await expect(page.getByRole("status").filter({hasText:"课内记录已保存"})).toBeVisible();
      await page.reload();await expect(page.getByText(/最近一次保存于/)).toBeVisible();
      await login(page);
      const growth=page.getByRole("region",{name:"成长积分管理"});
      await growth.getByText(/认识世界 · 说到做到/).click();
      await growth.getByRole("button",{name:"确认过程，记 4 分"}).click();
      await expect(growth).toContainText("余额 4 分");
      const records=page.getByRole("region",{name:"认识世界学习记录"});
      await records.locator("summary").first().click();
      await expect(records).toContainText("合成课堂想法");
      await expect(records.getByRole("link",{name:"回看这一版课堂"})).toHaveAttribute("href","/world/lessons/trust-the-clock/versions/1.0.0");
      await page.getByText("编辑认识世界课程包",{exact:true}).click();
      await page.getByRole("button",{name:"载入当前课程包"}).click();
      await page.getByLabel("草稿版本号").fill("1.2.0");
      await page.getByRole("button",{name:"校验并查看差异"}).click();
      await expect(page.getByRole("button",{name:"导出校验后的草稿"})).toBeVisible();
      await page.getByText("按学生页面预览本课",{exact:true}).click();
      await expect(page.getByText(/草稿预览 · 1\.0\.0/)).toBeVisible();
      await page.locator("#world-comparison button").first().click();
      await page.getByText("按学生页面预览本课",{exact:true}).click();
      page.once("dialog",dialog=>void dialog.accept());
      await page.getByRole("button",{name:"确认发布",exact:true}).click();
      await expect(page.getByText("运行中 1.1.0 · 下次启动 1.2.0")).toBeVisible();
      await page.getByLabel("回退目标版本").selectOption("1.1.0");
      page.once("dialog",dialog=>void dialog.accept());
      await page.getByRole("button",{name:"确认回退",exact:true}).click();
      await expect(page.getByText("运行中 1.1.0 · 下次启动 1.1.0")).toBeVisible();
      await page.screenshot({path:out+"/world-1440.png",fullPage:true});
      await page.getByRole("button",{name:"退出家长查看"}).click();
      await page.goto(app.origin+"/subjects/math/lessons/G3-U01-B01?practice=warmup");
      const math=page.locator(".practice-panel");
      await expect(math).toContainText("作答保存在家庭档案");
      await math.getByRole("radio").first().check();
      await math.getByRole("button",{name:"完成首答，开始自查"}).click();
      await expect(math.getByRole("checkbox")).toHaveCount(3);
      for (const check of await math.getByRole("checkbox").all()) await check.check();
      await math.getByRole("button",{name:"提交最终答案"}).click();
      await expect(math.getByRole("status").filter({hasText:"获得 2 成长积分"})).toBeVisible();
      await page.goto(app.origin+"/growth");
      const wallet=page.locator("[data-growth-balance]");
      await expect(wallet).toHaveText("6");
      const installed=await (await page.request.get(app.origin+"/pet-media/index.json")).json();
      const pet=page.getByRole("button",{name:"摸摸咚咚羊"});
      if(installed.available){
        await expect(pet.locator("img")).toHaveAttribute("src","/pet-media/dongdong.png");
        const firstClip=installed.clips?.includes("dongdong-winter-lamb.mp3")
          ? "dongdong-winter-lamb.mp3" : "dongdong-good-day.mp3";
        const clip=page.waitForResponse(r=>r.url().endsWith("/pet-media/"+firstClip)&&r.ok());
        await pet.click();
        assert.equal((await clip).headers()["content-type"],"audio/mpeg");
        await expect.poll(()=>page.locator("audio").evaluate(a=>a.currentTime)).toBeGreaterThan(0);
        const slice=await page.request.get(app.origin+"/pet-media/dongdong-likes-you.mp3",{headers:{range:"bytes=0-9"}});
        assert.equal(slice.status(),206);
        assert.equal((await slice.body()).length,10);
        await page.getByRole("button",{name:"关闭宠物声音"}).click();
        await expect(page.getByRole("button",{name:"播放角色原声"})).toBeDisabled();
      }else{
        await pet.click();
        await expect(page.locator(".companion-bubble")).toHaveText("DongDong 是你的冬日暖羊咩！");
      }
      await page.getByRole("button",{name:"一起接星星"}).click();
      for(let star=1;star<=5;star++)
        await page.getByRole("button",{name:`接住第 ${star} 颗星星`}).click();
      await expect(page.getByText(/五颗星星都接住啦/)).toBeVisible();
      await expect(wallet).toHaveText("6");
      const berry=page.locator(".snack-grid article").filter({has:page.getByRole("heading",{name:"莓果",exact:true})});
      await berry.getByRole("button",{name:"2 积分兑换",exact:true}).click();
      await expect(wallet).toHaveText("4");
      await page.getByRole("button",{name:"喂点好吃的"}).click();
      const snack=page.locator("#pet-feeding-tray").getByRole("button",{name:"拿起莓果，背包有 1 份"});
      await snack.scrollIntoViewIfNeeded();
      const from=await snack.boundingBox();
      const room=await page.locator(".companion-stage").boundingBox();
      assert(from && room);
      const drop={x:room.x+room.width/2,y:room.y+room.height*0.6};
      await page.mouse.move(from.x+from.width-12,from.y+from.height/2);
      await page.mouse.down();
      await page.mouse.move(drop.x,drop.y,{steps:20});
      await page.mouse.move(drop.x+1,drop.y);
      await page.mouse.up();
      const meals=page.getByText(/一起吃过\s*1\s*份点心/);
      await expect(meals).toBeVisible();
      await page.reload();
      await expect(meals).toBeVisible();
      await expect(wallet).toHaveText("4");
      await page.getByRole("tab",{name:"伙伴图鉴"}).click();
      await expect(page.getByRole("heading",{name:"蜜蜂 DongDong"})).toBeVisible();
      await expect(page.getByRole("heading",{name:"鸭鸭 DongDong"})).toBeVisible();
      await page.getByRole("tab",{name:"布置小屋"}).click();
      await expect(page.getByRole("button",{name:/星夜小屋/})).toBeDisabled();
      await page.getByRole("tab",{name:"我们的回忆"}).click();
      await expect(page.getByText("咚咚羊吃了莓果")).toBeVisible();
      await page.getByText("查看积分明细",{exact:true}).click();
      await expect(page.locator(".pet-points-ledger")).toContainText("数学书房");
      await expect(page.locator(".pet-points-ledger")).toContainText("认识世界");
      await page.getByRole("tab",{name:"零食背包"}).click();
      let lost = false;
      await page.route("**/private-api/v1/learners/*/growth",async route=>{
        if (!lost && route.request().method()==="POST") {
          const response=await route.fetch();
          assert.equal(response.status(),200);
          lost=true;
          await route.abort("connectionreset");
        } else await route.continue();
      });
      await page.getByRole("button",{name:"2 积分兑换并喂莓果"}).click();
      await page.getByRole("button",{name:"重试上一次操作"}).click();
      await expect(wallet).toHaveText("2");
      await expect(page.getByText(/一起吃过\s*2\s*份点心/)).toBeVisible();
      await page.getByRole("button",{name:"2 学习积分，查看积分明细"}).click();
      await expect(page.locator(".pet-points-ledger")).toContainText("兑换并喂食");
      await expect(page.locator(".pet-points-ledger summary")).toBeFocused();
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.screenshot({path:out+"/growth-1440.png",fullPage:true});
      await page.goto(app.origin+"/explore");
    }
    const question=`合成探索 ${width}：纸桥换一种折法会怎样？`;
    await page.getByLabel("我想弄明白的问题",{exact:true}).fill(question);await page.getByRole("button",{name:"先留下这个问题"}).click();
    await expect(page.getByRole("heading",{name:question,exact:true})).toBeVisible();const url=page.url();
    await page.getByLabel("我的第一种想法",{exact:true}).fill("合成首猜：折起来可能更能承重，先观察再判断。");await page.getByRole("button",{name:"保存在家园",exact:true}).click();await expect(page.getByRole("status").filter({hasText:"已保存在家园"})).toBeVisible();
    await page.reload();await expect(page.locator(".first-thought")).toContainText("合成首猜");
    const png=await sharp({create:{width:32,height:20,channels:3,background:"#f6c848"}}).png().toBuffer();
    await page.getByLabel("选择照片",{exact:true}).setInputFiles({name:"synthetic.png",mimeType:"image/png",buffer:png});await expect(page.locator(".media-gallery img")).toHaveCount(1);
    await page.getByRole("button",{name:"观察与证据",exact:true}).click();await page.getByLabel("观察事实或资料原意",{exact:true}).fill("合成观察：纸桥折过以后形状发生变化，尚未证明更牢固。");await page.getByRole("button",{name:"保存在家园",exact:true}).click();await expect(page.getByRole("status").filter({hasText:"已保存在家园"})).toBeVisible();
    await page.getByRole("button",{name:"过程回看",exact:true}).click();await expect(page.locator(".explore-workbench")).toContainText("纸桥折过以后");
    await page.screenshot({path:out+`/project-${width}.png`,fullPage:true});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert.equal(await page.evaluate(()=>localStorage.length+sessionStorage.length),0);assert.equal(external.length,0);
    const projectId=new URL(url).searchParams.get("id");
    // Parent review polling must retain an active >10s comment and actual focus.
    await login(page);
    const summary=page.getByRole("region",{name:"各科记录保全情况"});
    await expect(summary).toContainText("词条记录 1 条");await expect(summary).toContainText("英语 V1 历史汇总");await expect(summary).not.toContainText("999");
    await summary.screenshot({path:out+`/records-${width}.png`});
    const panel=page.locator(".parent-project").filter({has:page.getByRole("heading",{name:question,exact:true})});
    const comment=panel.getByLabel("给孩子一个开放的问题",{exact:true});await comment.fill("合成家长建议：还可以怎样只改一个条件？");await comment.focus();
    await page.waitForTimeout(11000);await expect(comment).toHaveValue("合成家长建议：还可以怎样只改一个条件？");await expect(comment).toBeFocused();
    await panel.getByRole("button",{name:"留下家长建议"}).click();await expect(panel).toContainText("合成家长建议：还可以怎样只改一个条件？");
    await page.screenshot({path:out+`/parent-${width}.png`,fullPage:true});
    // A second authorized browser sees the same SQLite history, not browser storage.
    const other=await browser.newContext({viewport:{width,height:960}}),otherPage=await other.newPage();await enroll(otherPage);await otherPage.goto(url);await expect(otherPage.locator(".first-thought")).toContainText("合成首猜");
    await otherPage.getByRole("button",{name:"过程回看",exact:true}).click();await expect(otherPage.locator(".explore-workbench")).toContainText("合成家长建议");
    await page.getByText("家庭备份与设备管理",{exact:true}).click();
    page.once("dialog",d=>d.accept());await page.getByRole("button",{name:"撤销学习设备授权"}).click();await expect(otherPage.getByRole("heading",{name:"请家长允许这台设备"})).toBeVisible({timeout:10000});assert.equal(await otherPage.locator(".first-thought").count(),0);
    rows.push({width,status:"PASS",projectId,childPasswordRequired:false,firstThoughtAfterReload:true,twoAuthorizedBrowsers:true,parentFocusOverTwoRechecks:true,revocationMasked:true,externalRequests:0});
    await other.close();await context.close();
  }
  assert.deepEqual(errors,[]);fs.writeFileSync(out+"/result.json",JSON.stringify({sourceSha,status:"PASS_FIVE_WIDTHS_PRIVATE_SYNTHETIC",rows,realData:false,physicalDevices:"NOT_RUN"},null,2)+"\n");console.log("PASS: five widths, actual SQLite persistence, media, two devices, >10s parent focus and revocation masking");
}catch(e){fs.writeFileSync(out+"/failure.txt",String(e));for(const [i,c]of browser.contexts().entries())for(const [j,p]of c.pages().entries()){await p.screenshot({path:out+`/failure-${i}-${j}.png`,fullPage:true}).catch(()=>{});fs.writeFileSync(out+`/failure-${i}-${j}.txt`,await p.locator("body").innerText());}throw e;}
finally{await browser.close();await app.close();fs.rmSync(root,{recursive:true,force:true});}
