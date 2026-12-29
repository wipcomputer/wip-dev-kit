// Run from a clean clone. Examples and protocol tests use fictional local data.
import { execFileSync } from 'node:child_process';
for (const test of ['docs.mjs', 'catalog.mjs', 'generated.mjs', 'ai-disclosure.mjs', 'examples.mjs', 'site.mjs', '../apple/tests/run.mjs', '../web-mcp/tests/run.mjs', '../ask/tests/run.mjs', '../barbary/tests/run.mjs']) {
  const script = new URL(test, import.meta.url);
  execFileSync(process.execPath, ['--', script.pathname.split('/').at(-1)], {
    cwd: new URL('.', script), stdio: 'inherit'
  });
}
