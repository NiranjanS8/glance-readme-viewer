/* Cached path matching, shared by the renderer and the dependency-free tests. */
(function (root) {
  function entry(path, filePath = path) {
    const normalized = path.replace(/\\/g, '/');
    const start = normalized.lastIndexOf('/') + 1;
    const bonuses = Uint8Array.from(normalized, (_, at) => (at >= start ? 20 : 1) +
      (at === 0 || '/-_. '.includes(normalized[at - 1]) ? 12 : 0));
    return { bonuses, path: normalized, filePath, lower: normalized.toLowerCase(), start,
      name: normalized.slice(start), directory: start ? normalized.slice(0, start - 1) : '' };
  }

  // Try each possible first character, retaining the best ordered match.
  // Filename, boundary and consecutive bonuses dominate the length penalty.
  function match(item, words, highlight = false) {
    let score = -Math.min(item.name.length, 200) / 100;
    const positions = highlight ? new Set() : null;
    for (const word of words) {
      let bestValue = -Infinity;
      let bestFirst = -1;
      for (let first = item.lower.indexOf(word[0]); first !== -1;
        first = item.lower.indexOf(word[0], first + 1)) {
        let cursor = first;
        let value = 0;
        for (let i = 0; i < word.length; i += 1) {
          const at = item.lower.indexOf(word[i], cursor);
          if (at === -1) { value = -Infinity; break; }
          value += item.bonuses[at] + (i > 0 && at === cursor ? 16 : 0);
          cursor = at + 1;
        }
        if (value > bestValue) { bestValue = value; bestFirst = first; }
      }
      if (bestFirst === -1) return null;
      score += bestValue;
      if (highlight) {
        let cursor = bestFirst;
        for (const character of word) {
          const at = item.lower.indexOf(character, cursor);
          positions.add(at);
          cursor = at + 1;
        }
      }
    }
    return { item, score, positions };
  }

  function search(index, query, recent = new Map()) {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const results = [];
    for (const item of index) {
      let result = words.length ? match(item, words) :
        { item, score: recent.has(item.filePath) ? recent.get(item.filePath) : -Infinity, positions: new Set() };
      if (!result && words.length && item.metadata && words.every(word => {
        let at = 0;
        for (const char of word) { at = item.metadata.indexOf(char, at); if (at < 0) return false; at++; }
        return true;
      })) result = { item, score: -1000, positions: new Set(), metadataMatch: true };
      if (result) results.push(result);
    }
    results.sort((a, b) => b.score - a.score ||
      (a.item.lower < b.item.lower ? -1 : a.item.lower > b.item.lower ? 1 :
        a.item.path < b.item.path ? -1 : a.item.path > b.item.path ? 1 : 0));
    return results.slice(0, 50).map((result) => words.length && !result.metadataMatch ? match(result.item, words, true) : result);
  }
  const api = { entry, search };
  if (typeof module !== 'undefined') module.exports = api;
  else root.QuickOpen = api;
})(globalThis);
