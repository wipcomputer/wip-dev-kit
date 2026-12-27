import { checkGenerated } from '../web/generated-files/check-generated.mjs';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const root = mkdtempSync(join(tmpdir(), 'example-'));
const write = (name, text) => {
  mkdirSync(join(root, name, '..'), { recursive: true });
  writeFileSync(join(root, name), text);
};
const check = () => checkGenerated({root, script:'build.mjs', inputs:['build.mjs','source.txt'], outputs:['index.md']});
try {
  write('build.mjs', "import {copyFileSync} from 'node:fs'; copyFileSync('source.txt','index.md')");
  write('source.txt', 'Oak');
  assert.throws(check, /Missing or stale: index.md/);
  write('index.md', 'Oak');
  assert.equal(check(), 1);
  write('source.txt', 'Pine');
  assert.throws(check, /Missing or stale: index.md/);
  assert.equal(readFileSync(join(root, 'index.md'), 'utf8'), 'Oak');
  write('build.mjs', '');
  assert.throws(check, /Missing or stale/);
  write('build.mjs', 'process.exit(1)');
  assert.throws(check, /Build failed/);

  // Write-only output inside an input directory must fail if the generator skips writing it.
  write('data/input.txt', 'Cedar');
  write('data/out.json', '{"name":"Cedar"}\n');
  write('build-dir.mjs', '');
  assert.throws(
    () => checkGenerated({ root, script: 'build-dir.mjs', inputs: ['build-dir.mjs', 'data'], outputs: ['data/out.json'] }),
    /Missing or stale: data\/out\.json/
  );
  write('build-dir.mjs', "import {readFileSync, writeFileSync} from 'node:fs'; writeFileSync('data/out.json', JSON.stringify({name: readFileSync('data/input.txt','utf8').trim()}) + '\\n');");
  assert.equal(
    checkGenerated({ root, script: 'build-dir.mjs', inputs: ['build-dir.mjs', 'data'], outputs: ['data/out.json'] }),
    1
  );

  // Nested file input and explicit inPlace output.
  write('src/word.txt', 'Birch');
  write('page.html', '<p><!--slot-->Birch<!--/slot--></p>\n');
  write('build-inplace.mjs', "import {readFileSync, writeFileSync} from 'node:fs'; const w = readFileSync('src/word.txt','utf8').trim(); const h = readFileSync('page.html','utf8'); writeFileSync('page.html', h.replace(/<!--slot-->[\\s\\S]*?<!--\\/slot-->/, '<!--slot-->' + w + '<!--/slot-->'));");
  assert.equal(
    checkGenerated({ root, script: 'build-inplace.mjs', inputs: ['build-inplace.mjs', 'src/word.txt', 'page.html'], outputs: ['page.html'], inPlace: ['page.html'] }),
    1
  );
  // inPlace path must appear in outputs.
  assert.throws(
    () => checkGenerated({ root, script: 'build-inplace.mjs', inputs: ['build-inplace.mjs', 'src/word.txt', 'page.html'], outputs: ['data/out.json'], inPlace: ['page.html'] }),
    /inPlace path must be listed in outputs/
  );
  // Nested file input beneath a symlinked parent directory must be rejected.
  const ext = mkdtempSync(join(tmpdir(), 'example-ext-'));
  try {
    writeFileSync(join(ext, 'secret.txt'), 'nope');
    symlinkSync(ext, join(root, 'linkdir'));
    assert.throws(
      () => checkGenerated({ root, script: 'build.mjs', inputs: ['build.mjs', 'linkdir/secret.txt'], outputs: ['index.md'] }),
      /Unexpected symlink/
    );
  } finally {
    rmSync(ext, { recursive: true, force: true });
  }
} finally {
  rmSync(root, { recursive:true, force:true });
}
