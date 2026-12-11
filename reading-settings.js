// Main-process reading preferences; focus mode is deliberately session-only.
const DEFAULT_READING = Object.freeze({ size: 100, width: 'default', spacing: 'default' });
const WIDTHS = Object.freeze({ narrow: 600, default: 720, wide: 920, full: null });
const SPACING = Object.freeze({ compact: 1.5, default: 1.65, relaxed: 1.85 });

function normalizeReading(value = {}) {
  const source = value && typeof value === 'object' ? value : {};
  return {
    size: Number.isFinite(source.size) ? Math.max(80, Math.min(200, Math.round(source.size / 10) * 10)) : 100,
    width: Object.hasOwn(WIDTHS, source.width) ? source.width : 'default',
    spacing: Object.hasOwn(SPACING, source.spacing) ? source.spacing : 'default'
  };
}

function adjustReading(current, command) {
  const next = normalizeReading(current);
  if (command === 'larger') next.size = Math.min(200, next.size + 10);
  else if (command === 'smaller') next.size = Math.max(80, next.size - 10);
  else if (command === 'reset-size') next.size = 100;
  else if (command === 'reset') return { ...DEFAULT_READING };
  return next;
}

module.exports = { DEFAULT_READING, WIDTHS, SPACING, normalizeReading, adjustReading };
