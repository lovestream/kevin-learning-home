import test from 'node:test';
import assert from 'node:assert/strict';
import {startPreview} from '../../apps/preview/server.ts';
import {fixture} from './fixture.ts';
import {randomUUID} from 'node:crypto';
test('English HTTP is same-origin JSON-only, answer-free before attempt, no cookies or private APIs',async()=>{const f=await fixture(),s=await startPreview({enabled:true,port:0,englishContent:f.content}),a=s.address();if(!a||typeof a==='string')throw Error('NO_ADDRESS');const origin='http://127.0.0.1:'+a.port;const post=(body:unknown,headers:Record<string,string>={})=>fetch(origin+'/preview-api/v1/english/training',{method:'POST',headers:{'Content-Type':'application/json',...headers},body:typeof body==='string'?body:JSON.stringify(body)});try{const r=await fetch(origin+'/subjects/english');assert.equal(r.status,200);assert(r.headers.get('content-security-policy')?.includes("img-src 'self' blob:"));assert.equal(r.headers.get('set-cookie'),null);const c=await fetch(origin+'/preview-api/v1/english/catalog').then(r=>r.json());assert.equal(c.storage,'page-memory-only');assert.equal(c.reviewPersistence,false);assert(!JSON.stringify(c).includes('exerciseAnswers'));const start={action:'start',groupId:'synthetic-group',mode:'full'};const p=await post(start);assert.equal(p.status,200);const q=await p.json();assert(!JSON.stringify(q).includes('candy'));assert.equal((await post(start,{Origin:'https://foreign.invalid'})).status,403);assert.equal((await post(start,{'Sec-Fetch-Site':'cross-site'})).status,415);assert.equal((await post(start,{'Content-Type':'text/plain'})).status,415);assert.equal((await post('x'.repeat(17000))).status,413);assert.equal((await post('{bad')).status,400);assert.equal((await post({action:'answer',sessionId:q.sessionId,taskId:q.taskId,requestId:randomUUID(),answer:'candy',learnerId:'not-allowed'})).status,400);for(const path of ['/preview-api/v1/english/exerciseAnswers','/.english-family/bundle.json','/packages/english/training.ts','/private-api/v1/parent/records','/api/v1/wallet'])assert.equal((await fetch(origin+path)).status,404);const hash=Object.keys(f.content.bundle.media)[0];const im=await fetch(origin+hash);assert.equal(im.headers.get('content-type'),'image/webp');assert.equal(im.headers.get('set-cookie'),null);const math=await fetch(origin+'/subjects/math');assert(!math.headers.get('content-security-policy')?.includes('blob:'));}finally{s.closeAllConnections();await new Promise<void>(r=>s.close(()=>r()));f.cleanup();}});

test("English word search returns bounded word-card links by spelling and translated meaning", async () => {
  const f = await fixture();
  const server = await startPreview({ enabled: true, port: 0, englishContent: f.content });
  try {
    const origin = "http://127.0.0.1:" + (server.address() as {port:number}).port;
    const search = async (query: string) => {
      const response = await fetch(origin + "/preview-api/v1/english/search?" + new URLSearchParams({q:query}));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get("set-cookie"), null);
      return response.json();
    };
    const [word] = await search(" ＣＡＮＤＹ ");
    assert.deepEqual(Object.keys(word).sort(), ["bankId","bankTitle","book","groupId","id","meaning","word"]);
    assert.equal(word.word,"candy");
    assert.equal(word.groupId,"synthetic-group");
    assert.deepEqual(await search("糖果"),[word]);
    assert.deepEqual((await search("A")).map((hit: {word:string}) => hit.word),["a"]);
    assert.deepEqual(await search("xyznoanswer"),[]);
    assert.deepEqual(await search("a".repeat(101)),[]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((done) => server.close(() => done()));
    f.cleanup();
  }
});
