// Deterministic per-category colors. Pure; UMD guard like sibling modules.

const CATEGORY_COLORS = ['#17603F', '#4A6FA5', '#B08A3E', '#7D5A7A', '#3E8A82', '#A55B3E'];

function colorForIndex(i) {
  return CATEGORY_COLORS[i % CATEGORY_COLORS.length];
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { CATEGORY_COLORS, colorForIndex };
} else {
  window.SEColors = { CATEGORY_COLORS, colorForIndex };
}
