/* Preserve a visible block's position across reflow, including late image loads. */
(function (root) {
  const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,pre,table,blockquote,li,img,.mermaid-block,.math-block';
  function capture(pane, document) {
    if (pane.scrollTop <= 1) return { top: true };
    const edge = pane.getBoundingClientRect().top;
    let crossing = null;
    let next = null;
    for (const element of document.querySelectorAll(BLOCKS)) {
      if (element.parentElement?.closest('pre,table,svg,.mermaid-block,.math-block')) continue;
      const rect = element.getBoundingClientRect();
      if (rect.height <= 0 || rect.bottom <= edge) continue;
      if (rect.top <= edge) crossing = { element, offset: rect.top - edge };
      else if (!next) next = { element, offset: rect.top - edge };
    }
    return crossing || next || { scrollTop: pane.scrollTop };
  }
  function restore(pane, anchor) {
    if (!anchor) return;
    if (anchor.top) pane.scrollTop = 0;
    else if (anchor.element?.isConnected) {
      pane.scrollTop += anchor.element.getBoundingClientRect().top - pane.getBoundingClientRect().top - anchor.offset;
    } else if (anchor.scrollTop !== undefined) pane.scrollTop = anchor.scrollTop;
  }
  const api = { capture, restore };
  if (typeof module !== 'undefined') module.exports = api;
  else root.ReadingPosition = api;
})(globalThis);
