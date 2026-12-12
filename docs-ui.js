/* DOM-only docs-folder features. All filesystem work belongs to main. */
(function (root) {
  root.createDocsUI = function ({ body, pane, sidebar, fileList, searchView, getCurrent, navigate, notice, refreshFind, showFiles, showSidebar, indexChanged }) {
    const api = window.api;
    let expanded = false, metadata = null, snapshot = {}, front = null, parseError = false;
    let highlightTimer, locationHint, resultsGeneration = 0, longValues = [];
    const links = document.getElementById('linksView');
    const summary = document.getElementById('linksSummary');
    const results = document.getElementById('linksResults');
    const text = DocumentMetadata.text;
    const node = (tag, value, className) => {
      const el = document.createElement(tag);
      if (value !== undefined) el.textContent = value;
      if (className) el.className = className;
      return el;
    };
    function setExpanded(open) {
      if (!front) return;
      front.querySelector('.frontmatter-values').hidden = !open;
      front.querySelector('.frontmatter-toggle').setAttribute('aria-expanded', String(open));
    }
    api.getFrontmatterOpen().then(value => { expanded = !!value; setExpanded(expanded); });
    function valueRows(list, data, depth = 0) {
      for (const [key, value] of Object.entries(data)) {
        const row = node('div', undefined, 'frontmatter-row');
        row.append(node('dt', key));
        const cell = node('dd');
        if (value && typeof value === 'object' && !Array.isArray(value) && depth < 2) {
          const nested = node('dl'); valueRows(nested, value, depth + 1); cell.append(nested);
        } else {
          const full = text(value);
          const content = node('span', full.length > 500 ? full.slice(0, 500) + '…' : full);
          cell.append(content);
          if (full.length > 500) {
            const more = node('button', 'show more'); more.type = 'button';
            more.dataset.valueIndex = String(longValues.push(full) - 1);
            cell.append(' ', more);
          }
        }
        row.append(cell); list.append(row);
      }
    }
    function renderFrontmatter(parsed) {
      metadata = parsed.data; front = null; parseError = !!parsed.error; longValues = [];
      const current = getCurrent();
      if (current) api.setTitle((metadata?.title ? `${text(metadata.title).slice(0, 500)} - ` : '') + current.filePath.split(/[\\/]/).pop());
      if (parsed.error) {
        const pre = node('pre'); pre.append(node('code', parsed.raw));
        pre.innerHTML = DOMPurify.sanitize(pre.innerHTML, DocumentSafety.markdown); body.prepend(pre);
        requestAnimationFrame(() => notice('Frontmatter could not be parsed'));
        return;
      }
      if (!metadata) return;
      front = node('section', undefined, 'frontmatter');
      const tags = Array.isArray(metadata.tags) ? metadata.tags.slice(0, 3) : metadata.tags;
      const label = [metadata.title, metadata.date, tags].map(text).filter(Boolean).join('  ') || 'frontmatter';
      const toggle = node('button', label, 'frontmatter-toggle');
      toggle.type = 'button'; toggle.setAttribute('aria-expanded', String(expanded));
      const values = node('dl', undefined, 'frontmatter-values');
      valueRows(values, metadata); values.hidden = !expanded;
      front.append(toggle, values);
      // Sanitize the text-built block too. Listeners are attached afterwards.
      const sanitized = DOMPurify.sanitize(front.outerHTML, DocumentSafety.markdown);
      const container = node('div'); container.innerHTML = sanitized;
      const clean = container.firstElementChild;
      front = clean;
      front.querySelectorAll('button[data-value-index]').forEach(button => button.addEventListener('click', () => {
        button.previousElementSibling.textContent = longValues[Number(button.dataset.valueIndex)];
        button.remove(); refreshFind();
      }));
      front.querySelector('button').addEventListener('click', () => {
        expanded = front.querySelector('button').getAttribute('aria-expanded') !== 'true';
        setExpanded(expanded); api.setFrontmatterOpen(expanded); refreshFind();
      });
      body.prepend(front);

    }
    function findSelection(range) {
      const inside = range && front?.contains(range.startContainer);
      setExpanded(expanded || !!inside);
    }
    function exportMetadata(clone) {
      clone.querySelectorAll('.frontmatter,.backlinks,.link-location-hint').forEach(el => el.remove());
      if (!metadata || (!metadata.title && !metadata.date)) return;
      const block = node('div', [metadata.title, metadata.date, metadata.tags].map(text).filter(Boolean).join('  '), 'export-metadata');
      clone.prepend(block);
    }
    async function open(row) {
      try {
        const result = await api.openIndexedLink(row.file, row.line);
        if (!result?.document) { notice('file not found'); return; }
        await navigate(result.document);
        const elements = [...body.querySelectorAll('[data-line]')];
        const exact = elements.filter(el => Number(el.dataset.line) === row.line);
        let target = exact.find(el => el.getAttribute('href') === row.target) || exact.find(el => el.matches('a,img')) || exact[0] ||
          elements.filter(el => Number(el.dataset.line) <= row.line).pop();
        if (target) {
          locationHint?.remove(); locationHint = null;
          if (target.matches('img') && !target.checkVisibility()) {
            locationHint = node('span', target.alt || row.target || 'image', 'link-location-hint');
            target.after(locationHint); target = locationHint;
          }
          target.scrollIntoView({ block: 'center', behavior: 'instant' });
          if (CSS.highlights && typeof Highlight !== 'undefined') {
            const range = document.createRange(); range.selectNodeContents(target);
            CSS.highlights.set('glance-link-target', new Highlight(range));
            clearTimeout(highlightTimer);
            highlightTimer = setTimeout(() => { CSS.highlights.delete('glance-link-target'); locationHint?.remove(); locationHint = null; }, 1600);
          }
        }
        pane.focus({ preventScroll: true });
      } catch { notice('file not found'); }
    }
    function renderBacklinks() {
      const top = pane.scrollTop;
      body.querySelector('.backlinks')?.remove();
      const current = getCurrent();
      if (!current || snapshot.single || current.mode !== 'folder') return;
      const rows = snapshot.backlinks?.[current.relativePath] || [];
      if (!rows.length) return;
      const section = node('section', undefined, 'backlinks');
      section.append(node('div', 'linked from', 'docs-label'));
      const list = node('ul');
      const grouped = new Map();
      for (const row of rows) {
        if (!grouped.has(row.file)) grouped.set(row.file, []);
        grouped.get(row.file).push(row);
      }
      const groups = [...grouped].sort(([a], [b]) => a.localeCompare(b));
      for (const [file, entries] of groups.slice(0, 50)) {
        const row = entries[0], item = node('li'), button = node('button'); button.type = 'button';
        button.append(node('span', file + (entries.length > 1 ? ` (${entries.length} links)` : '')));
        const heading = entries.find(entry => entry.heading)?.heading;
        if (heading) button.append(' ', node('span', heading, 'docs-label'));
        button.addEventListener('click', () => open(row)); item.append(button); list.append(item);
      }
      section.append(list);
      if (groups.length > 50) section.append(node('div', `${groups.length - 50} more`, 'docs-label'));
      body.append(section); pane.scrollTop = top;
    }
    async function renderLinks() {
      if (links.hidden) return;
      const problems = snapshot.problems || [];
      summary.textContent = snapshot.checking ? 'checking' : snapshot.error || (problems.length
        ? `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} in ${new Set(problems.map(row => row.file)).size} ${new Set(problems.map(row => row.file)).size === 1 ? 'file' : 'files'}` : 'no broken links');
      if (snapshot.skipped?.length) summary.textContent += `; ${snapshot.skipped.length} files skipped (unreadable or over 2MB)`;
      if (snapshot.checking) return;
      const focused = document.activeElement?.dataset.problem;
      const scroll = links.scrollTop;
      const generation = ++resultsGeneration;
      results.replaceChildren();
      let group, name, count = 0;
      for (const row of problems) {
        if (++count % 50 === 0) {
          await new Promise(requestAnimationFrame);
          if (generation !== resultsGeneration || links.hidden) return;
        }
        if (row.file !== name) {
          name = row.file; const item = node('li'); item.append(node('div', name, 'links-source'));
          group = node('ul'); item.append(group); results.append(item);
        }
        const item = node('li'), button = node('button'); button.type = 'button';
        button.dataset.problem = `${row.file}:${row.line}:${row.target}:${row.label}`;
        button.append(node('span', `${row.line} ${row.label}`), ' ', node('span', row.target + (row.correct ? ` (${row.correct})` : ''), 'docs-label'));
        button.addEventListener('click', () => open(row));
        button.addEventListener('focus', () => { results.querySelector('.is-active')?.classList.remove('is-active'); button.classList.add('is-active'); });
        item.append(button); group.append(item);
        if (button.dataset.problem === focused) button.focus({ preventScroll: true });
      }
      links.scrollTop = scroll;
    }
    function hideLinks() { links.hidden = true; resultsGeneration++; }
    function closeLinks() { if (links.hidden) return false; hideLinks(); showFiles(); pane.focus(); return true; }
    function showLinks() {
      showFiles(); showSidebar(); fileList.hidden = true; searchView.hidden = true;
      links.hidden = false; renderLinks(); links.focus();
    }
    links.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault(); event.stopPropagation(); hideLinks(); showFiles(); pane.focus();
      } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault(); const buttons = [...results.querySelectorAll('button')];
        const at = buttons.indexOf(document.activeElement), direction = event.key === 'ArrowDown' ? 1 : -1;
        buttons[(at + direction + buttons.length) % buttons.length]?.focus();
      }
    });
    document.getElementById('copyLinkReport').addEventListener('click', () => api.copyText((snapshot.problems || [])
      .map(row => `${row.file}:${row.line} ${row.label} ${row.target}${row.correct ? ` (${row.correct})` : ''}`).join('\n')));
    api.onCheckLinks(showLinks);
    function update(data) { if (!data) return; snapshot = { ...snapshot, ...data }; renderLinks(); renderBacklinks(); indexChanged(); }
    api.onLinkIndex(update); api.getLinkIndex().then(update);
    return { renderFrontmatter, renderBacklinks, exportMetadata, findSelection, hideLinks, closeLinks,
      metadataFor: file => snapshot.metadata?.[file], frontmatterError: () => parseError };
  };
})(globalThis);
