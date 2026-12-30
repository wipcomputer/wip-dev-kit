#!/usr/bin/env node
// Deterministic static builder for the WIP Computer Dev Kit showcase (kit.wip.computer).
// Zero external dependencies. Copies exact advertised Dev Kit files and generates static-only
// agent discovery surfaces (agents.mcp = false) into site/dist/ (or --out <dir>).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAgentSurfaces } from '../web-mcp/server/agent-surfaces.mjs';

const SITE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(SITE_DIR, '..');

function parseOutDir(argv) {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) return path.resolve(argv[i + 1]);
  }
  return path.join(SITE_DIR, 'dist');
}

function copyFile(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function writeFile(dest, content) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, content, 'utf8');
}

export function assertSafeOutDir(outDir) {
  const resolved = path.resolve(outDir);
  const parsed = path.parse(resolved);
  if (resolved === parsed.root) throw new Error(`Refusing unsafe output directory: ${resolved}`);
  for (const protectedDir of [REPO_ROOT, SITE_DIR]) {
    if (resolved === protectedDir || protectedDir.startsWith(resolved + path.sep)) {
      throw new Error(`Refusing output directory overlapping repository: ${resolved}`);
    }
  }
  let st = null;
  try {
    st = fs.lstatSync(resolved);
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
  }
  if (st) {
    if (st.isSymbolicLink() || !st.isDirectory()) {
      throw new Error(`Refusing non-directory or symlink output path: ${resolved}`);
    }
    const entries = fs.readdirSync(resolved);
    if (entries.length > 0) {
      const hasBuildSignature = fs.existsSync(path.join(resolved, 'catalog.json'))
        && fs.existsSync(path.join(resolved, 'site.js'))
        && fs.existsSync(path.join(resolved, 'kit', 'highlight-to-share.js'))
        && !fs.existsSync(path.join(resolved, '.git'));
      if (!hasBuildSignature) {
        throw new Error(`Refusing to overwrite non-empty unrecognized directory: ${resolved}`);
      }
    }
  }
  return resolved;
}

export function buildShowcase({ outDir = path.join(SITE_DIR, 'dist'), baseUrl = 'https://kit.wip.computer' } = {}) {
  const safeOutDir = assertSafeOutDir(outDir);
  const catalogRaw = fs.readFileSync(path.join(REPO_ROOT, 'catalog.json'), 'utf8');
  const catalog = JSON.parse(catalogRaw);
  const rootUrl = baseUrl.replace(/\/+$/, '');

  fs.rmSync(safeOutDir, { recursive: true, force: true });
  fs.mkdirSync(safeOutDir, { recursive: true });
  outDir = safeOutDir;

  // 1. Copy showcase source files (index, styles, script, isolated demos, three themes)
  for (const rel of [
    'index.html', 'site.css', 'site.js',
    'aptik/index.html', 'aptik/aptik-docs.css', 'aptik/aptik-docs.js',
    'demos/gestures.html', 'demos/aptik.html', 'demos/network-graph.html',
    'themes/photographer.html', 'themes/musician.html', 'themes/newspaper.html',
  ]) {
    copyFile(path.join(SITE_DIR, rel), path.join(outDir, rel));
  }

  // 2. Copy exact kit assets into outDir/kit/ (zero duplication in source)
  const kitFiles = [
    ['web/highlight-to-share/highlight-to-share.js', 'kit/highlight-to-share.js'],
    ['lesa/lesa-orb.js', 'kit/lesa-orb.js'],
    ['lesa/lesa-orb.css', 'kit/lesa-orb.css'],
    ['web/infinite-ui/photo-viewer/photo-viewer.js', 'kit/photo-viewer.js'],
    ['web/infinite-ui/photo-viewer/photo-viewer.css', 'kit/photo-viewer.css'],
    ['web/infinite-ui/gestures/gestures.js', 'kit/gestures.js'],
    ['web/infinite-ui/gestures/gestures.css', 'kit/gestures.css'],
    ['web/gallery-badge/gallery-badge.js', 'kit/gallery-badge.js'],
    ['web/gallery-badge/gallery-badge.css', 'kit/gallery-badge.css'],
    ['web/type-size/type-size.css', 'kit/type-size.css'],
    ['apple/tools/web-player/player/aptik-player.js', 'kit/aptik-player.js'],
    ['apple/tools/web-player/player/aptik-player.css', 'kit/aptik-player.css'],
    ['apple/tools/web-player/player/aptik-lists.js', 'kit/aptik-lists.js'],
    ['network-graph/network-graph.js', 'kit/network-graph.js'],
    ['web/connect-mcp/connect-mcp.js', 'kit/connect-mcp.js'],
    ['web/connect-mcp/connect-mcp.css', 'kit/connect-mcp.css'],
    ['web/ai-disclosure/ai-disclosure.js', 'kit/ai-disclosure.js'],
    ['web/phone-handoff/phone-handoff.js', 'kit/phone-handoff.js'],
    ['web/phone-handoff/phone-handoff.css', 'kit/phone-handoff.css'],
    ['web/phone-handoff/qr-svg.js', 'kit/qr-svg.js'],
  ];
  for (const [srcRel, destRel] of kitFiles) {
    copyFile(path.join(REPO_ROOT, srcRel), path.join(outDir, destRel));
  }

  // 3. Copy existing approved offline audio/cover fixtures ONLY into ignored build output
  for (const tone of ['tone-1.m4a', 'tone-2.m4a', 'tone-3.m4a', 'tone-4.m4a', 'tone-5.m4a']) {
    copyFile(
      path.join(REPO_ROOT, 'apple/tools/web-player/examples/media/audio', tone),
      path.join(outDir, 'media/audio', tone)
    );
  }
  for (const cover of ['cover-1.jpg', 'cover-2.jpg']) {
    copyFile(
      path.join(REPO_ROOT, 'apple/tools/web-player/examples/media/covers', cover),
      path.join(outDir, 'media/covers', cover)
    );
  }

  // 4. Copy canonical root docs & machine-readable catalog
  for (const rel of ['catalog.json', 'SKILL.md', 'RECIPES.md', 'LICENSE', 'TRADEMARK.md']) {
    copyFile(path.join(REPO_ROOT, rel), path.join(outDir, rel));
  }

  // 5. Build static-only machine-readable discovery surfaces using web-mcp/server/agent-surfaces.mjs
  const entries = [
    ...catalog.features.map(f => ({
      id: `feature:${f.id}`,
      title: f.name,
      kind: 'feature',
      date: '2026-12-28',
      url: `${rootUrl}/#${f.showcaseDemo?.anchor || 'feature-' + f.id}`,
      summary: `${catalog.readinessLevels[f.readiness]}. ${f.intent}`,
      themes: [f.readiness],
      text: `${f.intent} Source: ${f.sourceFiles.join(', ')}. Guide: ${f.agentGuide}.`,
    })),
    ...catalog.recipes.map(r => ({
      id: `recipe:${r.id}`,
      title: r.title,
      kind: 'recipe',
      date: '2026-12-28',
      url: `${rootUrl}/#recipe-${r.id}`,
      summary: r.goal,
      themes: [r.readiness],
      text: `${r.goal} ${r.notes}`,
    })),
  ];

  // Build real feature-to-recipe graph for connections.md
  const graphNodes = [
    ...catalog.features.map(f => ({
      id: `f:${f.id}`,
      label: f.name,
      kind: 'feature',
      cluster: f.category,
      entry: `feature:${f.id}`,
    })),
    ...catalog.recipes.map(r => ({
      id: `r:${r.id}`,
      label: r.title,
      kind: 'recipe',
      cluster: 'recipes',
      entry: `recipe:${r.id}`,
    })),
  ];
  const graphEdges = [];
  for (const r of catalog.recipes) {
    for (const fid of r.features) {
      graphEdges.push({
        s: `r:${r.id}`,
        t: `f:${fid}`,
        label: 'combines',
        kind: 'published',
        src: { entry: `recipe:${r.id}` },
      });
    }
  }
  const graph = {
    clusters: [
      { id: 'highlighting-and-notes', label: 'Highlighting & Notes' },
      { id: 'infinite-ui', label: 'Infinite UI' },
      { id: 'music', label: 'Music' },
      { id: 'data-and-connections', label: 'Data & Connections' },
      { id: 'ai-and-machine-readability', label: 'AI & Machine Readability' },
      { id: 'owner-tools', label: 'Owner Tools' },
      { id: 'recipes', label: 'Recipes' },
    ],
    nodes: graphNodes,
    edges: graphEdges,
  };

  const surfaces = buildAgentSurfaces({
    name: catalog.kit.name,
    description: `${catalog.kit.tagline} Interactive showcase and machine-readable catalog for all ${catalog.features.length} open-source MIT web features.`,
    baseUrl: rootUrl,
    entries,
    hasGraph: true,
    graph,
    includeIndexMd: true,
    agents: {
      mcp: false,
      apiPath: '/api.json',
      themes: [
        { id: 'ready-to-use', label: 'Ready to use', description: 'Drop-in files with zero dependencies.' },
        { id: 'requires-integration', label: 'Requires integration', description: 'Wire host selectors, layout, or data.' },
        { id: 'requires-server', label: 'Requires a server', description: 'Node or local Python process required.' },
        { id: 'design-spec', label: 'Design specification', description: 'Written interaction contract with no standalone JS.' },
      ],
      throughLines: [
        {
          id: 'transferable-web-features',
          title: 'Individually transferable web features',
          summary: 'Every interaction can be tried live, inspected in source, and handed to an AI assistant with a feature-specific click-to-mount prompt.',
          themes: ['ready-to-use'],
          entries: [
            { label: 'Machine-readable catalog', url: '/catalog.json' },
            { label: 'AI Disclosure', url: '/#feature-ai-disclosure' },
          ],
        },
        {
          id: 'separate-mcp-architecture',
          title: 'Read-only Web MCP paired with separate Ask inbox',
          summary: 'Hosted Web MCP enforces read-only archive reads while Ask owns SQLite writes; Connect MCP presents both side by side.',
          themes: ['requires-server'],
          entries: [
            { label: 'Web MCP', url: '/#feature-web-mcp' },
            { label: 'Ask', url: '/#feature-ask' },
            { label: 'Connect MCP', url: '/#feature-connect-mcp' },
          ],
        },
      ],
      sections: [
        { label: 'Interactive Feature Gallery', url: '/#features', description: `All ${catalog.features.length} MIT features with live demos and click-to-mount prompts.` },
        { label: 'Aptik Music Player Docs & Playground', url: '/aptik/', description: 'Complete Aptik Music Player reference, interactive card constraint playground, and live mock Phone Handoff flow.' },
        { label: 'Three Websites', url: '/#three-websites', description: 'Photographer, Musician, and Newspaper sites running the same kit modules.' },
        { label: 'Recipes', url: '/#recipes', description: `${catalog.recipes.length} tested multi-component combinations.` },
        { label: 'Connections Summary', url: '/connections.md', description: 'How features connect across recipes.' },
      ],
      data: [
        { label: 'Feature and recipe catalog', url: '/catalog.json', format: 'application/json' },
        { label: 'Connections summary', url: '/data/connections-summary.json', format: 'application/json' },
      ],
      skills: [
        { name: 'Master Agent Guide', url: '/SKILL.md', license: 'MIT', description: 'How an AI coding assistant adopts and verifies any kit feature.' },
        { name: 'Recipes Guide', url: '/RECIPES.md', license: 'MIT', description: `${catalog.recipes.length} tested multi-component integration recipes.` },
      ],
    },
  });

  for (const [rel, content] of Object.entries(surfaces)) {
    writeFile(path.join(outDir, rel), content);
  }

  // 6. Generate deterministic llms.txt, index.md, and sitemap.xml
  const llms = [
    `# ${catalog.kit.name}`,
    '',
    `> ${catalog.kit.tagline}`,
    '',
    `This static site demonstrates all ${catalog.features.length} MIT-licensed web features in WIP Computer Dev Kit using the kit modules themselves. It does not host a live \`/mcp\` server; read \`/catalog.json\` for one-pass structured discovery.`,
    '',
    '## Key files for agents',
    '',
    `- [Machine-readable catalog](${rootUrl}/catalog.json): all ${catalog.features.length} features, readiness tiers, compatibility matrix, verification commands, and ${catalog.recipes.length} recipes`,
    `- [Aptik Music Player reference & constraint playground](${rootUrl}/aptik/): complete player views, embedded constraints, and Phone Handoff (Send to Aptik Music) docs`,
    `- [Master agent guide](${rootUrl}/SKILL.md): installation workflow and compatibility assumptions`,
    `- [Recipes](${rootUrl}/RECIPES.md): ${catalog.recipes.length} multi-component recipes`,
    `- [Static discovery API](${rootUrl}/api.json): machine-readable site index`,
    `- [Markdown index](${rootUrl}/sitemap.md): full catalog with themes and through-lines`,
    `- [Connections summary](${rootUrl}/connections.md): feature-to-recipe graph summary`,
    `- [Full Markdown archive](${rootUrl}/index.md): complete showcase text in one file`,
    '',
    '## Themed example websites',
    '',
    `- [Photographer (Nora Vance)](${rootUrl}/themes/photographer.html)`,
    `- [Musician (Kestrel & The Wires)](${rootUrl}/themes/musician.html)`,
    `- [Newspaper (The Harbor Dispatch)](${rootUrl}/themes/newspaper.html)`,
    '',
  ].join('\n');
  writeFile(path.join(outDir, 'llms.txt'), llms);

  const indexMdLines = [
    `# ${catalog.kit.name}`,
    '',
    `**${catalog.kit.tagline}**`,
    '',
    `Repository: ${catalog.kit.repoUrl} · License: ${catalog.kit.license}`,
    '',
    `## Supported features (${catalog.features.length})`,
    '',
  ];
  for (const f of catalog.features) {
    indexMdLines.push(
      `### ${f.name} (${catalog.readinessLevels[f.readiness]})`,
      '',
      f.intent,
      '',
      `- Source: ${f.sourceFiles.map(s => `\`${s}\``).join(', ')}`,
      `- Agent guide: \`${f.agentGuide}\``,
      `- Dependencies: ${f.dependencies}`,
      `- Verification: \`${f.verification.command}\``,
      ...(f.liveExample
        ? [`- Live implementation: ${f.liveExample}`]
        : [f.id === 'page-dictate'
          ? '- Live implementation: Local owner tool only'
          : (f.id === 'phone-handoff'
            ? '- Live implementation: Companion iPhone app + relay (see live mock demo at /aptik/#phone-handoff)'
            : '- Live implementation: Self-hosted server kit')]),
      ''
    );
  }
  indexMdLines.push(`## Recipes (${catalog.recipes.length})`, '');
  for (const r of catalog.recipes) {
    indexMdLines.push(`### ${r.title}`, '', r.goal, '', `- Features: ${r.features.join(', ')}`, `- Notes: ${r.notes}`, '');
  }
  writeFile(path.join(outDir, 'index.md'), indexMdLines.join('\n').trimEnd() + '\n');

  const sitemapUrls = [
    '/', '/aptik/', '/catalog.json', '/llms.txt', '/api.json', '/sitemap.md', '/skills.md',
    '/connections.md', '/index.md', '/rss.xml', '/SKILL.md', '/RECIPES.md',
    '/demos/gestures.html', '/demos/aptik.html', '/demos/network-graph.html',
    '/themes/photographer.html', '/themes/musician.html', '/themes/newspaper.html',
  ];
  const sitemapXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...sitemapUrls.map(u => `  <url><loc>${rootUrl}${u}</loc></url>`),
    '</urlset>',
    '',
  ].join('\n');
  writeFile(path.join(outDir, 'sitemap.xml'), sitemapXml);

  return { outDir, featureCount: catalog.features.length, recipeCount: catalog.recipes.length };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const outDir = parseOutDir(process.argv.slice(2));
  const result = buildShowcase({ outDir });
  console.log(`Built showcase (${result.featureCount} features, ${result.recipeCount} recipes) -> ${result.outDir}`);
}
