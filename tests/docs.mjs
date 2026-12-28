// Verify supported Markdown docs use concrete file links instead of folder stubs.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function walkMarkdown(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules' || (dir === root && entry.name === 'experiments')) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (dir === join(root, 'site') && entry.name === 'dist') continue;
      walkMarkdown(full, out);
    } else if (entry.isFile() && entry.name.endsWith('.md')) out.push(full);
  }
  return out;
}

function stripFrontmatter(text) {
  if (!text.startsWith('---\n')) return text;
  const end = text.indexOf('\n---\n', 4);
  return end >= 0 ? text.slice(end + 5) : text;
}

const files = walkMarkdown(root);
assert.ok(files.length > 0, 'expected Markdown files');

const readme = readFileSync(join(root, 'README.md'), 'utf8');
assert.ok(
  readme.includes('https://raw.githubusercontent.com/wipcomputer/wip-dev-kit/main/SKILL.md'),
  'README.md must include raw.githubusercontent.com SKILL.md URL'
);

const errors = [];
for (const file of files) {
  const relFile = file.slice(root.length + 1);
  const lines = stripFrontmatter(readFileSync(file, 'utf8')).split('\n');
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const clean = line.replace(/`[^`]*`/g, '');
    if (clean.includes('github.com/wipcomputer/wip-dev-kit/tree/')) {
      errors.push(`${relFile}:${i + 1}: folder link github.com/wipcomputer/wip-dev-kit/tree/`);
    }
    const linkRe = /\[[^\]]*\]\(([^)]+)\)/g;
    let m;
    while ((m = linkRe.exec(clean))) {
      const target = m[1].trim().split(/\s+/)[0];
      if (/^(https?:|mailto:|#)/i.test(target)) continue;
      const pathPart = target.split('#', 1)[0].split('?', 1)[0];
      if (!pathPart) continue;
      const resolved = resolve(dirname(file), pathPart);
      let st;
      try {
        st = statSync(resolved);
      } catch {
        errors.push(`${relFile}:${i + 1}: missing relative target ${target}`);
        continue;
      }
      if (!st.isFile()) {
        errors.push(`${relFile}:${i + 1}: relative link must point to a file, not a directory: ${target}`);
      }
    }
  }
}

assert.deepEqual(errors, [], errors.join('\n'));
console.log(`PASS docs (${files.length} Markdown files checked)`);
