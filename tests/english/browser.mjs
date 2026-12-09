import fs from 'node:fs';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {chromium,expect} from '@playwright/test';
import {startPreview} from '../../apps/preview/server.ts';
import {fixture} from './fixture.ts';
const f=await fixture(),server=await startPreview({enabled:true,port:0,englishContent:f.content}),origin='http://127.0.0.1:'+server.address().port,out='.evidence/english/synthetic';
fs.mkdirSync(out,{recursive:true});const browser=await chromium.launch(),results=[],errors=[];
try{
 for(const width of [390,768,1280]){
  const context=await browser.newContext({viewport:{width,height:960},hasTouch:width<=768,reducedMotion:'reduce'}),page=await context.newPage();page.setDefaultTimeout(12000);
  await context.addInitScript(()=>{Object.defineProperty(Crypto.prototype,'randomUUID',{value:undefined,configurable:true});Object.defineProperty(Crypto.prototype,'subtle',{get:()=>undefined,configurable:true});});
  await context.addInitScript(()=>{if('speechSynthesis' in window)Object.defineProperty(speechSynthesis,'getVoices',{value:()=>[],configurable:true});});
  await context.tracing.start({screenshots:true,snapshots:true});const external=[],packPosts=[];let packPhase=false;
  page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(!r.url().startsWith(origin)&&!r.url().startsWith('blob:'))external.push(r.url());if(packPhase&&r.method()==='POST')packPosts.push(r.url());});
  const fit=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'ENGLISH_OVERFLOW_'+width);
  try{
   await page.goto(origin+'/subjects/english');await expect(page.getByRole('heading',{name:"今天学英语"})).toBeVisible();await page.getByRole('button',{name:'学习导航',exact:true}).click();assert.equal(await page.getByRole('complementary',{name:'学习导航面板'}).getByRole('navigation',{name:'学习路径',exact:true}).count(),0);await page.getByRole('button',{name:'关闭学习导航',exact:true}).click();await fit();await page.screenshot({path:out+'/books-'+width+'.png',fullPage:true});
   if(width===1280){
    await page.getByRole('link',{name:'看一组词卡',exact:true}).click();
    await expect(page.locator('[data-word-card] h2')).toBeVisible();
    await page.getByRole('button',{name:'下一张',exact:true}).click();
    const currentWord=await page.locator('[data-word-card] h2').textContent();
    await page.getByRole('link',{name:'英语天地',exact:true}).last().click();
    await page.getByRole('link',{name:'继续看词卡'}).click();
    await expect(page.locator('[data-word-card] h2')).toHaveText(currentWord);
    await page.getByRole('link',{name:'英语天地',exact:true}).last().click();
    await page.getByRole('link',{name:'直接拼写这一组'}).click();
    await expect(page.locator('[data-english-quiz]')).toBeVisible();
    await page.getByRole('link',{name:'英语天地',exact:true}).last().click();
   }
   await page.locator('.english-bank').first().click();await page.locator('.english-groups a').first().click();await expect(page.locator('[data-word-card] h2')).toHaveText('candy');await expect(page.locator('[data-word-card] img')).toBeVisible();assert(await page.locator('[data-word-card] img').evaluate(e=>e.naturalWidth>0));
   await page.getByRole('button',{name:'听单词',exact:true}).click();await expect(page.locator('.english-speech-status')).toContainText(/英语语音|系统发音/);await page.screenshot({path:out+'/card-'+width+'.png',fullPage:true});
   if(width===1280){
    await page.evaluate(()=>{ const words=[];window.__spokenCardParts=words;
      window.SpeechSynthesisUtterance=class { constructor(text){this.text=text;} };
      Object.defineProperty(speechSynthesis,'getVoices',{value:()=>[{lang:'en-GB'}],configurable:true});
      Object.defineProperty(speechSynthesis,'speak',{value:u=>{words.push(u.text);setTimeout(()=>u.onend?.(),0);},configurable:true});});
    const displayed=await page.locator('[data-word-card] h2').textContent();
    const definition=await page.locator('[data-word-card] .english-definition').textContent();
    await page.getByRole('button',{name:'连读',exact:true}).click();
    await expect.poll(()=>page.evaluate(()=>window.__spokenCardParts)).toEqual([displayed,definition,await page.locator('[data-word-card] blockquote').evaluate(node=>node.firstChild.textContent)]);
    await page.getByLabel('跳到本组词卡').selectOption('1');
    await expect(page.getByRole('progressbar',{name:'词卡位置'})).toHaveAttribute('value','2');
    await page.getByRole('button',{name:'上一张',exact:true}).click();
    await expect(page.locator('[data-word-card] h2')).toHaveText(displayed);
   }
   await page.getByRole('button',{name:'加入本次收藏',exact:true}).click();await expect(page.getByRole('button',{name:'移出本次收藏',exact:true})).toHaveAttribute('aria-pressed','true');
   await page.getByRole('button',{name:'直接完整拼写',exact:true}).click();const quiz=page.locator('[data-english-quiz]');await expect(quiz).toBeVisible();assert(!((await quiz.textContent()).includes('candy')));assert.equal(await quiz.locator('input').inputValue(),'');assert(!((await quiz.innerHTML()).includes('synthetic-candy')));
   let dropped=false;await page.route('**/preview-api/v1/english/training',async route=>{const b=route.request().postDataJSON();if(!dropped&&b.action==='answer'){dropped=true;await route.fetch();await route.abort('failed');}else await route.continue();});await quiz.getByRole('textbox').fill('sweet');await quiz.getByRole('button',{name:'确认这次答案'}).click();await expect(quiz.getByRole('button',{name:'重试刚才提交',exact:true})).toBeVisible();await expect(quiz.getByRole('textbox')).toBeDisabled();await quiz.getByRole('button',{name:'重试刚才提交',exact:true}).click();await expect(quiz).toContainText('意思接近');await expect(quiz).toContainText('首答：sweet');await page.screenshot({path:out+'/wrong-'+width+'.png',fullPage:true});
   await quiz.getByRole('button',{name:'给一个首字母提示'}).click();await expect(quiz).toContainText('首字母：c');await quiz.getByRole('textbox').fill('candy');await quiz.getByRole('button',{name:'确认这次答案'}).click();await expect(quiz).toContainText('这次订正正确');await expect(quiz).toContainText('首答：sweet');await quiz.getByRole('button',{name:'下一题',exact:true}).click();
   for(const [i,w] of ['color','a','pencil'].entries()){if(i===0)await quiz.getByRole('button',{name:'听读音',exact:true}).click();await quiz.getByRole('textbox').fill(w);await quiz.getByRole('button',{name:'确认这次答案'}).click();await expect(quiz).toContainText(i===0?'借助帮助答对了':'首答正确');await quiz.getByRole('button',{name:i===2?'查看本次结果':'下一题',exact:true}).click();}
   await expect(page.locator('[data-english-result]')).toContainText('2 次完整拼写首答正确');const recall=page.locator('.english-result-recall');
   await expect(recall).toContainText('回看这组做错过的词');
   await expect(recall.getByRole('button')).toHaveCount(1);
   await recall.getByRole('button',{name:'candy',exact:true}).click();
   await expect(page.locator('[data-word-card] h2')).toHaveText('candy');
   await page.getByRole('button',{name:'教材练习',exact:true}).click();const inputs=page.locator('.english-workbook-inputs input');await inputs.nth(0).fill('b');await inputs.nth(1).fill('blue');await page.getByRole('button',{name:'核对这一页'}).click();await expect(page.locator('.english-workbook')).toContainText('再检查这题');await inputs.nth(0).fill('a');await inputs.nth(1).fill('color');await page.getByRole('button',{name:'核对这一页'}).click();await expect(page.locator('.english-workbook-inputs')).toContainText('这题正确');await fit();
   if(width<=900)await page.getByRole('button',{name:'学习导航',exact:true}).click();await page.getByRole('navigation',{name:'英语活动'}).getByRole('link',{name:'本次回顾',exact:true}).click();await expect(page.locator('.english-word-list')).toContainText('candy');await expect(page.locator('.english-page')).toContainText('完整拼写首答 4 次，无辅助首答正确 2 次');await page.locator('.english-word-list a').click();await expect(page.locator('[data-word-card] h2')).toHaveText('candy');await page.goBack();await expect(page.getByRole('heading',{name:'本次回顾',exact:true})).toBeVisible();
   await page.reload();await expect(page.getByRole('heading',{name:'本次回顾',exact:true})).toBeVisible();await expect(page.locator('.english-empty')).toContainText('暂时没有错词');assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
   if(width<=900)await page.getByRole('button',{name:'学习导航',exact:true}).click();await page.getByRole('navigation',{name:'英语活动'}).getByRole('link',{name:'生词包',exact:true}).click();packPhase=true;const media=f.content.media(Object.keys(f.content.bundle.media)[0]);const pack={format:'kevin-word-quest-ai-pack',version:1,title:'Synthetic practice',words:[{word:'candy',partOfSpeech:'n.',ipa:'/x/',lemma:'candy',definition:'A sweet food.',example:'I like candy.',memoryTip:'Say it slowly.',spellingChunks:['can','dy'],image:'data:image/webp;base64,'+media.bytes.toString('base64')}]};await page.locator('input[type=file]').setInputFiles({name:'synthetic.wordpack.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(pack))});await expect(page.getByRole('heading',{name:'Synthetic practice'})).toBeVisible();await expect(page.locator('.english-card img')).toBeVisible();await page.getByRole('button',{name:'确认所选词，开始本次训练'}).click();await context.setOffline(true);for(let i=0;i<2;i++){await page.locator('[data-english-quiz]').getByRole('textbox').fill('candy');await page.getByRole('button',{name:'确认这次答案'}).click();await page.getByRole('button',{name:i===0?'下一题':'查看本次结果',exact:true}).click();}await expect(page.locator('[data-english-result]')).toBeVisible();await context.setOffline(false);assert.equal(packPosts.length,0,'PRIVATE_PACK_MUST_NEVER_UPLOAD');await fit();
   await page.screenshot({path:out+'/pack-local-'+width+'.png',fullPage:true});assert.equal(external.length,0);assert.deepEqual(await page.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
   results.push({width,firstAnswerPreserved:true,semanticAlternativeRejected:true,workbookCorrection:true,packOfflineNoUpload:true,refreshClears:true,noOverflow:true,noExternalRequests:true});
  }catch(e){await page.screenshot({path:out+'/FAIL-'+width+'.png',fullPage:true});throw e;}finally{await context.tracing.stop({path:out+'/trace-'+width+'.zip'});await context.close();}
 }
 assert.deepEqual(errors,[]);const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();fs.writeFileSync(out+'/report.json',JSON.stringify({status:'PASS',sourceSha:sha,syntheticOnly:true,results},null,2)+'\n');console.log(JSON.stringify({status:'PASS',widths:results.map(r=>r.width),syntheticOnly:true}));
}finally{await browser.close();await new Promise(r=>server.close(r));f.cleanup();}
