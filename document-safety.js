/* Shared document and math sanitizer policies. */
(function (root) {
  const KATEX_TAGS = [
    'math', 'semantics', 'annotation', 'annotation-xml', 'mrow', 'mi', 'mn', 'mo',
    'ms', 'mtext', 'mspace', 'mfrac', 'msup', 'msub', 'msubsup', 'mover', 'munder',
    'munderover', 'msqrt', 'mroot', 'mtable', 'mtr', 'mtd', 'mlabeledtr', 'mstyle',
    'mpadded', 'mphantom', 'menclose', 'mmultiscripts', 'mprescripts', 'none',
    'mglyph', 'maction', 'merror'
  ];
  const KATEX_ATTRS = [
    'style', 'xmlns', 'encoding', 'display', 'mathvariant', 'mathsize',
    'mathcolor', 'mathbackground', 'displaystyle', 'scriptlevel', 'stretchy',
    'width', 'height', 'depth', 'lspace', 'rspace', 'linethickness',
    'columnalign', 'rowalign', 'columnspan', 'rowspan', 'columnlines',
    'rowlines', 'frame', 'framespacing', 'equalrows', 'equalcolumns', 'side',
    'minlabelspacing', 'maxsize', 'minsize', 'movablelimits', 'accent',
    'accentunder', 'separator', 'largeop', 'symmetric', 'stackalign',
    'charalign', 'groupalign', 'voffset', 'aria-hidden'
  ];
  const MARKDOWN_SANITIZE = {
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'style'],
    ADD_ATTR: ['target', 'rel', 'data-line']
  };
  root.DocumentSafety = { markdown: MARKDOWN_SANITIZE, math: {
      FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed', 'form', 'a'],
      FORBID_ATTR: ['onerror', 'onload', 'onclick'],
      ADD_TAGS: KATEX_TAGS,
      ADD_ATTR: KATEX_ATTRS,
      ALLOW_DATA_ATTR: false
    } };
})(globalThis);
