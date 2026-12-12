# Glance 0.1.5

This release adds faster file navigation, document export, reading controls, and
tools for maintaining documentation folders.

- Quick Open with Ctrl+P searches cached Markdown paths, frontmatter titles, and tags.
- Open in Editor with Ctrl+E opens the current file near the active heading.
- Export standalone HTML or PDF, or print with Ctrl+Alt+P.
- Zoom and pan Mermaid diagrams with the mouse or touchpad.
- Adjust document text size, reading width, and line spacing from the View menu.
- Focus Mode with Ctrl+Alt+F hides the surrounding interface.
- Read YAML frontmatter in a collapsible metadata block.
- Follow backlinks at the end of folder-mode documents.
- Check local links, images, heading anchors, and path casing with Ctrl+Alt+L.
- Help > Get New Versions opens https://glance.niranjans.tech/ in the browser.

The link checker works offline and runs in a worker. External URLs are not
checked. YAML custom tags and anchors are rejected; frontmatter is limited to
32KB, and the index skips files larger than 2MB. TOML and JSON frontmatter remain
ordinary document content.

## Validation

31 automated tests passed. A generated 2,000-file index built in 3.16 seconds
with 16.5MiB of worker heap; a cached run reparsed zero files. Desktop UI
verification could not run in the build environment because Electron's GPU
process failed at startup.
