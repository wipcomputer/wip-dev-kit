// Validate catalog.json schema, file links, enum integrity, cross-references, and RECIPES.md anchors.
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const raw = readFileSync(join(root, 'catalog.json'), 'utf8');
const catalog = JSON.parse(raw);

// Deterministic formatting (2-space indent + trailing newline) and zero private/red-flag strings.
assert.equal(raw, JSON.stringify(catalog, null, 2) + '\n', 'catalog.json must be canonically formatted');
const privateSuffix = '-' + 'private';
for (const forbidden of [
  new RegExp('file' + '://', 'i'),
  /\.ts\.net\b/i,
  new RegExp('/' + 'Users/'),
  new RegExp('wip-dev-kit' + privateSuffix),
  new RegExp('ptb-website' + privateSuffix),
  /claude\.ai\/new/i,
  /chatgpt\.com\/\?q=/i,
]) {
  assert.ok(!forbidden.test(raw), `catalog.json must not match forbidden pattern ${forbidden}`);
}

assert.equal(catalog.schemaVersion, 1);
assert.equal(catalog.kit.license, 'MIT');

const readinessKeys = new Set(Object.keys(catalog.readinessLevels));
assert.deepEqual(
  [...readinessKeys].sort(),
  ['design-spec', 'experimental', 'ready-to-use', 'requires-integration', 'requires-server']
);
const compatKeys = new Set(catalog.compatibilityStatuses);
assert.deepEqual(
  [...compatKeys].sort(),
  ['requires-adaptation', 'unknown', 'unsupported', 'verified']
);

function assertRepoFile(relPath, label) {
  assert.equal(typeof relPath, 'string', `${label} must be a string`);
  assert.ok(relPath && !relPath.startsWith('/') && !relPath.includes('..'), `${label} must be a clean relative path: ${relPath}`);
  assert.ok(/^[\x20-\x7e]+$/.test(relPath), `${label} path must be ASCII: ${relPath}`);
  const st = statSync(join(root, relPath));
  assert.ok(st.isFile(), `${label} must point to a regular file: ${relPath}`);
}

assertRepoFile(catalog.kit.licenseFile, 'kit.licenseFile');
assertRepoFile(catalog.kit.trademarkFile, 'kit.trademarkFile');
assertRepoFile(catalog.kit.agentGuide, 'kit.agentGuide');
assertRepoFile(catalog.kit.recipesFile, 'kit.recipesFile');

assert.equal(catalog.features.length, 18, 'expected exactly 18 supported features');
const ids = new Set();
for (const f of catalog.features) {
  assert.ok(f.id && /^[a-z0-9-]+$/.test(f.id), `invalid feature id: ${f.id}`);
  assert.ok(!ids.has(f.id), `duplicate feature id: ${f.id}`);
  ids.add(f.id);
  assert.ok(f.name && f.intent && f.category, `missing core fields on ${f.id}`);
  assert.ok(Array.isArray(f.aliases) && f.aliases.length >= 2, `aliases required on ${f.id}`);
  assert.ok(readinessKeys.has(f.readiness) && f.readiness !== 'experimental', `invalid supported readiness on ${f.id}: ${f.readiness}`);
  assert.ok(f.runtimeRequirement && f.dependencies && f.hostRequirements, `missing requirements on ${f.id}`);
  assert.ok(/^\d+\.\d+\.\d+$/.test(f.version), `version must be semver independent of commit SHA on ${f.id}: ${f.version}`);
  for (const stack of ['staticHtml', 'spaReact', 'ssgAstroNext', 'wordpress']) {
    assert.ok(compatKeys.has(f.compatibility?.[stack]), `invalid compatibility.${stack} on ${f.id}`);
  }
  assert.ok(f.compatibility.routing && f.compatibility.clientNav, `missing routing/clientNav compatibility on ${f.id}`);
  assert.ok(Array.isArray(f.sourceFiles) && f.sourceFiles.length > 0, `sourceFiles required on ${f.id}`);
  for (const sf of f.sourceFiles) assertRepoFile(sf, `${f.id}.sourceFiles`);
  assertRepoFile(f.licenseFile, `${f.id}.licenseFile`);
  assertRepoFile(f.agentGuide, `${f.id}.agentGuide`);
  if (f.demoPath !== null) assertRepoFile(f.demoPath, `${f.id}.demoPath`);
  if (f.liveExample !== null) {
    assert.ok(f.liveExample.startsWith('https://parkertoddbrooks.com/'), `liveExample must point to parkertoddbrooks.com on ${f.id}`);
  }
  assert.ok(f.verification?.command && f.verification?.expected, `verification required on ${f.id}`);
  assert.ok(Array.isArray(f.acceptanceCriteria) && f.acceptanceCriteria.length >= 3, `acceptanceCriteria required on ${f.id}`);
}

for (const f of catalog.features) {
  for (const relId of f.related) {
    assert.ok(ids.has(relId) && relId !== f.id, `invalid related id ${relId} on ${f.id}`);
  }
}

assert.ok(Array.isArray(catalog.experiments) && catalog.experiments.length === 1, 'expected 1 experiment');
for (const exp of catalog.experiments) {
  assert.equal(exp.readiness, 'experimental');
  assertRepoFile(exp.agentGuide, `${exp.id}.agentGuide`);
  assertRepoFile(exp.licenseFile, `${exp.id}.licenseFile`);
  for (const sf of exp.sourceFiles) assertRepoFile(sf, `${exp.id}.sourceFiles`);
}

const recipesMd = readFileSync(join(root, catalog.kit.recipesFile), 'utf8');
const recipeHeadings = new Set(
  [...recipesMd.matchAll(/^## (.+)$/gm)].map(m =>
    m[1].trim().toLowerCase().replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-')
  )
);

assert.equal(catalog.recipes.length, 7, 'expected 7 recipes');
const recipeIds = new Set();
for (const r of catalog.recipes) {
  assert.ok(r.id && !recipeIds.has(r.id), `duplicate/invalid recipe id: ${r.id}`);
  recipeIds.add(r.id);
  assert.ok(readinessKeys.has(r.readiness), `invalid recipe readiness on ${r.id}`);
  assert.ok(Array.isArray(r.features) && r.features.length >= 2, `recipe ${r.id} needs >= 2 features`);
  for (const fid of r.features) assert.ok(ids.has(fid), `unknown feature ${fid} in recipe ${r.id}`);
  assert.ok(recipeHeadings.has(r.guideAnchor), `missing ## heading for anchor ${r.guideAnchor} in RECIPES.md`);
  assert.ok(r.goal && r.notes && r.verification, `missing prose fields on recipe ${r.id}`);
}

// Verify every feature guide is referenced from root README.md and SKILL.md.
const readme = readFileSync(join(root, 'README.md'), 'utf8');
const skill = readFileSync(join(root, 'SKILL.md'), 'utf8');
assert.ok(readme.includes('catalog.json') && readme.includes('RECIPES.md'), 'README.md must link catalog.json and RECIPES.md');
assert.ok(skill.includes('catalog.json') && skill.includes('RECIPES.md'), 'SKILL.md must link catalog.json and RECIPES.md');
for (const f of catalog.features) {
  assert.ok(readme.includes(f.agentGuide), `README.md missing guide link ${f.agentGuide} for ${f.id}`);
  assert.ok(skill.includes(f.agentGuide), `SKILL.md missing guide link ${f.agentGuide} for ${f.id}`);
}

console.log(`PASS catalog (${catalog.features.length} features, ${catalog.experiments.length} experiment, ${catalog.recipes.length} recipes)`);
