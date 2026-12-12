/* Isolated export renderer: no filesystem access, no remote requests. */
(async function () {
  const bridge = window.exportBridge;
  const body = document.getElementById('exportDocument');
  const notes = [];
  const escape = (value) => String(value).replace(/[&<>"']/g, (character) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);
  const loadScript = (src) => new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src; script.onload = resolve; script.onerror = reject;
    document.head.appendChild(script);
  });
  function imageAlt(img, reason) {
    const replacement = document.createElement('span');
    replacement.className = 'image-alt';
    replacement.textContent = img.alt || 'image unavailable';
    img.replaceWith(replacement);
    notes.push(`${replacement.textContent.slice(0, 100)}: ${reason}`);
  }
  try {
    const payload = await bridge.load();
    // Reapply exactly the app's Markdown sanitizer to the rendered snapshot.
    body.innerHTML = DOMPurify.sanitize(payload.html, DocumentSafety.markdown);
    if (payload.kind === 'print') body.querySelectorAll('.export-metadata').forEach(node => node.remove());
    body.querySelectorAll('button,script,iframe,object,embed,form,style,link,meta,base').forEach((node) => node.remove());
    body.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((heading) => {
      if (heading.dataset.exportAnchor) heading.id = heading.dataset.exportAnchor;
      heading.removeAttribute('data-export-anchor');
    });
    body.querySelectorAll('details').forEach((node) => { node.open = true; });
    body.querySelectorAll('pre').forEach((pre) => {
      pre.classList.toggle('short-code', pre.textContent.replace(/\n$/, '').split('\n').length < 30);
    });
    body.querySelectorAll('a[href]').forEach((anchor) => {
      let href = anchor.getAttribute('href');
      anchor.removeAttribute('data-print-url');
      if (href.startsWith('//')) href = `https:${href}`;
      if (/^(https?:|mailto:)/i.test(href)) {
        anchor.setAttribute('href', href);
        anchor.setAttribute('rel', 'noopener noreferrer');
        const label = anchor.textContent.trim().replace(/\/$/, '');
        if (label !== href.replace(/\/$/, '') && label !== href.replace(/^mailto:/i, '')) {
          anchor.setAttribute('data-print-url', href);
        }
      } else if (!href.startsWith('#')) {
        anchor.removeAttribute('href');
        anchor.removeAttribute('target');
      }
    });

    // Inline only the guarded app protocol, never fetch remote badges or images.
    const images = [...body.querySelectorAll('img')];
    const local = [...new Set(images.map((img) => img.dataset.exportSrc || img.getAttribute('src') || '')
      .filter((src) => src.startsWith('glance-file:')))];
    const results = new Map((await bridge.images(local)).map((result) => [result.source, result]));
    for (const img of images) {
      img.removeAttribute('srcset'); img.removeAttribute('loading');
      img.classList.remove('img-broken');
      const source = img.dataset.exportSrc || img.getAttribute('src') || '';
      img.removeAttribute('data-export-src');
      if (source.startsWith('glance-file:')) {
        const result = results.get(source);
        if (result?.data) img.src = result.data;
        else imageAlt(img, result?.reason || 'image limit');
      } else if (/^https:\/\//i.test(source)) {
        if (payload.kind !== 'html') imageAlt(img, 'remote image not fetched');
      } else if (!/^data:image\/(png|jpeg|gif|webp|svg\+xml|avif|bmp);/i.test(source)) {
        imageAlt(img, 'missing or unsupported image');
      }
    }

    // The app's final math sanitizer is applied after its untrusted source is
    // rendered again. Keeping this separate preserves KaTeX's layout attributes.
    const math = [...body.querySelectorAll('.math-source')];
    if (math.length) {
      await loadScript('./node_modules/katex/dist/katex.min.js');
      for (const node of math) {
        const source = node.dataset.tex || '';
        try {
          const rendered = katex.renderToString(source, { displayMode: node.dataset.display === 'true',
            output: 'htmlAndMathml', throwOnError: true, trust: false, errorColor: '#010203' });
          if (rendered.includes('#010203')) throw Error('invalid math');
          node.innerHTML = DOMPurify.sanitize(rendered, DocumentSafety.math);
        } catch { node.textContent = source; notes.push('math source retained'); }
        node.removeAttribute('data-tex');
      }
    }

    const diagrams = [...body.querySelectorAll('.mermaid-block')];
    if (diagrams.length) {
      await loadScript('./node_modules/mermaid/dist/mermaid.min.js');
      for (let index = 0; index < diagrams.length; index++) {
        const block = diagrams[index];
        const source = block.dataset.mermaidSource || '';
        block.replaceChildren();
        block.removeAttribute('data-mermaid-source');
        block.removeAttribute('data-mermaid-theme');
        try {
          for (const theme of (payload.kind === 'html' ? ['light', 'dark'] : ['light'])) {
            const dark = theme === 'dark';
            const text = dark ? '#E8E4DA' : '#211F1C';
            const surface = dark ? '#232220' : '#FFFFFF';
            const border = dark ? '#332F2B' : '#E4E1D9';
            mermaid.initialize({ startOnLoad: false, securityLevel: 'strict',
              suppressErrorRendering: true, theme: 'base', htmlLabels: false,
              flowchart: { htmlLabels: false, useMaxWidth: true },
              themeVariables: { darkMode: dark, background: surface, primaryColor: surface,
                secondaryColor: surface, tertiaryColor: surface, primaryTextColor: text,
                primaryBorderColor: border, lineColor: text, textColor: text,
                mainBkg: surface, nodeBorder: border, clusterBkg: surface, clusterBorder: border,
                edgeLabelBackground: surface, actorBkg: surface, actorBorder: border,
                actorTextColor: text, signalColor: text, signalTextColor: text,
                noteBkgColor: surface, noteTextColor: text, noteBorderColor: border,
                fontFamily: 'ui-monospace, monospace' } });
            const { svg } = await mermaid.render(`export-diagram-${index}-${theme}`, source);
            const safeSvg = DOMPurify.sanitize(svg, {
              USE_PROFILES: { svg: true, svgFilters: true }, ADD_TAGS: ['style'],
              FORBID_TAGS: ['script', 'foreignObject', 'image', 'a'],
              FORBID_ATTR: ['href', 'xlink:href']
            });
            const img = document.createElement('img');
            img.className = `diagram-${theme}`;
            img.alt = 'diagram';
            // An SVG image is an inert image document, not executable inline SVG.
            const bytes = new TextEncoder().encode(safeSvg);
            let binary = '';
            for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
            img.src = `data:image/svg+xml;base64,${btoa(binary)}`;
            block.appendChild(img);
          }
        } catch {
          block.replaceChildren();
          const pre = document.createElement('pre');
          pre.textContent = source;
          pre.classList.toggle('short-code', source.split('\n').length < 30);
          block.appendChild(pre);
          notes.push('diagram source retained because rendering failed');
        }
      }
    }

    const title = body.querySelector('h1')?.textContent.trim() || payload.filename;
    document.title = title;
    const style = document.createElement('style');
    style.textContent = payload.css;
    document.head.appendChild(style);
    await document.fonts.ready;
    await Promise.all([...body.querySelectorAll('img[src^="data:"]')].map((img) => img.decode().catch(() => {})));
    const output = `<!DOCTYPE html>\n<html lang="en"><head><meta charset="UTF-8">\n` +
      `<meta http-equiv="Content-Security-Policy" content="${escape(payload.csp)}">\n` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">\n` +
      `<meta name="generator" content="Glance ${escape(payload.version)}">\n` +
      `<title>${escape(title)}</title><style>${payload.css}</style></head>\n` +
      `<body><article class="markdown-body">${body.innerHTML}</article></body></html>`;
    bridge.complete({ html: output, notes: [...new Set(notes)].slice(0, 50) });
  } catch { bridge.failed(); }
})();
