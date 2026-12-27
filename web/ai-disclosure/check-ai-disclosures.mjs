// Static checker verifying AI disclosures are empty in raw HTML and vendor-agnostic.
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULT_FORBIDDEN = [
  /claude\.ai\/new/i,
  /chatgpt\.com\/\?q=/i,
  /Send to Claude/i,
];

const OPEN_TAG_SRC = '<([a-z][a-z0-9-]*)(?=[\\s/>])((?:[^>"\']|"[^"]*"|\'[^\']*\')*)>';
const ATTR_RE = /([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>"']+)))?/g;
const SUMMARY_RE = /<summary(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/summary\s*>/gi;

function assertRealFile(root, rel) {
  if (typeof rel !== 'string' || !rel || /[:\\]/.test(rel) || rel.split('/').some(p => !p || p === '.' || p === '..')) {
    throw Error('Expected a relative project path: ' + rel);
  }
  let cur = root;
  for (const seg of rel.split('/')) {
    cur = join(cur, seg);
    const stat = lstatSync(cur);
    if (stat.isSymbolicLink()) throw Error('Unexpected symlink: ' + cur);
  }
  if (!lstatSync(cur).isFile()) throw Error('Expected file: ' + rel);
  return cur;
}

function parseAttrs(raw) {
  const attrs = new Map();
  ATTR_RE.lastIndex = 0;
  let m;
  while ((m = ATTR_RE.exec(raw))) {
    const key = m[1].toLowerCase();
    if (!attrs.has(key)) attrs.set(key, m[2] ?? m[3] ?? m[4] ?? '');
  }
  return attrs;
}

function hasClass(attrs, name) {
  const value = attrs.get('class');
  return typeof value === 'string' && value.split(/\s+/).includes(name);
}

function findBalancedClose(markup, tag, fromIndex) {
  const re = new RegExp(`<(\\/?)${tag}(?=[\\s/>])((?:[^>"']|"[^"]*"|'[^']*')*)>`, 'gi');
  re.lastIndex = fromIndex;
  let depth = 1;
  let match;
  while ((match = re.exec(markup))) {
    if (match[1] === '/') {
      depth--;
      if (depth === 0) return { innerEnd: match.index, closeEnd: re.lastIndex };
    } else if (!/\/\s*$/.test(match[2])) {
      depth++;
    }
  }
  return null;
}

export function checkAiDisclosures({
  root,
  html = 'index.html',
  expectedDisclosures = [],
  guidePaths = [],
  scanFiles = [],
  forbiddenPatterns = [],
}) {
  const htmlPath = assertRealFile(root, html);
  const rawHtml = readFileSync(htmlPath, 'utf8');
  const markupOnly = rawHtml
    .replace(/<script(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<style(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>[\s\S]*?<\/style\s*>/gi, '');

  const foundKeys = new Set();
  const tagRe = new RegExp(OPEN_TAG_SRC, 'gi');
  let match;
  while ((match = tagRe.exec(markupOnly))) {
    const tag = match[1].toLowerCase();
    const rawAttrs = match[2];
    const attrs = parseAttrs(rawAttrs);
    const selfClosing = /\/\s*$/.test(rawAttrs);

    if (hasClass(attrs, 'footnote-ai') || attrs.has('data-ai-disclosure')) {
      if (tag !== 'details') {
        throw Error(`AI disclosure must use <details>, found <${tag}> in ${html}`);
      }
      if (attrs.has('open')) {
        throw Error('AI disclosure <details> must not start open in ' + html);
      }
      const key = attrs.get('data-ai-disclosure');
      if (!key || !key.trim()) {
        throw Error('AI disclosure <details> missing data-ai-disclosure key in ' + html);
      }
      if (foundKeys.has(key)) {
        throw Error('Duplicate AI disclosure key in ' + html + ': ' + key);
      }
      foundKeys.add(key);

      if (selfClosing) {
        throw Error(`AI disclosure "${key}" must contain exactly one <summary> in ${html}`);
      }
      const closed = findBalancedClose(markupOnly, 'details', tagRe.lastIndex);
      if (!closed) throw Error(`Unclosed AI disclosure "${key}" in ${html}`);
      const inner = markupOnly.slice(tagRe.lastIndex, closed.innerEnd);
      SUMMARY_RE.lastIndex = 0;
      const summaries = inner.match(SUMMARY_RE) || [];
      if (summaries.length !== 1) {
        throw Error(`AI disclosure "${key}" must contain exactly one <summary> in ${html}`);
      }
      const idx = inner.indexOf(summaries[0]);
      const rest = inner.slice(0, idx) + inner.slice(idx + summaries[0].length);
      if (rest.trim().length > 0) {
        throw Error(`AI disclosure "${key}" must be empty outside <summary> in ${html}`);
      }
    }

    if (hasClass(attrs, 'ai-prompt') || hasClass(attrs, 'ai-explain')) {
      throw Error('Found static .ai-prompt or .ai-explain markup in ' + html);
    }

    if (hasClass(attrs, 'ai-use') || attrs.has('data-ai-fold')) {
      if ((attrs.get('aria-expanded') || '').toLowerCase() === 'true') {
        throw Error('AI fold must start collapsed in ' + html);
      }
      if (!selfClosing) {
        const closed = findBalancedClose(markupOnly, tag, tagRe.lastIndex);
        if (!closed) throw Error('Unclosed AI fold element in ' + html);
        const inner = markupOnly.slice(tagRe.lastIndex, closed.innerEnd);
        const childRe = new RegExp(OPEN_TAG_SRC, 'gi');
        let child;
        while ((child = childRe.exec(inner))) {
          const childAttrs = parseAttrs(child[2]);
          if (hasClass(childAttrs, 'fold-body')) {
            throw Error('AI fold must not contain static .fold-body markup in ' + html);
          }
          if ((childAttrs.get('aria-expanded') || '').toLowerCase() === 'true') {
            throw Error('AI fold toggle must start with aria-expanded="false" in ' + html);
          }
        }
      }
    }
  }

  const missing = expectedDisclosures.filter(key => !foundKeys.has(key));
  if (missing.length) {
    throw Error('Missing expected AI disclosures in ' + html + ': ' + missing.join(', '));
  }

  const patterns = [
    ...DEFAULT_FORBIDDEN,
    ...forbiddenPatterns.map(p => (p instanceof RegExp ? p : new RegExp(String(p), 'i'))),
  ];
  const filesToScan = [[html, rawHtml]];
  for (const rel of scanFiles) {
    const filePath = assertRealFile(root, rel);
    filesToScan.push([rel, readFileSync(filePath, 'utf8')]);
  }
  for (const [rel, content] of filesToScan) {
    for (const pattern of patterns) {
      if (pattern.test(content)) {
        throw Error(`Forbidden vendor prompt pattern in ${rel}: ${pattern}`);
      }
    }
  }

  for (const rel of guidePaths) {
    const guidePath = assertRealFile(root, rel);
    if (!readFileSync(guidePath, 'utf8').trim()) {
      throw Error('AI guide file is empty: ' + rel);
    }
  }

  return {
    disclosures: foundKeys.size,
    guides: guidePaths.length,
    filesChecked: filesToScan.length,
  };
}
