// Run a trusted Node generator in a disposable copy. This is not a sandbox.
import { cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export function checkGenerated({ root, script, inputs, outputs, inPlace = [], timeout = 60000 }) {
  if (!outputs.length) throw Error('Specify at least one generated file');
  for (const file of [script, ...inputs, ...outputs, ...inPlace]) {
    if (!file || /[:\\]/.test(file) || file.split('/').some(p => !p || p === '.' || p === '..'))
      throw Error('Expected a relative project path: ' + file);
  }
  const outputSet = new Set(outputs);
  for (const file of inPlace) {
    if (!outputSet.has(file)) throw Error('inPlace path must be listed in outputs: ' + file);
  }
  const inPlaceSet = new Set(inPlace);
  const excluded = new Set(outputs.filter(file => !inPlaceSet.has(file)).map(file => join(root, file)));
  const copy = mkdtempSync(join(tmpdir(), 'generated-'));
  try {
    for (const input of inputs) {
      let cur = root;
      for (const seg of input.split('/')) {
        cur = join(cur, seg);
        if (lstatSync(cur).isSymbolicLink()) throw Error('Unexpected symlink: ' + cur);
      }
      const src = join(root, input);
      const dest = join(copy, input);
      mkdirSync(dirname(dest), { recursive: true });
      cpSync(src, dest, {
        recursive: true,
        filter(source) {
          if (lstatSync(source).isSymbolicLink()) throw Error('Unexpected symlink: ' + source);
          if (excluded.has(source)) return false;
          return true;
        }
      });
    }
    const run = spawnSync(process.execPath, ['--', script], { cwd: copy, timeout, encoding: 'utf8' });
    if (run.error) throw run.error;
    if (run.status !== 0 || run.stderr.trim())
      throw Error('Build failed: ' + (run.stderr || run.stdout || run.signal || run.status));
    const stale = outputs.filter(file => {
      try {
        return !readFileSync(join(root, file)).equals(readFileSync(join(copy, file)));
      } catch { return true; }
    });
    if (stale.length) throw Error('Missing or stale: ' + stale.join(', ') + '. Run node ' + script);
    return outputs.length;
  } finally {
    rmSync(copy, { recursive: true, force: true });
  }
}
