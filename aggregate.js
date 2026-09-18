// Pure aggregation helpers over entry-shaped objects. UMD guard at bottom.

function filterByDateRange(entries, from, to) {
  return entries.filter(e => {
    if (from && e.date < from) return false;
    if (to && e.date > to) return false;
    return true;
  });
}

function grandTotal(entries) {
  let sum = 0;
  for (const e of entries) sum += e.amountCents;
  return sum;
}

function totalsByCategory(entries, categories) {
  const sums = new Map();
  for (const e of entries) {
    sums.set(e.categoryId, (sums.get(e.categoryId) || 0) + e.amountCents);
  }
  const nameOf = id => {
    const c = categories.find(c => c.id === id);
    return c ? c.name : '(unknown)';
  };
  return [...sums.entries()]
    .map(([categoryId, total]) => ({ categoryId, name: nameOf(categoryId), total }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
}

function totalsByMonth(entries) {
  const sums = new Map();
  for (const e of entries) {
    const m = e.date.slice(0, 7); // 'YYYY-MM'
    sums.set(m, (sums.get(m) || 0) + e.amountCents);
  }
  return [...sums.entries()]
    .map(([month, total]) => ({ month, total }))
    .sort((a, b) => a.month.localeCompare(b.month));
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { filterByDateRange, grandTotal, totalsByCategory, totalsByMonth };
}
