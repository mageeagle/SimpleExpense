// Entry list sorting. Pure; UMD guard like sibling modules.

const MODES = ['date-desc', 'date-asc', 'amount-desc', 'amount-asc', 'category-asc'];

function cmp(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortEntries(entries, mode, categoryName) {
  const key = {
    'date-desc': e => e.date,
    'date-asc': e => e.date,
    'amount-desc': e => e.amountCents,
    'amount-asc': e => e.amountCents,
    'category-asc': e => categoryName(e.categoryId),
  }[mode];
  if (!key) return entries.slice();
  const dir = mode.endsWith('desc') ? -1 : 1;
  return entries.slice().sort((a, b) => {
    const ka = key(a), kb = key(b);
    if (ka !== kb) return cmp(ka, kb) * dir;
    // Ties: newest first, then stable input order.
    return cmp(b.date, a.date);
  });
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { MODES, sortEntries };
} else {
  window.SESort = { MODES, sortEntries };
}
