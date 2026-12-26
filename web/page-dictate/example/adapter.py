# Page Dictate: an example site adapter. MIT License. Copyright (c) 2026 WIP Computer, Inc. Part of WIP Computer Dev Kit.
# It reads items.json next to this file. A real adapter builds the same list from the site's own content:
# its content file, its data, or its built pages. See ../SKILL.md, "The adapter".
import json, os

HERE = os.path.dirname(os.path.abspath(__file__))
TITLE = 'Example page'
MEDIA = 'media'   # pictures are served from this folder only (relative to this file)


def items():
    """Called on every load, so the agent's edits show up. Each item: id (required), page, title,
    picture (a path inside MEDIA), quote, label (a list of lines), link."""
    with open(os.path.join(HERE, 'items.json'), encoding='utf-8') as f:
        return json.load(f)
