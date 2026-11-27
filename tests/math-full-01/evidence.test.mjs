// Negative fixtures only: a stale run must never publish current acceptance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
const archive = fileURLToPath(new URL('../../scripts/math-full-01/archive.mjs', import.meta.url));
for (const stale of ['browser', 'checkpoint']) {
  test(`${stale} evidence from before a source change cannot be archived`, () => {
    const root = mkdtempSync(join(tmpdir(), 'klh-stale-evidence-'));
    const write = (path, value) => { mkdirSync(join(root, path, '..'), { recursive: true }); writeFileSync(join(root, path), JSON.stringify(value)); };
    try {
      const current = 'current reviewed harness';
      writeFileSync(join(root, 'harness.mjs'), current);
      const digest = createHash('sha256').update(current).digest('hex');
      for (const [name, count] of [['browser', 210], ['checkpoint', 30]]) write(`.evidence/math-full-01/${name}.json`, {
        status: 'PASS', filtered: name === 'checkpoint', results: Array.from({ length: count }, () => ({ pass: true })),
        execution: { files: { 'harness.mjs': name === stale ? '0'.repeat(64) : digest } },
      });
      write('apps/preview/content/catalog.json', { lessons: [] });
      write('docs/implementation/evidence/math-full-01/field-mappings.json', []);
      const r = spawnSync(process.execPath, [archive], { cwd: root, encoding: 'utf8' });
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, stale === 'browser' ? /MEASURED_BROWSER_SOURCE_CHANGED/ : /CHECKPOINT_SOURCE_CHANGED/);
      assert.equal(existsSync(join(root, 'docs/implementation/evidence/math-full-01/lessons-coverage.json')), false);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
}
