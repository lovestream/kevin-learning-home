import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';

test('browser bootstrap inherited by a 48MiB image worker does not load the browser framework', async () => {
  const preload = fileURLToPath(new URL('../english/mac-browser.mjs', import.meta.url));
  const worker = new Worker(`const {parentPort}=require('node:worker_threads'); const sharp=require('sharp');
    sharp({create:{width:32,height:20,channels:3,background:'#f6c848'}}).png().toBuffer()
      .then(async bytes=>parentPort.postMessage((await sharp(bytes).metadata()).width));`, {
    eval: true, execArgv: ['--import', preload], resourceLimits: { maxOldGenerationSizeMb: 48 },
  });
  try {
    const width = await new Promise((resolve, reject) => {
      worker.once('message', resolve); worker.once('error', reject);
      worker.once('exit', code => { if (code) reject(Error('worker exited ' + code)); });
    });
    assert.equal(width, 32);
  } finally { await worker.terminate(); }
});
