# Check generated files

Copy [check-generated.mjs](check-generated.mjs) with the kit license. Use Node 22 or later. Call the same check in tests and before transferring a release.

```js
import { checkGenerated } from './check-generated.mjs';
checkGenerated({
  root: process.cwd(),
  script: 'scripts/build.mjs',
  inputs: ['scripts', 'content', 'mcp/config.json', 'index.html'],
  outputs: ['index.md', 'llms.txt', 'content/derived.json', 'index.html'],
  inPlace: ['index.html']
});
```

Supply a trusted generator and its required inputs. Nested file inputs (such as `mcp/config.json`) have their parent folders created in the temporary directory. Every declared output is excluded from the temporary copy unless it is also listed in `inPlace`, so a write-only output living inside an input directory still fails if the generator skips writing it. Every `inPlace` path must also appear in `outputs`. The generator must exit successfully without stderr within 60 seconds. A failure throws and the temporary copy is removed. Never run unreviewed scripts with deploy credentials.

Run the [standalone example](../../tests/generated.mjs) with `node tests/generated.mjs` from the kit root.
