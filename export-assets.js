// Bounded local asset reads and standalone styles. Main process only.
const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');
const { guardPath } = require('./folder');

const MAX_HTML = 60 * 1024 * 1024;
const MAX_IMAGE = 5 * 1024 * 1024;
const MAX_IMAGES = 25 * 1024 * 1024;
const CSP = "default-src 'none'; img-src data: https:; style-src 'unsafe-inline'; font-src data:";

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
}

function paperSize(locale) { return /^en-(US|CA)$/i.test(locale) ? 'Letter' : 'A4'; }

function pdfOptions(filename, locale) {
  return {
    pageSize: paperSize(locale), printBackground: true, preferCSSPageSize: false,
    margins: { top: 18 / 25.4, bottom: 18 / 25.4, left: 18 / 25.4, right: 18 / 25.4 },
    displayHeaderFooter: true, headerTemplate: '<span></span>',
    footerTemplate: `<div style="width:100%;margin:0 18mm;font:8px monospace;color:#8B8579;display:flex;justify-content:space-between"><span>${escapeHtml(filename)}</span><span>page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`,
    generateDocumentOutline: true, generateTaggedPDF: true
  };
}

async function atomicWrite(destination, contents) {
  const temporary = path.join(path.dirname(destination), `.glance-${randomUUID()}.tmp`);
  try {
    const handle = await fs.open(temporary, 'wx');
    try { await handle.writeFile(contents); await handle.sync(); }
    finally { await handle.close(); }
    await fs.rename(temporary, destination);
  } finally { await fs.unlink(temporary).catch(() => {}); }
}

function failureReason(error) {
  if (['EACCES', 'EPERM', 'EROFS'].includes(error?.code)) return 'permission denied';
  if (error?.code === 'ENOSPC') return 'disk full';
  if (error?.code === 'ENOENT') return 'folder or file not found';
  if (error?.code === 'TOO_LARGE') return 'document is too large';
  return 'the document could not be prepared or written';
}

async function inlineImages(root, sources, budget = { bytes: 0 }) {
  const results = [];
  const mimeTypes = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
    '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.avif': 'image/avif', '.bmp': 'image/bmp' };
  for (const source of sources) {
    let handle;
    try {
      const url = new URL(source);
      if (url.protocol !== 'glance-file:' || url.hostname !== 'local') throw Error('invalid image');
      const relative = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      const checked = await guardPath(root, relative);
      if (!checked.ok) throw Error('missing image');
      const mime = mimeTypes[path.extname(checked.path).toLowerCase()];
      if (!mime) throw Error('unsupported image');
      handle = await fs.open(checked.path, 'r');
      const info = await handle.stat();
      if (!info.isFile() || info.size > MAX_IMAGE || budget.bytes + info.size > MAX_IMAGES) {
        results.push({ source, reason: 'image size limit' });
        continue;
      }
      // Bound the actual read too, in case the file grows after stat.
      const buffer = Buffer.alloc(Math.min(MAX_IMAGE, MAX_IMAGES - budget.bytes) + 1);
      let used = 0;
      while (used < buffer.length) {
        const { bytesRead } = await handle.read(buffer, used, buffer.length - used, null);
        if (!bytesRead) break;
        used += bytesRead;
      }
      if (used > MAX_IMAGE || budget.bytes + used > MAX_IMAGES) {
        results.push({ source, reason: 'image size limit' });
        continue;
      }
      budget.bytes += used;
      results.push({ source, data: `data:${mime};base64,${buffer.subarray(0, used).toString('base64')}` });
    } catch { results.push({ source, reason: 'missing or unsupported image' }); }
    finally { if (handle) await handle.close().catch(() => {}); }
  }
  return results;
}

async function embeddedFonts() {
  const original = await fs.readFile(path.join(__dirname, 'vendor/fonts.css'), 'utf8');
  let css = original;
  for (const match of original.matchAll(/url\('([^']+\.woff2)'\)/g)) {
    const bytes = await fs.readFile(path.join(__dirname, 'vendor', match[1]));
    css = css.replace(match[0], `url('data:font/woff2;base64,${bytes.toString('base64')}')`);
  }
  return Buffer.byteLength(css) <= 600 * 1024 ? css : '';
}

async function mathStyles() {
  const directory = path.join(__dirname, 'node_modules/katex/dist');
  let css = await fs.readFile(path.join(directory, 'katex.min.css'), 'utf8');
  // Retain only woff2 sources; the output must not reference neighbouring files.
  const declarations = [...css.matchAll(/src:[^;]+;/g)];
  for (const [declaration] of declarations) {
    const font = declaration.match(/url\((fonts\/[^)]+\.woff2)\)/);
    if (!font) throw Error('Missing bundled math font');
    const bytes = await fs.readFile(path.join(directory, font[1]));
    css = css.replace(declaration, `src:url(data:font/woff2;base64,${bytes.toString('base64')}) format("woff2");`);
  }
  return css;
}

async function exportStyles(hasMath) {
  const appCss = await fs.readFile(path.join(__dirname, 'style.css'), 'utf8');
  const fontCss = await embeddedFonts();
  const light = appCss.match(/html\[data-theme="light"\] \{([\s\S]*?)\n\}/)[1];
  const dark = appCss.match(/html\[data-theme="dark"\] \{([\s\S]*?)\n\}/)[1];
  const reading = appCss.slice(appCss.indexOf('.markdown-body {'), appCss.indexOf('::selection'));
  const printCss = await fs.readFile(path.join(__dirname, 'print.css'), 'utf8');
  return { fontsEmbedded: Boolean(fontCss), css: `
${fontCss}
:root { --font-prose: ${fontCss ? '"Source Serif 4",' : ''} Georgia, serif;
--reading-scale: 1; --reading-width: 720px; --reading-leading: 1.65;
--font-mono: ${fontCss ? '"JetBrains Mono",' : ''} ui-monospace, monospace; ${light} }
@media (prefers-color-scheme: dark) { :root { ${dark} } }
* { box-sizing: border-box; }
body { margin: 0; padding: 48px 24px; background: var(--bg); color: var(--text); }
${reading}
.markdown-body code { border-radius: 0; }
.markdown-body :is(blockquote,blockquote.alert) { border-left-width: 1px; }
.markdown-body .code-block pre { padding-top: 16px; }
.markdown-body pre * { color: var(--text); }
.markdown-body .mermaid-block img { width: 100%; height: auto; }
.diagram-dark { display: none; }
@media (prefers-color-scheme: dark) { .diagram-light { display: none; } .diagram-dark { display: block; } }
.image-alt { color: var(--text-muted); font: 13px/1.5 var(--font-mono); }
${hasMath ? await mathStyles() : ''}
${printCss}` };
}

module.exports = { MAX_HTML, MAX_IMAGE, MAX_IMAGES, CSP, escapeHtml, paperSize,
  pdfOptions, atomicWrite, failureReason, inlineImages, exportStyles };
