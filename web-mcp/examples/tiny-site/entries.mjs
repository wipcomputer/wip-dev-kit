// MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Web MCP Kit.
// The module form of the entries contract: export entries(), returning
// [{ id, title, kind, date, text, url, people?, tags?, links? }]. It may be async.
// A real site would read its own content here (Markdown files, a CMS export, a content.js).

import fs from 'node:fs';

export function entries() {
  const data = JSON.parse(fs.readFileSync(new URL('./entries.json', import.meta.url), 'utf8'));
  return data.entries;
}
